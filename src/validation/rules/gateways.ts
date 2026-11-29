import type { Project } from '../../model/types';
import type { Alert } from '../types';
import { error, label, singlePort, warning } from '../util';

export function gatewayRules(p: Project): Alert[] {
  const out: Alert[] = [];
  const routers = p.devices.filter((d) => d.kind === 'router');

  // VLAN desservis par un routeur : ceux du ROAS, natif compris (le générateur ignore un ROAS sur une interface inconnue).
  const servedBy = new Map<number, string[]>();
  for (const r of routers) {
    if (!r.roas || !singlePort(r, r.roas.iface)) continue;
    const ids = new Set(r.roas.vlanIds);
    if (r.roas.nativeVlan !== undefined) ids.add(r.roas.nativeVlan);
    for (const id of ids) servedBy.set(id, [...(servedBy.get(id) ?? []), label(r)]);

    const native = r.roas.nativeVlan;
    for (const id of new Set(r.roas.vlanIds)) {
      const vlan = p.vlans.find((v) => v.id === id);
      if (vlan && id !== native && !vlan.gateway?.trim()) {
        out.push(error('roas-vlan-no-gateway',
          `${label(r)} : le VLAN ${id} est coché sur le ROAS mais n'a pas de passerelle dans le plan d'adressage.`, r.id, 'roas.vlanIds'));
      }
    }
  }

  const seen = new Set<number>();
  p.vlans.forEach((v, i) => {
    if (!v.gateway?.trim() || routers.length === 0 || seen.has(v.id)) return;
    seen.add(v.id);
    const servers = servedBy.get(v.id) ?? [];
    if (servers.length === 0) {
      out.push(warning('gateway-unserved',
        `Le VLAN ${v.id} a une passerelle (${v.gateway}) mais aucun routeur ne la porte.`, undefined, `vlans[${i}].gateway`));
    } else if (servers.length > 1) {
      out.push(error('gateway-served-twice',
        `Le VLAN ${v.id} est desservi par plusieurs routeurs (${servers.join(', ')}).`, undefined, `vlans[${i}].gateway`));
    }
  });
  return out;
}
