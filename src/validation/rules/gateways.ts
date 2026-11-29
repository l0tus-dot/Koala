import { modelPorts } from '../../catalog/ports';
import type { Project } from '../../model/types';
import type { Alert } from '../types';
import { error, label, warning } from '../util';
import type { Rule } from '../util';

/** Routeurs dont le ROAS est utilisable (le générateur ignore un ROAS sur une interface inconnue). */
function roasRouters(p: Project) {
  return p.devices.flatMap((d) =>
    d.kind === 'router' && d.roas && modelPorts(d.model, d.roas.iface)?.length === 1 ? [{ r: d, roas: d.roas }] : []);
}

/** Routeurs qui desservent chaque VLAN : ceux du ROAS, natif compris. */
function servers(p: Project): Map<number, { id: string; name: string }[]> {
  const map = new Map<number, { id: string; name: string }[]>();
  for (const { r, roas } of roasRouters(p)) {
    const ids = new Set(roas.vlanIds);
    if (roas.nativeVlan !== undefined) ids.add(roas.nativeVlan);
    for (const id of ids) map.set(id, [...(map.get(id) ?? []), { id: r.id, name: label(r) }]);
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
      `Le VLAN ${v.id} a une passerelle (${v.gateway}) mais aucun routeur ne la porte : coche ce VLAN sur le router-on-a-stick d'un routeur.`,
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
