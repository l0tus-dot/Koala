import { isLayer3 } from '../../catalog/models';
import { modelPorts } from '../../catalog/ports';
import { classfulNetwork, formatIp, isHostAddress, networkOf, parseCidr, parseIp, prefixToMask } from '../../addressing/ip';
import type { Device, DhcpPool, Project, RoutedPort, SwitchDevice, SwitchL3 } from '../../model/types';
import { ofDevice, ofDeviceAndPlan } from '../../model/memo';
import { isUsableVlanId, isVlanId } from '../../model/vlan';
import { toDomainName, toShortText } from '../sanitize';
import { routerSubnets, validIface, vlanGateway, withoutConflicts } from './router-ifaces';
import type { Subnet } from './router-ifaces';

/* Vue commune « équipement de niveau 3 » (routeur ou switch 3560) : adresses, SVI, ports routés, routes et pools DHCP. */

export const ipLine = (s: Subnet): string => ` ip address ${formatIp(s.ip)} ${prefixToMask(s.prefix)}`;

/** Partie L3 en vigueur : modèle de niveau 3 avec un `l3` ; null sinon (un 2960 avec un `l3` n'émet rien de L3). */
export function switchL3(sw: SwitchDevice): SwitchL3 | null {
  return isLayer3(sw.model) && sw.l3 ? sw.l3 : null;
}

/** Routage actif : modèle de niveau 3, `l3` présent et `ipRouting` vrai. */
export function l3Active(sw: SwitchDevice): boolean {
  return switchL3(sw)?.ipRouting === true;
}

type Svi = { vlanId: number; helperAddress: string; ip: number; prefix: number };

/** SVI de routage candidates : VLAN créé sur le switch, passerelle lisible au plan ; un doublon de VLAN est ignoré (le premier l'emporte). */
const sviCandidates = ofDeviceAndPlan((project: Project, sw: SwitchDevice): Svi[] => {
  const l3 = switchL3(sw);
  if (!l3) return [];
  const out: Svi[] = [];
  for (const svi of l3.svis) {
    const id = svi.vlanId;
    if (!isVlanId(id) || !sw.vlanIds.includes(id) || out.some((s) => s.vlanId === id)) continue;
    const gw = vlanGateway(project.vlans.find((v) => v.id === id));
    if (gw) out.push({ vlanId: id, helperAddress: svi.helperAddress, ...gw });
  }
  return out;
});

/** VLAN des SVI de routage candidates : une SVI d'administration sur l'un d'eux n'est pas écrite (la SVI de routage la remplace). */
export function routingSviVlans(project: Project, sw: SwitchDevice): number[] {
  return sviCandidates(project, sw).map((s) => s.vlanId);
}

/** Port routé écrit : interface d'un seul port du modèle, première occurrence ; `port` : nom court canonique (« Gi0/1 »). */
export type WrittenRoutedPort = { rp: RoutedPort; index: number; port: string; name: string };

/** Ports routés écrits, dans l'ordre de saisie ; un doublon d'interface est ignoré (le premier l'emporte). */
export const routedPorts = ofDevice((sw: SwitchDevice): WrittenRoutedPort[] => {
  const l3 = switchL3(sw);
  if (!l3) return [];
  const out: WrittenRoutedPort[] = [];
  l3.routedPorts.forEach((rp, index) => {
    const ports = modelPorts(sw.model, rp.iface);
    const name = validIface(sw, rp.iface);
    if (!ports || !name || out.some((x) => x.port === ports[0])) return;
    out.push({ rp, index, port: ports[0], name });
  });
  return out;
});

/** Ports (noms courts canoniques) pris par les ports routés : retirés des blocs access, trunks et unused. */
export const routedPortSet = ofDevice((sw: SwitchDevice): Set<string> => {
  return new Set(routedPorts(sw).map((x) => x.port));
});

/**
 * Adresses candidates d'un équipement de niveau 3, dans l'ordre d'écriture. Routeur : interfaces puis sous-interfaces ROAS ;
 * 3560 : SVI d'administration écrite (collée avant le bloc routing, l'IOS la garde), SVI de routage puis ports routés ; 2960 : aucune.
 */
export const l3Subnets = ofDeviceAndPlan((project: Project, d: Device): Subnet[] => {
  if (d.kind === 'router') return routerSubnets(project, d);
  if (!switchL3(d)) return [];
  const out: Subnet[] = [];
  const svis = sviCandidates(project, d);
  const mgmt = d.mgmt;
  const mgmtCidr = mgmt ? parseCidr(mgmt.ip) : null;
  if (mgmt && mgmtCidr && isUsableVlanId(mgmt.vlanId) && isHostAddress(mgmtCidr.ip, mgmtCidr.prefix)
    && !svis.some((s) => s.vlanId === mgmt.vlanId)) {
    out.push({ ...mgmtCidr, what: `la SVI d'administration (VLAN ${mgmt.vlanId})`, source: { kind: 'mgmt', vlanId: mgmt.vlanId } });
  }
  for (const s of svis) {
    out.push({ ip: s.ip, prefix: s.prefix, what: `la SVI du VLAN ${s.vlanId}`, source: { kind: 'svi', vlanId: s.vlanId } });
  }
  for (const { rp, index } of routedPorts(d)) {
    const cidr = parseCidr(rp.ip);
    if (cidr && isHostAddress(cidr.ip, cidr.prefix)) {
      out.push({ ...cidr, what: `le port routé ${rp.iface}`, source: { kind: 'routed', index } });
    }
  }
  return out;
});

/** Adresses réellement écrites : candidates sans chevauchement avec une précédente. */
export const l3WrittenSubnets = ofDeviceAndPlan((project: Project, d: Device): Subnet[] => {
  return withoutConflicts(l3Subnets(project, d));
});

/** VLAN des SVI de routage réellement écrites (adresse écrite). */
export const writtenSvis = ofDeviceAndPlan((project: Project, sw: SwitchDevice): number[] => {
  return l3WrittenSubnets(project, sw).flatMap((s) => (s.source.kind === 'svi' ? [s.source.vlanId] : []));
});

/** Cibles d'ACL d'un switch : ports routés écrits (nom saisi) puis « VlanN » pour chaque SVI de routage écrite ; aucune sur un 2960. */
export const switchAclTargets = ofDeviceAndPlan((project: Project, sw: SwitchDevice): string[] => {
  const out: string[] = [];
  for (const { rp } of routedPorts(sw)) if (!out.includes(rp.iface)) out.push(rp.iface);
  for (const id of writtenSvis(project, sw)) out.push(`Vlan${id}`);
  return out;
});

/** Lignes du bloc routing : « ip routing » (routage actif), les SVI de routage, puis les ports routés. */
export function routingLines(project: Project, sw: SwitchDevice, groups: (iface: string) => string[]): string[] {
  const l3 = switchL3(sw);
  if (!l3) return [];
  const written = l3WrittenSubnets(project, sw);
  const lines = l3.ipRouting ? ['ip routing'] : [];
  const svis = sviCandidates(project, sw);
  for (const s of written) {
    if (s.source.kind !== 'svi') continue;
    const id = s.source.vlanId;
    const helper = parseIp(svis.find((x) => x.vlanId === id)?.helperAddress ?? '');
    lines.push(`interface vlan ${id}`, ` description Passerelle VLAN ${id}`, ipLine(s));
    if (helper !== null) lines.push(` ip helper-address ${formatIp(helper)}`);
    lines.push(...groups(`Vlan${id}`), ' no shutdown', ' exit');
  }
  for (const { rp, index, name } of routedPorts(sw)) {
    lines.push(`interface ${name}`);
    const desc = toShortText(rp.description);
    if (desc) lines.push(` description ${desc}`);
    lines.push(' no switchport');
    const s = written.find((x) => x.source.kind === 'routed' && x.source.index === index);
    if (s) lines.push(ipLine(s));
    lines.push(...groups(rp.iface), ' no shutdown', ' exit');
  }
  return lines;
}

/** Route statique telle qu'elle est écrite (`ip` : adresse du réseau) ; null si le réseau ou le prochain saut est illisible. */
export function writtenRoute(route: { network: string; nextHop: string }): { ip: number; prefix: number; hop: number } | null {
  const cidr = parseCidr(route.network);
  const hop = parseIp(route.nextHop);
  return cidr && hop !== null ? { ip: networkOf(cidr.ip, cidr.prefix), prefix: cidr.prefix, hop } : null;
}

/**
 * Prochain saut que l'IOS refuse (« Invalid next hop address ») : 0.0.0.0, ou une adresse écrite de l'équipement lui-même
 * (`own`, voir ownAddresses). La route n'est alors pas écrite.
 */
export function isRejectedHop(hop: number, own: number[] = []): boolean {
  return hop === 0 || own.includes(hop);
}

/** Adresses écrites de l'équipement (interfaces, sous-interfaces, SVI, ports routés) : un prochain saut ne peut pas en être une. */
export const ownAddresses = ofDeviceAndPlan((project: Project, d: Device): number[] => {
  return l3WrittenSubnets(project, d).map((s) => s.ip);
});

/**
 * Lignes « ip route » : routes statiques lisibles puis route par défaut, sauf celles dont le prochain saut est refusé
 * (0.0.0.0, ou l'une des adresses `own` de l'équipement).
 */
export function routeLines(r: { staticRoutes: { network: string; nextHop: string }[]; defaultRoute: string }, own: number[] = []): string[] {
  const lines: string[] = [];
  for (const route of r.staticRoutes) {
    const w = writtenRoute(route);
    if (w && !isRejectedHop(w.hop, own)) lines.push(`ip route ${formatIp(w.ip)} ${prefixToMask(w.prefix)} ${formatIp(w.hop)}`);
  }
  const def = parseIp(r.defaultRoute);
  if (def !== null && !isRejectedHop(def, own)) lines.push(`ip route 0.0.0.0 0.0.0.0 ${formatIp(def)}`);
  return lines;
}

/** Exclusions lisibles d'un pool DHCP. */
export function poolExclusions(pool: DhcpPool): { from: number; to: number }[] {
  return pool.excluded.flatMap((e) => {
    const from = parseIp(e.from);
    const to = parseIp(e.to);
    return from !== null && to !== null && from <= to ? [{ from, to }] : [];
  });
}

/** Lignes d'un pool DHCP (exclusions puis pool) ; aucune si le VLAN n'a pas de réseau et de passerelle utilisables au plan. */
export function poolLines(project: Project, pool: DhcpPool): string[] {
  if (!isVlanId(pool.vlanId)) return [];
  const vlan = project.vlans.find((v) => v.id === pool.vlanId);
  const cidr = vlan && parseCidr(vlan.network);
  const gw = vlanGateway(vlan);
  if (!vlan || !cidr || !gw || classfulNetwork(cidr.ip) === null) return [];
  const lines = poolExclusions(pool).map(({ from, to }) =>
    `ip dhcp excluded-address ${formatIp(from)}${from === to ? '' : ` ${formatIp(to)}`}`);
  lines.push(
    `ip dhcp pool VLAN${vlan.id}`,
    ` network ${formatIp(networkOf(cidr.ip, cidr.prefix))} ${prefixToMask(cidr.prefix)}`,
    ` default-router ${formatIp(gw.ip)}`,
  );
  const dns = parseIp(pool.dns);
  if (dns !== null) lines.push(` dns-server ${formatIp(dns)}`);
  const domain = toDomainName(pool.domainName);
  if (domain) lines.push(` domain-name ${domain}`);
  lines.push(' exit');
  return lines;
}
