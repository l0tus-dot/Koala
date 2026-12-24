import { isHostAddress, networkOf, parseCidr } from '../addressing/ip';
import { modelPorts } from '../catalog/ports';
import { switchL3 } from '../generators/cisco-ios/l3';
import { vlanGateway } from '../generators/cisco-ios/router-ifaces';
import { deviceOf, ofProject } from '../model/memo';
import type { Device, Host, Project, Vlan } from '../model/types';
import { writtenRanges, type writtenPools, type Range } from './rules/dhcp';
import { label } from './util';

export type HostNet = {
  /** Pourquoi la machine n'a pas de réseau ; null si elle en a un. */
  why: string | null;
  cause: 'host-unplugged' | 'host-port' | 'host-no-network' | null;
  vlan?: Vlan;
  net: { ip: number; prefix: number } | null;
  gateway: number | null;
  /** Adresse fixe : DNS saisi, sinon celui du pool ; DHCP : celui du pool. '' : aucun. */
  dns: string;
  /** Premier pool DHCP écrit de son VLAN, et adresses qu'il distribue. */
  pool: ReturnType<typeof writtenPools>[number] | undefined;
  ranges: Range[];
};

type Plugged = { vlan?: Vlan; net: { ip: number; prefix: number }; gateway: number | null };
type Refused = { vlan?: Vlan; cause: NonNullable<HostNet['cause']>; why: string };

/** Réseau et passerelle que donne un port, avec les priorités du générateur : port routé, trunk, puis accès. */
function netOfPort(p: Project, d: Device, port: string): Plugged | Refused {
  const at = `le port ${port} de ${label(d)}`;
  const is = (x: { iface: string }) => modelPorts(d.model, x.iface)?.[0] === port;
  if (d.kind === 'router' && d.roas && is(d.roas)) return { cause: 'host-port', why: `${at} est un trunk (router-on-a-stick)` };
  const routed = (d.kind === 'router' ? d.interfaces : switchL3(d)?.routedPorts ?? []).find(is);
  if (routed || d.kind === 'router') {
    const c = parseCidr(routed?.ip ?? '');
    if (!c || !isHostAddress(c.ip, c.prefix)) return { cause: 'host-no-network', why: `${at} n'a pas d'adresse IP utilisable` };
    const net = { ip: networkOf(c.ip, c.prefix), prefix: c.prefix };
    const vlan = p.vlans.find((v) => {
      const n = parseCidr(v.network);
      return n && n.prefix === net.prefix && networkOf(n.ip, n.prefix) === net.ip;
    });
    return { vlan, net, gateway: c.ip };
  }
  if (d.trunks.some(is)) return { cause: 'host-port', why: `${at} est un trunk : il relie des équipements entre eux` };
  const rows = d.access.filter((a) => modelPorts(d.model, a.ports)?.includes(port));
  // Comme dans la configuration, une ligne dont le VLAN n'est pas au plan ne compte pas, sauf s'il n'y a qu'elle.
  const id = (rows.findLast((a) => a.vlanId === 1 || p.vlans.some((v) => v.id === a.vlanId)) ?? rows.at(-1))?.vlanId;
  if (id === undefined) return { cause: 'host-port', why: d.parkUnused ? `${at} n'a aucun VLAN et sera éteint avec les ports inutilisés` : `${at} n'a aucun VLAN attribué : il reste dans le VLAN 1` };
  const vlan = p.vlans.find((v) => v.id === id);
  const c = vlan && parseCidr(vlan.network);
  if (!c) return { cause: 'host-no-network', why: `le VLAN ${id} n'a pas de réseau dans le plan d'adressage`, vlan };
  return { vlan, net: { ip: networkOf(c.ip, c.prefix), prefix: c.prefix }, gateway: vlanGateway(vlan)?.ip ?? null };
}

function plug(p: Project, h: Host): Plugged | Refused {
  if (!h.link?.iface.trim()) return { cause: 'host-unplugged', why: "elle n'est branchée à aucun port" };
  const d = deviceOf(p, h.link.deviceId);
  if (!d) return { cause: 'host-port', why: "l'équipement où elle était branchée n'existe plus" };
  const ports = modelPorts(d.model, h.link.iface);
  return ports?.length === 1 ? netOfPort(p, d, ports[0]) : { cause: 'host-port', why: `le port ${h.link.iface.trim()} n'existe pas sur ${label(d)}` };
}

/** Ce qu'une machine reçoit du port où elle est branchée : calculé, jamais enregistré. */
export function hostNet(p: Project, h: Host): HostNet {
  // En DHCP, le DNS saisi du temps de l'adresse fixe ne sert pas.
  const own = h.dhcp ? '' : h.dns.trim();
  const at = plug(p, h);
  if ('why' in at) return { ...at, net: null, gateway: null, dns: own, pool: undefined, ranges: [] };
  const { vlan } = at;
  const { e: pool, ranges = [] } = (vlan && firstPool(p).get(vlan)) ?? {};
  return { why: null, cause: null, ...at, dns: own || pool?.pool.dns.trim() || '', pool, ranges };
}

/** VLAN → premier pool écrit qui le sert. */
const firstPool = ofProject((p: Project) => {
  const out = new Map<Vlan, ReturnType<typeof writtenRanges>[number]>();
  for (const x of writtenRanges(p)) if (x.e.vlan && !out.has(x.e.vlan)) out.set(x.e.vlan, x);
  return out;
});
