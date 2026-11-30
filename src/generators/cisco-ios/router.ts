import { fullIfaceName, modelPorts } from '../../catalog/ports';
import { broadcastOf, formatIp, isHostAddress, networkOf, overlaps, parseCidr, parseIp, prefixToMask, prefixToWildcard } from '../../addressing/ip';
import type { DhcpPool, NatStatic, Project, RouterDevice, RouterIface, Vlan } from '../../model/types';
import { isVlanId } from '../../model/vlan';
import { toDomainName, toIosText } from '../sanitize';
import type { Block } from '../types';
import { accessGroupWriter, deviceAclLines, vtyAclRef } from './acl';
import { block, commonBlocks } from './common';


/** Nom complet d'une interface valide (un seul port, présent dans le modèle connu) ; null sinon. */
export function validIface(r: RouterDevice, iface: string): string | null {
  const ports = modelPorts(r.model, iface);
  return ports?.length === 1 ? fullIfaceName(ports[0]) : null;
}

/** Adresse IP d'une interface ou sous-interface, telle qu'elle serait écrite. */
export type Subnet = {
  ip: number; prefix: number; what: string;
  /** Interface physique : son index ; sous-interface ROAS : son VLAN. */
  source: { kind: 'iface'; index: number } | { kind: 'roas'; vlanId: number };
};

/** Identifiants des sous-interfaces ROAS, VLAN natif en dernier. */
function roasIds(r: RouterDevice): { ids: number[]; nativeVlan: number | undefined } {
  const roas = r.roas;
  if (!roas) return { ids: [], nativeVlan: undefined };
  const nativeVlan = isVlanId(roas.nativeVlan) ? roas.nativeVlan : undefined;
  const tagged = [...new Set(roas.vlanIds)].filter((id) => isVlanId(id) && id !== nativeVlan);
  return { ids: nativeVlan === undefined ? tagged : [...tagged, nativeVlan], nativeVlan };
}

/** Adresse de la sous-interface d'un VLAN : la passerelle du plan avec le préfixe du réseau, si c'est une adresse d'hôte. */
function vlanGateway(vlan: Vlan | undefined): { ip: number; prefix: number } | null {
  const cidr = vlan ? parseCidr(vlan.network) : null;
  const gw = vlan?.gateway ? parseIp(vlan.gateway) : null;
  return cidr && gw !== null && isHostAddress(gw, cidr.prefix)
    ? { ip: gw, prefix: cidr.prefix }
    : null;
}

/**
 * Adresses candidates du routeur, dans l'ordre d'écriture (interfaces physiques puis sous-interfaces ROAS) :
 * seulement les interfaces connues du modèle et les adresses d'hôte valides.
 */
export function routerSubnets(project: Project, r: RouterDevice): Subnet[] {
  const out: Subnet[] = [];
  r.interfaces.forEach((i, index) => {
    const cidr = validIface(r, i.iface) ? parseCidr(i.ip) : null;
    if (cidr && isHostAddress(cidr.ip, cidr.prefix)) {
      out.push({ ...cidr, what: `l'interface ${i.iface}`, source: { kind: 'iface', index } });
    }
  });
  if (r.roas && validIface(r, r.roas.iface)) {
    for (const id of roasIds(r).ids) {
      const gw = vlanGateway(project.vlans.find((v) => v.id === id));
      if (gw) out.push({ ...gw, what: `la sous-interface du VLAN ${id}`, source: { kind: 'roas', vlanId: id } });
    }
  }
  return out;
}

/** Pour chaque adresse candidate, la première adresse déjà écrite qu'elle chevauche (l'IOS la refuserait). */
export function subnetConflicts(subnets: Subnet[]): Map<Subnet, Subnet> {
  const kept: Subnet[] = [];
  const conflicts = new Map<Subnet, Subnet>();
  const net = (s: Subnet) => ({ network: networkOf(s.ip, s.prefix), prefix: s.prefix });
  for (const s of subnets) {
    const other = kept.find((k) => overlaps(net(k), net(s)));
    if (other) conflicts.set(s, other);
    else kept.push(s);
  }
  return conflicts;
}

/** Adresses réellement écrites : candidates sans chevauchement avec une précédente. */
export function writtenSubnets(project: Project, r: RouterDevice): Subnet[] {
  const all = routerSubnets(project, r);
  const conflicts = subnetConflicts(all);
  return all.filter((s) => !conflicts.has(s));
}

const ipLine = (s: Subnet): string => ` ip address ${formatIp(s.ip)} ${prefixToMask(s.prefix)}`;

/** VLAN des sous-interfaces ROAS réellement générées (native toujours, les autres si leur adresse est écrite). */
function generatedRoasIds(r: RouterDevice, written: Subnet[]): number[] {
  if (!r.roas || !validIface(r, r.roas.iface)) return [];
  const { ids, nativeVlan } = roasIds(r);
  return ids.filter((id) => id === nativeVlan || written.some((x) => x.source.kind === 'roas' && x.source.vlanId === id));
}

/** VLAN des sous-interfaces ROAS générées, VLAN natif en dernier. */
export function roasSubInterfaces(project: Project, r: RouterDevice): number[] {
  return generatedRoasIds(r, writtenSubnets(project, r));
}

type AccessGroups = (iface: string) => string[];

function interfaceLines(r: RouterDevice, written: Subnet[], groups: AccessGroups): string[] {
  const lines: string[] = [];
  r.interfaces.forEach((i, index) => {
    const name = validIface(r, i.iface);
    if (!name) return;
    lines.push(`interface ${name}`);
    const desc = toIosText(i.description);
    if (desc) lines.push(` description ${desc}`);
    const s = written.find((x) => x.source.kind === 'iface' && x.source.index === index);
    if (s) lines.push(ipLine(s));
    if (i.nat) lines.push(` ip nat ${i.nat}`);
    lines.push(...groups(i.iface), ' no shutdown', ' exit');
  });
  return lines;
}

function roasLines(r: RouterDevice, written: Subnet[], groups: AccessGroups): string[] {
  const roas = r.roas;
  const parent = roas && validIface(r, roas.iface);
  if (!roas || !parent) return [];
  const helper = parseIp(roas.helperAddress);
  const lines = [`interface ${parent}`, ' no shutdown', ' exit'];
  const { nativeVlan } = roasIds(r);
  for (const id of generatedRoasIds(r, written)) {
    const native = id === nativeVlan;
    const s = written.find((x) => x.source.kind === 'roas' && x.source.vlanId === id);
    lines.push(
      `interface ${parent}.${id}`,
      ` description VLAN ${id}${native ? ' natif' : ''}`,
      ` encapsulation dot1Q ${id}${native ? ' native' : ''}`,
    );
    if (s) lines.push(ipLine(s));
    if (s && helper !== null) lines.push(` ip helper-address ${formatIp(helper)}`);
    if (s && roas.natInside) lines.push(' ip nat inside');
    lines.push(...groups(`${roas.iface}.${id}`), ' exit');
  }
  return lines;
}

/** Exclusions par défaut : 10 premières adresses utilisables, plus la passerelle si elle est ailleurs. */
export function defaultExclusions(vlan: Vlan): { from: string; to: string }[] {
  const cidr = parseCidr(vlan.network);
  if (!cidr || cidr.prefix > 30) return [];
  const net = networkOf(cidr.ip, cidr.prefix);
  const first = net + 1;
  const last = broadcastOf(net, cidr.prefix) - 1;
  const to = Math.min(first + 9, last);
  const out = [{ from: formatIp(first), to: formatIp(to) }];
  const gw = vlan.gateway ? parseIp(vlan.gateway) : null;
  if (gw !== null && gw > to && gw <= last) out.push({ from: formatIp(gw), to: formatIp(gw) });
  return out;
}

function poolLines(project: Project, pool: DhcpPool): string[] {
  if (!isVlanId(pool.vlanId)) return [];
  const vlan = project.vlans.find((v) => v.id === pool.vlanId);
  const cidr = vlan && parseCidr(vlan.network);
  const gw = vlan?.gateway ? parseIp(vlan.gateway) : null;
  if (!vlan || !cidr || gw === null) return [];
  const lines: string[] = [];
  for (const e of pool.excluded) {
    const from = parseIp(e.from);
    const to = parseIp(e.to);
    if (from === null || to === null || from > to) continue;
    lines.push(`ip dhcp excluded-address ${formatIp(from)}${from === to ? '' : ` ${formatIp(to)}`}`);
  }
  lines.push(
    `ip dhcp pool VLAN${vlan.id}`,
    ` network ${formatIp(networkOf(cidr.ip, cidr.prefix))} ${prefixToMask(cidr.prefix)}`,
    ` default-router ${formatIp(gw)}`,
  );
  const dns = parseIp(pool.dns);
  if (dns !== null) lines.push(` dns-server ${formatIp(dns)}`);
  const domain = toDomainName(pool.domainName);
  if (domain) lines.push(` domain-name ${domain}`);
  lines.push(' exit');
  return lines;
}

function routeLines(r: RouterDevice): string[] {
  const lines: string[] = [];
  for (const route of r.staticRoutes) {
    const cidr = parseCidr(route.network);
    const hop = parseIp(route.nextHop);
    if (!cidr || hop === null) continue;
    lines.push(`ip route ${formatIp(networkOf(cidr.ip, cidr.prefix))} ${prefixToMask(cidr.prefix)} ${formatIp(hop)}`);
  }
  const def = parseIp(r.defaultRoute);
  if (def !== null) lines.push(`ip route 0.0.0.0 0.0.0.0 ${formatIp(def)}`);
  return lines;
}

const cidrText = (ip: number, prefix: number) => `${formatIp(networkOf(ip, prefix))}/${prefix}`;

/**
 * Réseaux proposés comme sources du NAT : d'abord ceux des interfaces et sous-interfaces inside,
 * puis ceux de tous les VLAN du plan qui ont un réseau, sans doublon.
 */
export function natSourceCandidates(project: Project, r: RouterDevice): string[] {
  const out: string[] = [];
  const add = (text: string) => { if (!out.includes(text)) out.push(text); };
  for (const s of routerSubnets(project, r)) {
    const inside = s.source.kind === 'iface'
      ? r.interfaces[s.source.index]?.nat === 'inside'
      : r.roas?.natInside === true;
    if (inside) add(cidrText(s.ip, s.prefix));
  }
  for (const v of project.vlans) {
    const cidr = parseCidr(v.network);
    if (cidr) add(cidrText(cidr.ip, cidr.prefix));
  }
  return out;
}

/** Numéro d'ACL standard utilisable pour le NAT : entier de 1 à 99. */
export const natAclValid = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= 99;

/** Port de NAT statique utilisable : entier de 1 à 65535. */
export const validNatPort = (p: unknown): p is number => typeof p === 'number' && Number.isInteger(p) && p >= 1 && p <= 65535;

/** Interface outside retenue pour le PAT : la première marquée outside au nom d'interface valide. */
export function natOutsideIface(r: RouterDevice): RouterIface | undefined {
  return r.interfaces.find((i) => i.nat === 'outside' && validIface(r, i.iface));
}

function staticLine(s: NatStatic): string | null {
  const local = parseIp(s.localIp);
  const pub = parseIp(s.publicIp);
  if (local === null || pub === null) return null;
  if (s.protocol === 'ip') return `ip nat inside source static ${formatIp(local)} ${formatIp(pub)}`;
  if (s.protocol !== 'tcp' && s.protocol !== 'udp') return null;
  if (!validNatPort(s.localPort) || !validNatPort(s.publicPort)) return null;
  return `ip nat inside source static ${s.protocol} ${formatIp(local)} ${s.localPort} ${formatIp(pub)} ${s.publicPort}`;
}

function natLines(r: RouterDevice): string[] {
  const nat = r.nat;
  if (!nat) return [];
  const lines: string[] = [];
  const acl = nat.aclNumber;
  if (nat.pat && natAclValid(acl)) {
    const permits: string[] = [];
    for (const src of nat.sources) {
      const cidr = parseCidr(src);
      if (cidr) permits.push(`access-list ${acl} permit ${formatIp(networkOf(cidr.ip, cidr.prefix))} ${prefixToWildcard(cidr.prefix)}`);
    }
    if (permits.length > 0) {
      lines.push(`no access-list ${acl}`, ...permits);
      const outside = natOutsideIface(r);
      const name = outside && validIface(r, outside.iface);
      if (name) lines.push(`ip nat inside source list ${acl} interface ${name} overload`);
    }
  }
  for (const s of nat.statics) {
    const line = staticLine(s);
    if (line) lines.push(line);
  }
  return lines;
}

export function generateRouter(project: Project, r: RouterDevice): Block[] {
  const { head, vty, save } = commonBlocks(r, vtyAclRef(r));
  const written = writtenSubnets(project, r);
  const groups = accessGroupWriter(project, r);
  return [
    ...head,
    block('interfaces', interfaceLines(r, written, groups)),
    block('roas', roasLines(r, written, groups)),
    block('dhcp', r.dhcp.flatMap((p) => poolLines(project, p))),
    block('routes', routeLines(r)),
    block('acl', deviceAclLines(r)),
    block('nat', natLines(r)),
    vty,
    ...(save ? [save] : []),
  ];
}
