import { formatIp, inNetwork, parseCidr, parseIp } from '../../addressing/ip';
import type { DhcpPool, Project, RouterDevice, Vlan } from '../../model/types';
import { isVlanId } from '../../model/vlan';
import type { Alert } from '../types';
import { error, label, mgmtCidr, warning } from '../util';
import type { Rule } from '../util';

type Entry = { r: RouterDevice; i: number; pool: DhcpPool; vlan: Vlan | undefined };

function pools(p: Project): Entry[] {
  return p.devices.flatMap((r) => r.kind === 'router'
    ? r.dhcp.map((pool, i) => ({ r, i, pool, vlan: p.vlans.find((v) => v.id === pool.vlanId) }))
    : []);
}

function vlanNotInPlan(p: Project): Alert[] {
  return pools(p).filter((e) => !e.vlan && isVlanId(e.pool.vlanId)).map(({ r, i, pool }) => error('vlan-not-in-plan',
    `${label(r)} : le pool DHCP vise le VLAN ${pool.vlanId}, absent du plan d'adressage.`, r.id, `dhcp[${i}].vlanId`));
}

function poolNoGateway(p: Project): Alert[] {
  return pools(p).filter((e) => e.vlan && !e.vlan.gateway?.trim()).map(({ r, i, vlan }) => error('dhcp-pool-no-gateway',
    `${label(r)} : le pool DHCP du VLAN ${vlan!.id} n'a pas de routeur par défaut, car le VLAN n'a pas de passerelle.`, r.id, `dhcp[${i}].vlanId`));
}

function exclusionOutside(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const { r, i, pool, vlan } of pools(p)) {
    if (!vlan) continue;
    const net = vlan.network.trim() ? parseCidr(vlan.network) : null;
    pool.excluded.forEach((e, j) => {
      const from = parseIp(e.from);
      const to = parseIp(e.to);
      const field = `dhcp[${i}].excluded[${j}]`;
      const who = `${label(r)} : l'exclusion ${j + 1} du pool VLAN ${vlan.id}`;
      // Une valeur non vide mais illisible est déjà signalée par ip-invalid.
      if ((e.from.trim() && from === null) || (e.to.trim() && to === null)) return;
      if (from === null || to === null) {
        out.push(error('dhcp-exclusion-outside', `${who} est incomplète (début ou fin manquant).`, r.id, field));
      } else if (from > to) {
        out.push(error('dhcp-exclusion-outside', `${who} est inversée (le début est après la fin).`, r.id, field));
      } else if (net && (!inNetwork(from, net.ip, net.prefix) || !inNetwork(to, net.ip, net.prefix))) {
        out.push(error('dhcp-exclusion-outside', `${who} (${e.from} à ${e.to}) sort du réseau ${vlan.network}.`, r.id, field));
      }
    });
  }
  return out;
}

function fixedNotExcluded(p: Project): Alert[] {
  const out: Alert[] = [];
  const mgmts = p.devices.flatMap((d) => {
    const c = d.kind === 'switch' ? mgmtCidr(d) : null;
    return c ? [{ name: label(d), ip: c.ip }] : [];
  });
  for (const { r, i, pool, vlan } of pools(p)) {
    const net = vlan?.network.trim() ? parseCidr(vlan.network) : null;
    const gw = vlan?.gateway?.trim() ? parseIp(vlan.gateway) : null;
    if (!vlan || !net || gw === null) continue;
    const excluded = pool.excluded.flatMap((e) => {
      const from = parseIp(e.from);
      const to = parseIp(e.to);
      return from !== null && to !== null && from <= to ? [{ from, to }] : [];
    });
    const fixed = [
      { what: `la passerelle ${formatIp(gw)}`, ip: gw },
      ...mgmts.map((m) => ({ what: `l'adresse d'administration de ${m.name} (${formatIp(m.ip)})`, ip: m.ip })),
    ];
    for (const f of fixed) {
      if (inNetwork(f.ip, net.ip, net.prefix) && !excluded.some((x) => f.ip >= x.from && f.ip <= x.to)) {
        out.push(warning('dhcp-fixed-not-excluded',
          `${label(r)} : ${f.what} est dans le pool DHCP du VLAN ${vlan.id} sans être exclue ; elle pourrait être distribuée.`, r.id, `dhcp[${i}].excluded`));
      }
    }
  }
  return out;
}

export const dhcpRules: Rule[] = [
  { name: 'vlan-not-in-plan (DHCP)', run: vlanNotInPlan },
  { name: 'dhcp-pool-no-gateway', run: poolNoGateway },
  { name: 'dhcp-exclusion-outside', run: exclusionOutside },
  { name: 'dhcp-fixed-not-excluded', run: fixedNotExcluded },
];
