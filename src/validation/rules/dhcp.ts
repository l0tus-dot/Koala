import { formatIp, inNetwork, parseCidr, parseIp } from '../../addressing/ip';
import type { Project, RouterDevice } from '../../model/types';
import type { Alert } from '../types';
import { error, label, warning } from '../util';

export function dhcpRules(p: Project): Alert[] {
  const out: Alert[] = [];
  const routers = p.devices.filter((d): d is RouterDevice => d.kind === 'router');
  const mgmts = p.devices.flatMap((d) => {
    const c = d.kind === 'switch' && d.mgmt ? parseCidr(d.mgmt.ip) : null;
    return c ? [{ name: label(d), ip: c.ip }] : [];
  });

  for (const r of routers) {
    r.dhcp.forEach((pool, i) => {
      const vlan = p.vlans.find((v) => v.id === pool.vlanId);
      if (!vlan) {
        out.push(error('vlan-not-in-plan', `${label(r)} : le pool DHCP vise le VLAN ${pool.vlanId}, absent du plan d'adressage.`, r.id, `dhcp[${i}].vlanId`));
        return;
      }
      if (!vlan.gateway?.trim()) {
        out.push(error('dhcp-pool-no-gateway',
          `${label(r)} : le pool DHCP du VLAN ${vlan.id} n'a pas de routeur par défaut, car le VLAN n'a pas de passerelle.`, r.id, `dhcp[${i}].vlanId`));
        return;
      }
      const net = parseCidr(vlan.network);
      const excluded: { from: number; to: number }[] = [];
      pool.excluded.forEach((e, j) => {
        const from = parseIp(e.from);
        const to = parseIp(e.to);
        const field = `dhcp[${i}].excluded[${j}]`;
        const who = `${label(r)} : l'exclusion ${j + 1} du pool VLAN ${vlan.id}`;
        // Une valeur non vide mais illisible est déjà signalée par ip-invalid.
        if (e.from.trim() && from === null) return;
        if (e.to.trim() && to === null) return;
        if (from === null || to === null) {
          out.push(error('dhcp-exclusion-outside', `${who} est incomplète (début ou fin manquant).`, r.id, field));
        } else if (from > to) {
          out.push(error('dhcp-exclusion-outside', `${who} est inversée (le début est après la fin).`, r.id, field));
        } else if (net && (!inNetwork(from, net.ip, net.prefix) || !inNetwork(to, net.ip, net.prefix))) {
          out.push(error('dhcp-exclusion-outside', `${who} (${e.from} à ${e.to}) sort du réseau ${vlan.network}.`, r.id, field));
        } else {
          excluded.push({ from, to });
        }
      });

      if (!net) return;
      const isExcluded = (ip: number): boolean => excluded.some((x) => ip >= x.from && ip <= x.to);
      const gw = parseIp(vlan.gateway);
      const fixed = [
        ...(gw === null ? [] : [{ what: `la passerelle ${formatIp(gw)}`, ip: gw }]),
        ...mgmts.map((m) => ({ what: `l'adresse d'administration de ${m.name} (${formatIp(m.ip)})`, ip: m.ip })),
      ];
      for (const f of fixed) {
        if (inNetwork(f.ip, net.ip, net.prefix) && !isExcluded(f.ip)) {
          out.push(warning('dhcp-fixed-not-excluded',
            `${label(r)} : ${f.what} est dans le pool DHCP du VLAN ${vlan.id} sans être exclue ; elle pourrait être distribuée.`, r.id, `dhcp[${i}].excluded`));
        }
      }
    });
  }
  return out;
}
