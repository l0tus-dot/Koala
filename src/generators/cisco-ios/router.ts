import { fullIfaceName, modelPorts } from '../../catalog/ports';
import { broadcastOf, formatIp, isHostAddress, networkOf, overlaps, parseCidr, parseIp, prefixToMask } from '../../addressing/ip';
import type { DhcpPool, Project, RouterDevice, Vlan } from '../../model/types';
import { isVlanId } from '../../model/vlan';
import { oneLine, toDomainName } from '../sanitize';
import type { Block } from '../types';
import { block, commonBlocks } from './common';


/** Nom complet d'une interface valide (un seul port, présent dans le modèle connu) ; null sinon. */
function validIface(r: RouterDevice, iface: string): string | null {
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
function writtenSubnets(project: Project, r: RouterDevice): Subnet[] {
  const all = routerSubnets(project, r);
  const conflicts = subnetConflicts(all);
  return all.filter((s) => !conflicts.has(s));
}

const ipLine = (s: Subnet): string => ` ip address ${formatIp(s.ip)} ${prefixToMask(s.prefix)}`;

function interfaceLines(r: RouterDevice, written: Subnet[]): string[] {
  const lines: string[] = [];
  r.interfaces.forEach((i, index) => {
    const name = validIface(r, i.iface);
    if (!name) return;
    lines.push(`interface ${name}`);
    const desc = oneLine(i.description).trim();
    if (desc) lines.push(` description ${desc}`);
    const s = written.find((x) => x.source.kind === 'iface' && x.source.index === index);
    if (s) lines.push(ipLine(s));
    lines.push(' no shutdown', ' exit');
  });
  return lines;
}

function roasLines(project: Project, r: RouterDevice, written: Subnet[]): string[] {
  const roas = r.roas;
  const parent = roas && validIface(r, roas.iface);
  if (!roas || !parent) return [];
  const helper = parseIp(roas.helperAddress);
  const lines = [`interface ${parent}`, ' no shutdown', ' exit'];
  const { ids, nativeVlan } = roasIds(r);
  for (const id of ids) {
    const vlan = project.vlans.find((v) => v.id === id);
    const native = id === nativeVlan;
    if (!vlan && !native) continue;
    const s = written.find((x) => x.source.kind === 'roas' && x.source.vlanId === id);
    if (!native && !s) continue;
    lines.push(
      `interface ${parent}.${id}`,
      ` description VLAN ${id}${native ? ' natif' : ''}`,
      ` encapsulation dot1Q ${id}${native ? ' native' : ''}`,
    );
    if (s) lines.push(ipLine(s));
    if (s && helper !== null) lines.push(` ip helper-address ${formatIp(helper)}`);
    lines.push(' exit');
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

export function generateRouter(project: Project, r: RouterDevice): Block[] {
  const { head, vty, save } = commonBlocks(r);
  const written = writtenSubnets(project, r);
  return [
    ...head,
    block('interfaces', interfaceLines(r, written)),
    block('roas', roasLines(project, r, written)),
    block('dhcp', r.dhcp.flatMap((p) => poolLines(project, p))),
    block('routes', routeLines(r)),
    vty,
    ...(save ? [save] : []),
  ];
}
