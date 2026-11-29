import { inNetwork, parseCidr, parseIp } from '../../addressing/ip';
import { modelPorts } from '../../catalog/ports';
import type { Device, Project } from '../../model/types';
import type { Alert } from '../types';
import { error, label, warning } from '../util';
import type { Rule } from '../util';

/** Routeurs dont le ROAS est utilisable (le générateur ignore un ROAS sur une interface inconnue). */
function roasRouters(p: Project) {
  return p.devices.flatMap((d) =>
    d.kind === 'router' && d.roas && modelPorts(d.model, d.roas.iface)?.length === 1 ? [{ r: d, roas: d.roas }] : []);
}

/**
 * Routeurs qui desservent chaque VLAN : ceux du ROAS, natif compris, et ceux dont une interface physique
 * porte l'adresse de passerelle du VLAN avec le préfixe du VLAN.
 */
function servers(p: Project): Map<number, { id: string; name: string }[]> {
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
      if (!c) continue;
      for (const v of p.vlans) {
        const net = v.network.trim() ? parseCidr(v.network) : null;
        const gw = v.gateway?.trim() ? parseIp(v.gateway) : null;
        if (net && gw === c.ip && c.prefix === net.prefix && inNetwork(gw, net.ip, net.prefix)) serve(v.id, r);
      }
    }
  }
  return map;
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

function gatewayUnserved(p: Project): Alert[] {
  if (!p.devices.some((d) => d.kind === 'router')) return [];
  const served = servers(p);
  const seen = new Set<number>();
  return p.vlans.flatMap((v, i) => {
    if (!v.gateway?.trim() || seen.has(v.id)) return [];
    seen.add(v.id);
    return served.has(v.id) ? [] : [warning('gateway-unserved',
      `Le VLAN ${v.id} a une passerelle (${v.gateway}) mais aucun routeur ne la porte : coche ce VLAN sur le router-on-a-stick d'un routeur, ou donne cette adresse à une interface du routeur.`,
      undefined, `vlans[${i}].gateway`)];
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
      `Le VLAN ${v.id} est desservi par plusieurs routeurs (${list.map((x) => x.name).join(', ')}) : une seule passerelle par VLAN.`,
      list[1].id, `vlans[${i}].gateway`)];
  });
}

export const gatewayRules: Rule[] = [
  { name: 'roas-vlan-no-gateway', run: roasVlanNoGateway },
  { name: 'gateway-unserved', run: gatewayUnserved },
  { name: 'gateway-served-twice', run: gatewayServedTwice },
];
