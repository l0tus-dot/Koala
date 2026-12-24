import { inNetwork, parseCidr, parseIp } from '../../addressing/ip';
import { modelPorts } from '../../catalog/ports';
import { roasIds } from '../../generators/cisco-ios/router-ifaces';
import { l3WrittenSubnets, routingSviVlans, switchL3 } from '../../generators/cisco-ios/l3';
import { ofPlan, ofProject } from '../../model/memo';
import type { Device, Project } from '../../model/types';
import type { Alert } from '../types';
import { error, label, vlanNo, warning } from '../util';
import type { Rule } from '../util';
import { pools } from './dhcp';

/** Routeurs dont le ROAS est utilisable (le générateur ignore un ROAS sur une interface inconnue). */
function roasRouters(p: Project) {
  return p.devices.flatMap((d) =>
    d.kind === 'router' && d.roas && modelPorts(d.model, d.roas.iface)?.length === 1 ? [{ r: d, roas: d.roas }] : []);
}

/** VLAN dont l'adresse (interface physique d'un routeur, port routé d'un 3560) est la passerelle, avec le préfixe du VLAN. */
function gatewayVlans(p: Project, c: { ip: number; prefix: number }): number[] {
  return (gateways(p).get(c.ip) ?? []).filter((x) => x.prefix === c.prefix).map((x) => x.id);
}

/** Passerelle, dans le réseau de son VLAN → VLAN et préfixe, dans l'ordre du plan. */
const gateways = ofPlan((vlans) => {
  const out = new Map<number, { id: number; prefix: number }[]>();
  for (const v of vlans) {
    const net = v.network.trim() ? parseCidr(v.network) : null;
    const gw = v.gateway?.trim() ? parseIp(v.gateway) : null;
    if (net && gw !== null && inNetwork(gw, net.ip, net.prefix)) out.set(gw, [...out.get(gw) ?? [], { id: v.id, prefix: net.prefix }]);
  }
  return out;
});

/**
 * Équipements qui desservent chaque VLAN : routeurs du ROAS, natif compris ; switchs de niveau 3 par leurs SVI de routage écrites,
 * même sans routage IP (l3-routing-off-svis explique le reste) ; interface physique d'un routeur ou port routé écrit d'un 3560
 * qui porte l'adresse de passerelle du VLAN avec le préfixe du VLAN.
 */
const servers = ofProject((p: Project): Map<number, { id: string; name: string }[]> => {
  const map = new Map<number, { id: string; name: string }[]>();
  // Un même routeur (ROAS et interface physique) ne compte qu'une fois.
  const serve = (vlanId: number, r: Device): void => {
    const list = map.get(vlanId) ?? [];
    if (!list.some((x) => x.id === r.id)) map.set(vlanId, [...list, { id: r.id, name: label(r) }]);
  };
  for (const { r, roas } of roasRouters(p)) {
    const ids = new Set(roas.vlanIds);
    if (roas.nativeVlan !== undefined) ids.add(roas.nativeVlan);
    for (const id of ids) serve(id, r);
  }
  for (const r of p.devices) {
    if (r.kind !== 'router') continue;
    for (const itf of r.interfaces) {
      const c = modelPorts(r.model, itf.iface)?.length === 1 && itf.ip.trim() ? parseCidr(itf.ip) : null;
      if (c) for (const id of gatewayVlans(p, c)) serve(id, r);
    }
  }
  for (const sw of p.devices) {
    if (sw.kind !== 'switch' || !switchL3(sw)) continue;
    for (const s of l3WrittenSubnets(p, sw)) {
      if (s.source.kind === 'svi') serve(s.source.vlanId, sw);
      if (s.source.kind === 'routed') for (const id of gatewayVlans(p, s)) serve(id, sw);
    }
  }
  return map;
});

/** Switch de niveau 3 dont la partie L3 est en vigueur. */
const isL3Switch = (d: Device): boolean => d.kind === 'switch' && switchL3(d) !== null;

/** VLAN qui ont une SVI de routage candidate : une SVI non écrite est déjà expliquée (iface-overlap, l3-svi-*). */
function sviCandidateVlans(p: Project): Set<number> {
  return new Set(p.devices.flatMap((d) => (d.kind === 'switch' ? routingSviVlans(p, d) : [])));
}

function roasVlanNoGateway(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const { r, roas } of roasRouters(p)) {
    for (const id of new Set(roas.vlanIds)) {
      const vlan = p.vlans.find((v) => v.id === id);
      if (vlan && id !== roas.nativeVlan && !vlan.gateway?.trim()) {
        out.push(error('roas-vlan-no-gateway',
          `${label(r)} : le VLAN ${id} est coché sur le ROAS mais n'a pas de passerelle dans le plan d'adressage.`, r.id, 'roas.vlanIds'));
      }
    }
  }
  return out;
}

/** VLAN avec passerelle mais sans réseau, donc sans masque : sous-interface ROAS sans adresse et pool DHCP non écrit. Une alerte par VLAN. */
function vlanNoNetwork(p: Project): Alert[] {
  const uses = new Map<number, Map<Device, string[]>>();
  const add = (id: number, d: Device, what: string): void => {
    const byDevice = uses.get(id) ?? new Map<Device, string[]>();
    byDevice.set(d, [...new Set([...(byDevice.get(d) ?? []), what])]);
    uses.set(id, byDevice);
  };
  for (const { r } of roasRouters(p)) for (const id of roasIds(r).ids) add(id, r, 'router-on-a-stick');
  for (const { r, pool } of pools(p)) add(pool.vlanId, r, 'pool DHCP');
  return p.vlans.flatMap((v, i) => {
    const users = uses.get(v.id);
    // Réseau illisible : ip-invalid ; deuxième saisie du VLAN : vlan-duplicate.
    if (!users || !v.gateway?.trim() || v.network.trim() || p.vlans.findIndex((x) => x.id === v.id) !== i) return [];
    const who = [...users].map(([d, what]) => `${label(d)} (${what.join(', ')})`).join(', ');
    return [error('vlan-no-network',
      `Le VLAN ${vlanNo(v.id)} a une passerelle (${v.gateway.trim()}) mais pas de réseau : sans masque, ${who} n'écrira ni adresse ni pool DHCP pour ce VLAN. Saisis le réseau, par exemple 192.168.10.0/24.`,
      undefined, `vlans[${i}].network`)];
  });
}

function gatewayUnserved(p: Project): Alert[] {
  const l3 = p.devices.some(isL3Switch);
  if (!l3 && !p.devices.some((d) => d.kind === 'router')) return [];
  const served = servers(p);
  const candidates = sviCandidateVlans(p);
  // Adresse portée par une interface avec un autre masque que le plan : gateway-mask-mismatch le dit déjà.
  const carried = new Set(p.devices.flatMap((d) => l3WrittenSubnets(p, d).map((s) => s.ip)));
  const seen = new Set<number>();
  return p.vlans.flatMap((v, i) => {
    // Un numéro illisible est déjà signalé (vlan-id-invalid).
    if (Number.isNaN(v.id) || !v.gateway?.trim() || seen.has(v.id) || candidates.has(v.id)) return [];
    seen.add(v.id);
    const text = l3
      ? `Aucun routeur ni switch de niveau 3 ne porte la passerelle ${v.gateway} : coche le VLAN ${vlanNo(v.id)} en SVI de routage ou sur un router-on-a-stick, ou donne-la à une interface.`
      : `Aucun routeur ne porte la passerelle ${v.gateway} : coche le VLAN ${vlanNo(v.id)} sur son router-on-a-stick, ou donne-la à une interface.`;
    return served.has(v.id) || carried.has(parseIp(v.gateway) ?? -1) ? [] : [warning('gateway-unserved', text, undefined, `vlans[${i}].gateway`)];
  });
}

function gatewayServedTwice(p: Project): Alert[] {
  const served = servers(p);
  const seen = new Set<number>();
  return p.vlans.flatMap((v, i) => {
    const list = served.get(v.id) ?? [];
    if (!v.gateway?.trim() || list.length < 2 || seen.has(v.id)) return [];
    seen.add(v.id);
    return [error('gateway-served-twice',
      `Le VLAN ${vlanNo(v.id)} est desservi par plusieurs équipements (${list.map((x) => x.name).join(', ')}) : une seule passerelle par VLAN.`,
      list[1].id, `vlans[${i}].gateway`)];
  });
}

export const gatewayRules: Rule[] = [
  { name: 'roas-vlan-no-gateway', run: roasVlanNoGateway, each: true },
  { name: 'vlan-no-network', run: vlanNoNetwork },
  { name: 'gateway-unserved', run: gatewayUnserved },
  { name: 'gateway-served-twice', run: gatewayServedTwice },
];
