import { broadcastOf, formatIp, inNetwork, networkOf, parseCidr, parseIp } from '../../addressing/ip';
import { l3WrittenSubnets, poolExclusions, poolLines, switchL3, writtenSvis } from '../../generators/cisco-ios/l3';
import { ofDeviceAndPlan, ofPlan, ofProject } from '../../model/memo';
import type { Device, DhcpPool, Project, Vlan } from '../../model/types';
import { isVlanId } from '../../model/vlan';
import type { Alert } from '../types';
import { addressOwners, error, label, vlanNo, warning, whyNotUnicast, writtenMgmtCidr } from '../util';
import type { Rule } from '../util';
import { whyNotHost } from './addresses';

/** Pool DHCP d'un routeur ou d'un 3560 ; `at` : chemin du pool dans la saisie (« dhcp[0] », « l3.dhcp[0] »). */
type Entry = { r: Device; at: string; pool: DhcpPool; vlan: Vlan | undefined };

/** Pools écrits par un routeur ou par la partie L3 en vigueur d'un switch (aucun sur un 2960). */
export const pools = ofProject((p: Project): Entry[] => p.devices.flatMap((r) => poolsOf(p, r)));

const poolsOf = ofDeviceAndPlan((p: Project, r: Device): Entry[] => {
  const list = r.kind === 'router' ? r.dhcp : switchL3(r)?.dhcp ?? [];
  const base = r.kind === 'router' ? 'dhcp' : 'l3.dhcp';
  return list.map((pool, i) => ({ r, at: `${base}[${i}]`, pool, vlan: p.vlans.find((v) => v.id === pool.vlanId) }));
});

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

export type Range = { from: number; to: number };

/** Pools écrits et adresses que chacun distribue vraiment. */
export const writtenRanges = ofProject((p: Project): { e: Entry; ranges: Range[] }[] => p.devices.flatMap((r) => rangesOf(p, r)));

const rangesOf = ofDeviceAndPlan((p: Project, r: Device) => writtenPoolsOf(p, r).map((e, _, all) => ({ e, ranges: freeRanges(e, all) })));

/** Adresses que ce pool distribue vraiment. all : pools écrits, au moins ceux de son équipement ; ses exclusions valent pour tous les siens. */
function freeRanges({ r, vlan }: Entry, all: Entry[]): Range[] {
  const net = vlan ? parseCidr(vlan.network) : null;
  if (!net) return [];
  const out: Range[] = [];
  let from = networkOf(net.ip, net.prefix) + 1;
  const last = broadcastOf(from, net.prefix) - 1;
  const excluded = all.filter((e) => e.r === r).flatMap((e) => poolExclusions(e.pool)).sort((a, b) => a.from - b.from);
  for (const x of [...excluded, { from: last + 1, to: last + 1 }]) {
    if (x.from > from && from <= last) out.push({ from, to: Math.min(x.from - 1, last) });
    from = Math.max(from, x.to + 1);
  }
  return out;
}

/** Adresse fixe que ce pool distribue aussi ; la correction l'ajoute aux exclusions, sauf si c'est la dernière qui lui reste. */
export function notExcluded({ r, at, pool }: Entry, ranges: Range[], ip: number, what: string): Alert {
  const text = formatIp(ip);
  const only = ranges.every((x) => x.from === ip && x.to === ip);
  return warning('dhcp-fixed-not-excluded',
    `${label(r)} : ${what} est dans le pool DHCP du VLAN ${vlanNo(pool.vlanId)} sans être exclue ; elle pourrait être distribuée.`, r.id, `${at}.excluded`, only ? undefined : {
      safe: true, label: `Exclure ${text}`,
      apply: (q) => void pools(q).find((e) => e.r.id === r.id && e.at === at)?.pool.excluded.push({ from: text, to: text }),
    });
}

function fixedNotExcluded(p: Project): Alert[] {
  const out: Alert[] = [];
  const mgmts = p.devices.flatMap((d) => {
    // Adresse d'administration non écrite (son VLAN porte une SVI de routage, l3-svi-mgmt) : rien à exclure.
    const c = d.kind === 'switch' ? writtenMgmtCidr(p, d) : null;
    return c ? [{ name: label(d), ip: c.ip }] : [];
  });
  // Pool non écrit (passerelle illisible…) : rien ne sera distribué, rien à exclure.
  for (const { e: entry, ranges } of writtenRanges(p)) {
    const { vlan } = entry;
    const net = vlan?.network.trim() ? parseCidr(vlan.network) : null;
    const gw = vlan?.gateway?.trim() ? parseIp(vlan.gateway) : null;
    if (!vlan || !net || gw === null) continue;
    const given = (ip: number) => ranges.some((x) => ip >= x.from && ip <= x.to);
    if (given(gw)) out.push(notExcluded(entry, ranges, gw, `la passerelle ${formatIp(gw)}`));
    for (const m of mgmts) if (given(m.ip)) out.push(notExcluded(entry, ranges, m.ip, `l'adresse d'administration de ${m.name} (${formatIp(m.ip)})`));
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

const planNets = ofPlan((vlans) => vlans.flatMap((v) => parseCidr(v.network) ?? []));

/** Adresses de relais (ip helper-address) qui ne désignent aucun serveur : 255.255.255.255, réseau, diffusion, multicast… */
function helperInvalid(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const helpers = d.kind === 'router'
      ? (d.roas ? [{ text: d.roas.helperAddress, field: 'roas.helperAddress' }] : [])
      : (switchL3(d)?.svis ?? []).map((s, i) => ({ text: s.helperAddress, field: `l3.svis[${i}].helperAddress` }));
    if (!helpers.some((h) => h.text)) return [];
    const nets = [...planNets(p), ...l3WrittenSubnets(p, d)];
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
  return writtenRanges(p).flatMap(({ e: { r, at, vlan }, ranges }) => {
    const net = vlan ? parseCidr(vlan.network) : null;
    if (!vlan || !net) return [];
    const first = networkOf(net.ip, net.prefix) + 1;
    const last = broadcastOf(networkOf(net.ip, net.prefix), net.prefix) - 1;
    return ranges.length ? [] : [warning('dhcp-all-excluded',
      `${label(r)} : toutes les adresses du pool DHCP du VLAN ${vlanNo(vlan.id)} (${formatIp(first)} à ${formatIp(last)}) sont exclues ; aucun poste ne recevra d'adresse. Réduis les exclusions.`,
      r.id, `${at}.excluded`)];
  });
}

/** Relais DHCP écrit : équipement passerelle, adresse visée, VLAN dont il relaie les demandes, champ saisi. */
type Relay = { d: Device; helper: number; vlans: number[]; field: string };

/** Relais réellement écrits : sous-interfaces ROAS avec adresse, SVI de routage écrites d'un 3560. */
export const relays = ofProject((p: Project): Relay[] => {
  return p.devices.flatMap((d): Relay[] => {
    if (d.kind === 'router') {
      const helper = d.roas ? parseIp(d.roas.helperAddress) : null;
      const vlans = l3WrittenSubnets(p, d).flatMap((s) => (s.source.kind === 'roas' ? [s.source.vlanId] : []));
      return helper !== null && vlans.length ? [{ d, helper, vlans, field: 'roas.helperAddress' }] : [];
    }
    const l3 = switchL3(d);
    return l3 ? writtenSvis(p, d).flatMap((id) => {
      const i = l3.svis.findIndex((s) => s.vlanId === id);
      const helper = parseIp(l3.svis[i].helperAddress);
      return helper === null ? [] : [{ d, helper, vlans: [id], field: `l3.svis[${i}].helperAddress` }];
    }) : [];
  });
});

/** Adresses écrites d'un équipement : interfaces, sous-interfaces, SVI, ports routés, administration. */
const addressesOf = ofDeviceAndPlan((p: Project, d: Device): number[] => {
  const mgmt = d.kind === 'switch' ? writtenMgmtCidr(p, d) : null;
  return [...l3WrittenSubnets(p, d).map((s) => s.ip), ...(mgmt ? [mgmt.ip] : [])];
});

/** Adresse, administration comprise → premier équipement qui la porte. */
const targets = ofProject((p: Project) => {
  const out = new Map<number, Device>();
  for (const d of p.devices) for (const ip of addressesOf(p, d)) if (!out.has(ip)) out.set(ip, d);
  return out;
});

/** Pools réellement écrits. */
export const writtenPools = ofProject((p: Project): Entry[] => p.devices.flatMap((r) => writtenPoolsOf(p, r)));

const writtenPoolsOf = ofDeviceAndPlan((p: Project, r: Device): Entry[] => poolsOf(p, r).filter(({ pool }) => poolLines(p, pool).length > 0));


/**
 * Pool écrit qu'aucun poste n'atteint : l'équipement n'a aucune interface écrite dans le réseau du VLAN,
 * et la passerelle du VLAN (portée par un équipement) n'a pas de relais (ip helper-address) vers l'une de ses adresses.
 * Conseil selon la passerelle : sous-interface ROAS ou SVI de routage, un relais peut y être ajouté ; interface
 * physique, port routé ou SVI d'administration n'ont pas de champ de relais : le pool doit aller sur la passerelle.
 */
function poolUnreachable(p: Project): Alert[] {
  const all = relays(p);
  return writtenPools(p).flatMap(({ r, at, pool, vlan }) => {
    const net = vlan ? parseCidr(vlan.network) : null;
    const gw = vlan?.gateway ? parseIp(vlan.gateway) : null;
    const d = gw === null ? undefined : addressOwners(p).get(gw)?.[0];
    const carrier = d && { d, s: l3WrittenSubnets(p, d).find((x) => x.ip === gw)! };
    // Passerelle portée par aucun équipement : gateway-unserved le dit déjà.
    if (!vlan || !net || !carrier) return [];
    const local = l3WrittenSubnets(p, r).some((s) => inNetwork(s.ip, net.ip, net.prefix));
    const own = addressesOf(p, r);
    const relayed = all.some((x) => x.vlans.includes(pool.vlanId) && own.includes(x.helper));
    if (local || relayed) return [];
    const relayable = carrier.s.source.kind === 'roas' || carrier.s.source.kind === 'svi';
    const advice = relayable
      ? `Ajoute un relais DHCP (ip helper-address) vers ${label(r)} sur la passerelle du VLAN (${label(carrier.d)}), ou place le pool sur ${label(carrier.d)}.`
      : `La passerelle (${carrier.s.what} de ${label(carrier.d)}) ne peut pas recevoir de relais ici : place plutôt ce pool sur ${label(carrier.d)}.`;
    return [warning('dhcp-pool-unreachable',
      `${label(r)} : le pool DHCP du VLAN ${vlanNo(vlan.id)} ne sera atteint par aucun poste : ${label(r)} n'a pas d'interface dans le réseau ${vlan.network.trim()}, et la passerelle du VLAN n'a pas de relais DHCP vers l'une de ses adresses. ${advice}`,
      r.id, `${at}.vlanId`)];
  });
}

/** Relais vers un équipement du projet qui n'a de pool écrit pour aucun des VLAN relayés (un serveur hors projet n'est pas contrôlé). */
function helperNoPool(p: Project): Alert[] {
  const written = writtenPools(p);
  return relays(p).flatMap(({ d, helper, vlans, field }) => {
    const target = targets(p).get(helper);
    if (!target || written.some((e) => e.r === target && vlans.includes(e.pool.vlanId))) return [];
    const list = `${vlans.length > 1 ? 'les VLAN' : 'le VLAN'} ${vlans.join(', ')}`;
    return [warning('helper-no-pool',
      `${label(d)} : le relais DHCP ${formatIp(helper)} (${list}) vise ${label(target)}, qui n'a aucun pool DHCP pour ${vlans.length > 1 ? 'ces VLAN' : 'ce VLAN'} : les postes ne recevront pas d'adresse. Crée le pool sur ${label(target)}, ou corrige l'adresse de relais.`,
      d.id, field)];
  });
}

export const dhcpRules: Rule[] = [
  { name: 'vlan-not-in-plan (DHCP)', run: vlanNotInPlan, each: true },
  { name: 'dhcp-pool-no-gateway', run: poolNoGateway, each: true },
  { name: 'dhcp-exclusion-outside', run: exclusionOutside, each: true },
  { name: 'dhcp-fixed-not-excluded', run: fixedNotExcluded },
  { name: 'dhcp-pool-duplicate', run: poolDuplicate, each: true },
  { name: 'helper-invalid', run: helperInvalid, each: true },
  { name: 'dhcp-all-excluded', run: allExcluded, each: true },
  { name: 'dhcp-pool-unreachable', run: poolUnreachable },
  { name: 'helper-no-pool', run: helperNoPool },
];
