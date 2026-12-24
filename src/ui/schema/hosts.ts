import { formatIp, parseIp, prefixToMask } from '../../addressing/ip';
import { getModel, isUplink } from '../../catalog/models';
import { modelPorts } from '../../catalog/ports';
import { during, ofProject } from '../../model/memo';
import type { Device, Host, Project } from '../../model/types';
import { hostNet } from '../../validation/host-net';
import { deviceName, hostName, kindOf } from '../devices';
import { accessRow, portMode, setPortMode, setPortVlan, type Stash } from '../ports';
import { wiredPorts } from './link-edit';
import type { Wire } from './wires';

/**
 * Postes et serveurs du schéma. Leur câble n'est décrit que par eux (Host.link) : il a la forme d'un câble pour être dessiné
 * et parcouru, mais reste à part de wiresOf, dont chaque bout est un équipement.
 */
export const cordsOf = ofProject((p: Project): Wire[] => during(p, () => {
  const models = new Map(p.devices.map((d) => [d.id, d]));
  return (p.hosts ?? []).flatMap((h): Wire[] => {
    const d = h.link && models.get(h.link.deviceId);
    if (!d) return [];
    const { cause, vlan, net } = hostNet(p, h);
    const port = modelPorts(d.model, h.link!.iface)?.[0] ?? h.link!.iface.trim();
    // Interface de routeur ou port routé hors du plan : pas de VLAN à montrer, son réseau.
    const routed = !vlan && portMode(d, port) === 'routed';
    return [{
      id: `machine ${h.id}`, kind: cause === 'host-port' ? 'partial' : routed ? 'routed' : 'access', vlans: vlan ? [vlan.id] : [], network: routed && net ? `${formatIp(net.ip)}/${net.prefix}` : '', oneSided: false,
      a: { id: d.id, port, mode: portMode(d, port), ip: '' }, b: { id: h.id, port: '', mode: 'access', ip: '' },
    }];
  });
}));

/** Port où brancher une machine ; enters : il n'avait pas d'usage, il entre dans ce VLAN. */
export type Spot = { port: string; vlan?: number; enters: boolean };

/** VLAN du switch où une machine peut aller : créés chez lui et présents au plan. */
export const hostVlans = (p: Project, d: Device): number[] => (d.kind === 'switch' ? d.vlanIds.filter((id) => p.vlans.some((v) => v.id === id)) : []);

/** Ports libres pour une machine, dans l'ordre où les proposer : déjà réglés, puis sans usage (ports de liaison en dernier). */
export function hostSpots(p: Project, d: Device, vlan?: number): Spot[] {
  const wired = wiredPorts(p, d);
  const free = (getModel(d.model)?.interfaces ?? []).filter((x) => !wired.has(x));
  if (d.kind === 'router') return free.filter((x) => !portWhy(p, d, x)).map((port) => ({ port, enters: false }));
  const ready = free.flatMap((port): Spot[] => {
    if (portMode(d, port) !== 'access') return [];
    const id = d.access[accessRow(d, port)].vlanId;
    return vlan === undefined || id === vlan ? [{ port, vlan: id, enters: false }] : [];
  });
  const into = vlan ?? hostVlans(p, d)[0];
  const unused = into === undefined ? [] : free.filter((x) => portMode(d, x) === 'free')
    .sort((a, b) => Number(isUplink(d.model, a)) - Number(isUplink(d.model, b))).map((port) => ({ port, vlan: into, enters: true }));
  const routed = vlan === undefined ? free.filter((x) => portMode(d, x) === 'routed').map((port) => ({ port, enters: false })) : [];
  return [...ready, ...unused, ...routed];
}

/** Meilleur port pour une machine, ou pourquoi il n'y en a pas. */
export function hostSpot(p: Project, d: Device, vlan?: number): Spot | { refused: string } {
  const [best] = hostSpots(p, d, vlan);
  if (best) return best;
  const name = deviceName(d);
  if (d.kind === 'router') return { refused: `${name} n’a pas d’interface libre avec une adresse IP : branche la machine sur un switch.` };
  return { refused: hostVlans(p, d).length ? `${name} n’a plus de port libre${vlan === undefined ? '' : ` pour le VLAN ${vlan}`}.` : `${name} n’a pas encore de VLAN : ajoute-en un dans son formulaire.` };
}

/** Pourquoi une machine ne va pas sur ce port ; null si elle le peut. */
export function portWhy(p: Project, d: Device, port: string): string | null {
  const at = `${port} de ${deviceName(d)}`;
  if (wiredPorts(p, d).has(port)) return `${at} est déjà occupé.`;
  const mode = portMode(d, port);
  if (mode === 'trunk') return `${at} est un trunk : il relie des équipements, pas une machine.`;
  if (mode !== 'free') return null;
  if (d.kind === 'router') return `${at} n’a pas d’adresse IP.`;
  return hostVlans(p, d).length ? null : `${deviceName(d)} n’a pas encore de VLAN : ajoute-en un dans son formulaire.`;
}

/** Branche la machine ; un port sans usage entre dans ce VLAN. Faux si le port ne peut pas la recevoir. */
export function plugHost(p: Project, h: Host, d: Device, port: string, vlan: number | undefined, stash: Stash): boolean {
  if (d.kind === 'switch' && portMode(d, port) === 'free' && vlan !== undefined) {
    setPortMode(p, d, [port], 'access', stash);
    if (portMode(d, port) === 'access') setPortVlan(d, [port], vlan);
  }
  if (!['access', 'routed'].includes(portMode(d, port))) return false;
  h.link = { deviceId: d.id, iface: port };
  return true;
}

/** Ce qu'on écrit dans Packet Tracer (Desktop, IP Configuration), avec ses intitulés. '' : inconnu ou à remplir. */
export function hostSheet(p: Project, h: Host): [string, string][] {
  if (h.dhcp) return [['IP Configuration', 'DHCP']];
  const n = hostNet(p, h);
  return [
    ['IPv4 Address', h.ip.trim()], ['Subnet Mask', n.net ? prefixToMask(n.net.prefix) : ''],
    ['Default Gateway', n.gateway === null ? '' : formatIp(n.gateway)], ['DNS Server', n.dns],
  ];
}

/** Fiche à coller dans un compte rendu. */
export function sheetText(p: Project, h: Host): string {
  const d = p.devices.find((x) => x.id === h.link?.deviceId);
  const { vlan } = hostNet(p, h);
  const at = d ? `${deviceName(d)} ${h.link!.iface}${vlan ? `, VLAN ${vlan.id}` : ''}` : 'débranché';
  return [`${kindOf(h)} ${hostName(h)} (${at})`, ...hostSheet(p, h).map(([name, value]) => `${name} : ${value || 'à compléter'}`)].join('\n');
}

/** Règles d'ACL et de NAT qui désignent cette adresse : de quoi la remplacer dans chacune. */
export function addressUses(p: Project, ip: string): ((to: string) => void)[] {
  const old = parseIp(ip);
  if (old === null) return [];
  return p.devices.flatMap((d) => [
    ...(d.acls ?? []).flatMap((acl) => acl.rules.flatMap((r) => (acl.type === 'extended' ? [r.src, r.dst] : [r.src])))
      .flatMap((a) => (a.kind === 'host' && parseIp(a.ip) === old ? [(to: string) => { a.ip = to; }] : [])),
    ...((d.kind === 'router' && d.nat?.statics) || []).flatMap((s) => (parseIp(s.localIp) === old ? [(to: string) => { s.localIp = to; }] : [])),
  ]);
}
