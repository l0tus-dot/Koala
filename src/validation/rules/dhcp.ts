import { broadcastOf, formatIp, inNetwork, networkOf, parseCidr, parseIp } from '../../addressing/ip';
import { l3WrittenSubnets, poolExclusions, poolLines, switchL3 } from '../../generators/cisco-ios/l3';
import type { Device, DhcpPool, Project, Vlan } from '../../model/types';
import { isVlanId } from '../../model/vlan';
import type { Alert } from '../types';
import { error, label, vlanNo, warning, whyNotUnicast, writtenMgmtCidr } from '../util';
import type { Rule } from '../util';
import { whyNotHost } from './addresses';

/** Pool DHCP d'un routeur ou d'un 3560 ; `at` : chemin du pool dans la saisie (« dhcp[0] », « l3.dhcp[0] »). */
type Entry = { r: Device; at: string; pool: DhcpPool; vlan: Vlan | undefined };

/** Pools écrits par un routeur ou par la partie L3 en vigueur d'un switch (aucun sur un 2960). */
export function pools(p: Project): Entry[] {
  return p.devices.flatMap((r) => {
    const list = r.kind === 'router' ? r.dhcp : switchL3(r)?.dhcp ?? [];
    const base = r.kind === 'router' ? 'dhcp' : 'l3.dhcp';
    return list.map((pool, i) => ({ r, at: `${base}[${i}]`, pool, vlan: p.vlans.find((v) => v.id === pool.vlanId) }));
  });
}

function vlanNotInPlan(p: Project): Alert[] {
  return pools(p).filter((e) => !e.vlan && isVlanId(e.pool.vlanId)).map(({ r, at, pool }) => error('vlan-not-in-plan',
    `${label(r)} : le pool DHCP vise le VLAN ${vlanNo(pool.vlanId)}, absent du plan d'adressage.`, r.id, `${at}.vlanId`));
}

function poolNoGateway(p: Project): Alert[] {
  return pools(p).filter((e) => e.vlan && !e.vlan.gateway?.trim()).map(({ r, at, vlan }) => error('dhcp-pool-no-gateway',
    `${label(r)} : le pool DHCP du VLAN ${vlan!.id} n'a pas de routeur par défaut, car le VLAN n'a pas de passerelle.`, r.id, `${at}.vlanId`));
}

function exclusionOutside(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const { r, at, pool, vlan } of pools(p)) {
    if (!vlan) continue;
    const net = vlan.network.trim() ? parseCidr(vlan.network) : null;
    pool.excluded.forEach((e, j) => {
      const from = parseIp(e.from);
      const to = parseIp(e.to);
      const field = `${at}.excluded[${j}]`;
      const who = `${label(r)} : l'exclusion ${j + 1} du pool VLAN ${vlanNo(vlan.id)}`;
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
    // Adresse d'administration non écrite (son VLAN porte une SVI de routage, l3-svi-mgmt) : rien à exclure.
    const c = d.kind === 'switch' ? writtenMgmtCidr(p, d) : null;
    return c ? [{ name: label(d), ip: c.ip }] : [];
  });
  for (const { r, at, pool, vlan } of pools(p)) {
    const net = vlan?.network.trim() ? parseCidr(vlan.network) : null;
    const gw = vlan?.gateway?.trim() ? parseIp(vlan.gateway) : null;
    if (!vlan || !net || gw === null) continue;
    const excluded = poolExclusions(pool);
    const fixed = [
      { what: `la passerelle ${formatIp(gw)}`, ip: gw },
      ...mgmts.map((m) => ({ what: `l'adresse d'administration de ${m.name} (${formatIp(m.ip)})`, ip: m.ip })),
    ];
    for (const f of fixed) {
      if (inNetwork(f.ip, net.ip, net.prefix) && !excluded.some((x) => f.ip >= x.from && f.ip <= x.to)) {
        out.push(warning('dhcp-fixed-not-excluded',
          `${label(r)} : ${f.what} est dans le pool DHCP du VLAN ${vlanNo(vlan.id)} sans être exclue ; elle pourrait être distribuée.`, r.id, `${at}.excluded`));
      }
    }
  }
  return out;
}

function poolDuplicate(p: Project): Alert[] {
  const all = pools(p);
  return all.flatMap((e) => {
    const same = all.filter((x) => x.r === e.r && x.pool.vlanId === e.pool.vlanId);
    if (!isVlanId(e.pool.vlanId) || same[1] !== e) return [];
    const [first, second] = same.map((x) => all.filter((y) => y.r === x.r).indexOf(x) + 1);
    return [error('dhcp-pool-duplicate',
      `${label(e.r)} : le VLAN ${vlanNo(e.pool.vlanId)} a deux pools DHCP sur cet équipement (pools ${first} et ${second}) : l'IOS n'en fait qu'un, et les réglages du second (DNS, domaine) remplacent ceux du premier. Garde-en un seul.`,
      e.r.id, `${e.at}.vlanId`)];
  });
}

/** Adresses de relais (ip helper-address) qui ne désignent aucun serveur : 255.255.255.255, réseau, diffusion, multicast… */
function helperInvalid(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const helpers = d.kind === 'router'
      ? (d.roas ? [{ text: d.roas.helperAddress, field: 'roas.helperAddress' }] : [])
      : (switchL3(d)?.svis ?? []).map((s, i) => ({ text: s.helperAddress, field: `l3.svis[${i}].helperAddress` }));
    const nets = [...p.vlans.flatMap((v) => parseCidr(v.network) ?? []), ...l3WrittenSubnets(p, d)];
    return helpers.flatMap(({ text, field }) => {
      const ip = parseIp(text);
      if (ip === null) return [];
      const net = nets.find((n) => inNetwork(ip, n.ip, n.prefix));
      const why = whyNotUnicast(ip) ?? (net && net.prefix <= 30 ? whyNotHost(ip, net.prefix) : null);
      return why ? [warning('helper-invalid',
        `${label(d)} : l'adresse de relais DHCP ${formatIp(ip)} n'est pas celle d'un serveur (${why}) : les demandes DHCP n'arriveront pas. Mets l'adresse du serveur DHCP.`,
        d.id, field)] : [];
    });
  });
}

/** Pool écrit dont toutes les adresses sont exclues, par lui ou par un autre pool de l'équipement (les exclusions sont globales). */
function allExcluded(p: Project): Alert[] {
  const all = pools(p).filter(({ pool }) => poolLines(p, pool).length > 0);
  return all.flatMap(({ r, at, vlan }) => {
    const net = vlan ? parseCidr(vlan.network) : null;
    if (!vlan || !net) return [];
    const first = networkOf(net.ip, net.prefix) + 1;
    const last = broadcastOf(networkOf(net.ip, net.prefix), net.prefix) - 1;
    let free = first;
    for (const { from, to } of all.filter((e) => e.r === r).flatMap((e) => poolExclusions(e.pool)).sort((a, b) => a.from - b.from)) {
      if (from <= free && to >= free) free = to + 1;
    }
    return free <= last ? [] : [warning('dhcp-all-excluded',
      `${label(r)} : toutes les adresses du pool DHCP du VLAN ${vlanNo(vlan.id)} (${formatIp(first)} à ${formatIp(last)}) sont exclues ; aucun poste ne recevra d'adresse. Réduis les exclusions.`,
      r.id, `${at}.excluded`)];
  });
}

export const dhcpRules: Rule[] = [
  { name: 'vlan-not-in-plan (DHCP)', run: vlanNotInPlan },
  { name: 'dhcp-pool-no-gateway', run: poolNoGateway },
  { name: 'dhcp-exclusion-outside', run: exclusionOutside },
  { name: 'dhcp-fixed-not-excluded', run: fixedNotExcluded },
  { name: 'dhcp-pool-duplicate', run: poolDuplicate },
  { name: 'helper-invalid', run: helperInvalid },
  { name: 'dhcp-all-excluded', run: allExcluded },
];
