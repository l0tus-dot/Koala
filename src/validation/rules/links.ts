import { modelPorts, normalizePortSpec } from '../../catalog/ports';
import { formatIp, networkOf } from '../../addressing/ip';
import { l3WrittenSubnets, routedPorts, switchL3, writtenSvis } from '../../generators/cisco-ios/l3';
import { configuredAccess, configuredTrunks, createdVlans, writtenAllowed } from '../../generators/cisco-ios/switch';
import { roasIds, validIface } from '../../generators/cisco-ios/router-ifaces';
import { deviceOf, ofDevice, ofProject } from '../../model/memo';
import type { Device, LinkRef, Project } from '../../model/types';
import { isUsableVlanId } from '../../model/vlan';
import type { Alert, Fix } from '../types';
import { error, label, planIds, ranks, warning } from '../util';
import type { Rule } from '../util';

type Link = { iface: string; link: LinkRef; field: string };
/** `allowed` : VLAN cochés ; `written` : VLAN autorisés réellement écrits (natif compris pour un trunk). */
type Endpoint = { native: number; allowed: number[]; written: number[]; kind: 'trunk' | 'roas' };
type Pair = { a: Device; b: Device; l: Link; ea: Endpoint; eb: Endpoint };

/** Liens décrits par un équipement, avec leur champ. */
export const linksOf = ofDevice((d: Device): Link[] => {
  const out: Link[] = [];
  if (d.kind === 'switch') {
    d.trunks.forEach((t, i) => { if (t.link) out.push({ iface: t.iface, link: t.link, field: `trunks[${i}].link` }); });
    switchL3(d)?.routedPorts.forEach((rp, i) => { if (rp.link) out.push({ iface: rp.iface, link: rp.link, field: `l3.routedPorts[${i}].link` }); });
  } else {
    d.interfaces.forEach((x, i) => { if (x.link) out.push({ iface: x.iface, link: x.link, field: `interfaces[${i}].link` }); });
    if (d.roas?.link) out.push({ iface: d.roas.iface, link: d.roas.link, field: 'roas.link' });
  }
  return out;
});

/** Ce port sert-il à un autre câble que celui qui le relie à `other` ? */
export function cabledElsewhere(p: Project, end: { id: string; port: string }, other: { id: string; port: string }): boolean {
  // Port non écrit (ancien fichier) : ce n'est une prise pour personne.
  if (!normalizePortSpec(end.port)) return false;
  const is = (e: { id: string; port: string }, id: string, iface: string) => e.id === id && normalizePortSpec(e.port) === normalizePortSpec(iface);
  return p.devices.some((d) => linksOf(d).some(({ iface, link }) =>
    (is(end, d.id, iface) && !is(other, link.deviceId, link.iface)) || (is(end, link.deviceId, link.iface) && !is(other, d.id, iface))));
}

/** Réglages trunk d'une interface : trunk écrit d'un switch, ou ROAS d'un routeur (sans natif = VLAN 1). */
export function endpoint(d: Device, iface: string): Endpoint | null {
  if (d.kind === 'switch') {
    const t = configuredTrunks(d).find((x) => samePort(d, x.trunk.iface, iface))?.trunk;
    return t ? { native: t.nativeVlan, allowed: t.allowedVlans, written: writtenAllowed(t), kind: 'trunk' } : null;
  }
  return d.roas && samePort(d, d.roas.iface, iface)
    ? { native: d.roas.nativeVlan ?? 1, allowed: d.roas.vlanIds, written: d.roas.vlanIds, kind: 'roas' }
    : null;
}

const portUsable = (d: Device, iface: string): boolean => modelPorts(d.model, iface)?.length === 1;

/** Nom canonique d'une interface (« gi0/1 » → « Gi0/1 ») ; la saisie sans ses espaces si elle est illisible. */
const portKey = (d: Device, iface: string): string => modelPorts(d.model, iface)?.[0] ?? iface.trim();

/** Deux saisies désignent la même interface de l'équipement, quelles que soient la casse et les espaces. */
const samePort = (d: Device, x: string, y: string): boolean => portKey(d, x) === portKey(d, y);

/** Liens dont la cible existe et dont l'interface est utilisable. */
export const resolved = ofProject((p: Project): { a: Device; b: Device; l: Link }[] => {
  return p.devices.flatMap((a) => linksOf(a).flatMap((l) => {
    const b = deviceOf(p, l.link.deviceId);
    return b && portUsable(b, l.link.iface) ? [{ a, b, l }] : [];
  }));
});

function linkTargetMissing(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const a of p.devices) {
    for (const { iface, link, field } of linksOf(a)) {
      const b = deviceOf(p, link.deviceId);
      if (!b) {
        out.push(error('link-target-missing', `${label(a)} : le lien de ${iface} pointe vers un équipement qui n'existe plus.`, a.id, field));
      } else if (!portUsable(b, link.iface)) {
        out.push(error('link-target-missing', link.iface.trim()
          ? `${label(a)} : le lien de ${iface} pointe vers l'interface « ${link.iface} », absente de ${label(b)}.`
          : `${label(a)} : le lien de ${iface} vers ${label(b)} n'indique pas le port d'en face.`, a.id, field));
      }
    }
  }
  return out;
}

/** Un port d'accès n'a pas de champ « équipement relié » : c'est l'autre bout qui décrit le lien. */
const accessPort = (p: Project, d: Device, iface: string): boolean =>
  d.kind === 'switch' && configuredAccess(p, d).some((a) => modelPorts(d.model, a.ports)?.includes(portKey(d, iface)));

type Shared = { d: Device; iface: string; own: number; cables: Map<string, string>; at: { id: string; field: string } };
const endKey = (d: Device, iface: string): string => `${d.id}|${portKey(d, iface)}`;

/** Ports où arrivent plusieurs câbles. Deux lignes du même équipement sur ce port : iface-used-twice le dit déjà. */
const sharedPorts = ofProject((p: Project): Map<string, Shared> => {
  const out = new Map<string, Shared>();
  for (const { a, b, l } of resolved(p)) {
    if (a === b || !portUsable(a, l.iface)) continue;
    const ends = [{ d: a, iface: l.iface }, { d: b, iface: l.link.iface }];
    ends.forEach(({ d, iface }, i) => {
      const o = ends[1 - i];
      const s = out.get(endKey(d, iface)) ?? { d, iface: portKey(d, iface), own: 0, cables: new Map(), at: { id: a.id, field: l.field } };
      if (d === a) { s.own++; s.at = { id: a.id, field: l.field }; }
      s.cables.set(endKey(o.d, o.iface), portName(o.d, portKey(o.d, o.iface)));
      out.set(endKey(d, iface), s);
    });
  }
  return new Map([...out].filter(([, s]) => s.cables.size > 1 && s.own < 2));
});

function linkPortTwice(p: Project): Alert[] {
  return [...sharedPorts(p).values()].map(({ d, iface, cables, at }) => error('link-port-twice',
    `${portName(d, iface)} est relié à plusieurs ports à la fois (${[...cables.values()].join(', ')}) : une prise ne reçoit qu'un câble.`, at.id, at.field));
}

function linkNotReciprocal(p: Project): Alert[] {
  const shared = sharedPorts(p);
  return resolved(p)
    // Port relié plusieurs fois : link-port-twice le dit.
    .filter(({ a, b, l }) => !shared.has(endKey(a, l.iface)) && !shared.has(endKey(b, l.link.iface)))
    .filter(({ a, b, l }) => !accessPort(p, b, l.link.iface) || endpoint(a, l.iface) !== null)
    .filter(({ a, b, l }) => !linksOf(b).some((x) => x.link.deviceId === a.id && samePort(a, x.link.iface, l.iface)))
    .map(({ a, b, l }) => warning('link-not-reciprocal',
      `${label(a)} ${l.iface} est relié à ${label(b)} ${l.link.iface}, mais ${label(b)} ne pointe pas vers ${label(a)}.`, a.id, l.field));
}

/** Liens trunk (ou ROAS) dont les deux extrémités sont configurées, une fois par paire. */
const trunkPairs = ofProject((p: Project): Pair[] => {
  const done = new Set<string>();
  const out: Pair[] = [];
  for (const { a, b, l } of resolved(p)) {
    const key = [`${a.id}|${portKey(a, l.iface)}`, `${b.id}|${portKey(b, l.link.iface)}`].sort().join('~');
    if (done.has(key)) continue;
    done.add(key);
    const ea = endpoint(a, l.iface);
    const eb = endpoint(b, l.link.iface);
    if (ea && eb) out.push({ a, b, l, ea, eb });
  }
  return out;
});

const portName = (d: Device, iface: string): string => `${label(d)} ${iface}`;
const names = (a: Device, b: Device, l: Link): string => `${portName(a, l.iface)} et ${portName(b, l.link.iface)}`;

/** Trunk écrit sans aucun VLAN coché : seul le natif passe. */
function trunkNoVlan(p: Project): Alert[] {
  return p.devices.flatMap((d) => d.kind !== 'switch' ? [] : configuredTrunks(d)
    .filter(({ trunk }) => trunk.allowedVlans.length === 0)
    .map(({ trunk }) => warning('trunk-no-vlan',
      `${label(d)} : aucun VLAN n'est coché sur le trunk ${trunk.iface} : ${isUsableVlanId(trunk.nativeVlan) ? `seul son VLAN natif (${trunk.nativeVlan})` : 'aucun VLAN ne'} passera. Coche les VLANs à transporter.`,
      d.id, `trunks[${d.trunks.indexOf(trunk)}].allowedVlans`)));
}

const vlans = (ids: number[]): string => `${ids.length > 1 ? 'les VLAN' : 'le VLAN'} ${ids.join(', ')}`;

/** VLAN étiqueté du ROAS que le trunk relié ne transporte pas (absent du plan : vlan-not-in-plan ; trunk vide : trunk-no-vlan). */
function linkRoasVlanMissing(p: Project): Alert[] {
  const plan = planIds(p);
  return trunkPairs(p).flatMap(({ a, b, l, ea, eb }) => {
    const [sw, iface, trunk, r] = ea.kind === 'trunk' ? [a, l.iface, ea, b] : [b, l.link.iface, eb, a];
    if (sw.kind !== 'switch' || r.kind !== 'router' || trunk.allowed.length === 0 || unreadable(trunk)) return [];
    const { ids, nativeVlan } = roasIds(r);
    const missing = ids.filter((id) => id !== nativeVlan && plan.has(id) && id !== trunk.native && !trunk.allowed.includes(id));
    if (missing.length === 0) return [];
    const lost = missing.filter((id) => id !== 1 && !createdVlans(p, sw).includes(id));
    const create = !lost.length ? '' : lost.length === missing.length ? ` et ${lost.length > 1 ? 'les' : 'le'} créer sur ${label(sw)}`
      : ` et créer ${vlans(lost)} sur ${label(sw)}`;
    const fix: Fix | undefined = missing.every(isUsableVlanId) ? {
      label: `Autoriser ${vlans(missing)} sur ${iface}${create}`,
      apply: (q) => {
        const s = q.devices.find((d) => d.id === sw.id);
        const t = s?.kind === 'switch' && s.trunks.find((x) => samePort(s, x.iface, iface));
        if (!t) return;
        t.allowedVlans.push(...missing.filter((id) => !t.allowedVlans.includes(id)));
        s.vlanIds.push(...lost.filter((id) => !s.vlanIds.includes(id)));
      },
    } : undefined;
    const list = vlans(missing);
    return [warning('link-roas-vlan-missing',
      `${portName(sw, iface)} et ${portName(r, ea.kind === 'trunk' ? l.link.iface : l.iface)} : le routeur dessert ${list} (ROAS), mais le trunk ne ${missing.length > 1 ? 'les ' : "l'"}autorise pas : ${missing.length > 1 ? 'leurs' : 'ses'} postes ne joindront pas leur passerelle.`,
      sw.id, `trunks[${sw.trunks.findIndex((t) => samePort(sw, t.iface, iface))}].allowedVlans`, fix)];
  });
}

/** Ce qu'est une extrémité de lien non trunk : interface simple de routeur saisie ou port routé écrit ; null sinon. */
function routedEnd(d: Device, iface: string): string | null {
  const name = validIface(d, iface);
  if (name === null) return null;
  if (d.kind === 'switch') return routedPorts(d).some((x) => x.name === name) ? 'un port routé' : null;
  if (d.roas && validIface(d, d.roas.iface) === name) return null;
  return d.interfaces.some((x) => validIface(d, x.iface) === name) ? 'une interface simple de routeur' : null;
}

function linkTrunkRouted(p: Project): Alert[] {
  const done = new Set<string>();
  return resolved(p).flatMap(({ a, b, l }) => {
    const ends = [{ d: a, iface: l.iface }, { d: b, iface: l.link.iface }];
    const trunk = ends.find((e) => e.d.kind === 'switch' && endpoint(e.d, e.iface));
    const other = ends.find((e) => e !== trunk);
    const what = trunk && other ? routedEnd(other.d, other.iface) : null;
    if (!trunk || !other || !what || trunk.d.kind !== 'switch') return [];
    const key = [trunk, other].map(({ d, iface }) => `${d.id}|${validIface(d, iface)}`).join('~');
    if (done.has(key)) return [];
    done.add(key);
    const instead = other.d.kind === 'router' ? 'le router-on-a-stick' : 'un trunk des deux côtés';
    return [warning('link-trunk-routed',
      `${portName(trunk.d, trunk.iface)} est un trunk, mais ${portName(other.d, other.iface)} est ${what} : seul le VLAN natif, non étiqueté, y passera. Utilise un port d'accès, ou ${instead}.`,
      trunk.d.id, `trunks[${trunk.d.trunks.findIndex((t) => samePort(trunk.d, t.iface, trunk.iface))}].link`)];
  });
}

function linkNativeMismatch(p: Project): Alert[] {
  return trunkPairs(p)
    // Un natif illisible est déjà signalé (vlan-id-invalid).
    .filter(({ ea, eb }) => ea.native !== eb.native && !Number.isNaN(ea.native) && !Number.isNaN(eb.native))
    .map(({ a, b, l, ea, eb }) => error('link-native-mismatch',
      `${names(a, b, l)} : le VLAN natif diffère (${ea.native} et ${eb.native}).`, a.id, l.field));
}

/** Liste dont un numéro est illisible : déjà signalée (vlan-id-invalid), rien à comparer. */
const unreadable = (e: Endpoint): boolean => e.allowed.some(Number.isNaN);

const sameSet = (a: number[], b: number[]): boolean => {
  const x = [...new Set(a)].sort((m, n) => m - n);
  const y = [...new Set(b)].sort((m, n) => m - n);
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

/**
 * Listes de VLAN autorisés écrites (natif compris) différentes. Natifs différents : link-native-mismatch le dit déjà,
 * chaque natif est donc compté des deux côtés pour ne pas signaler deux fois la même cause.
 */
function linkAllowedMismatch(p: Project): Alert[] {
  const both = (e: Endpoint, other: Endpoint) => [...e.written, ...(isUsableVlanId(other.native) ? [other.native] : [])];
  return trunkPairs(p)
    // Trunk vide : trunk-no-vlan le dit.
    .filter(({ ea, eb }) => ea.kind === 'trunk' && eb.kind === 'trunk' && ea.allowed.length > 0 && eb.allowed.length > 0
      && !unreadable(ea) && !unreadable(eb) && !sameSet(both(ea, eb), both(eb, ea)))
    .map(({ a, b, l }) => warning('link-allowed-mismatch', `${names(a, b, l)} : les VLAN autorisés diffèrent entre les deux trunks.`, a.id, l.field));
}

/** Adresse écrite sur une interface physique ou un port routé, avec son champ ; null sinon, ou si l'interface est saisie deux fois (iface-used-twice). */
function written(p: Project, d: Device, iface: string): { cidr: string; ip: number; prefix: number; field: string } | null {
  const name = validIface(d, iface);
  const on = (entered: string | undefined) => name !== null && entered !== undefined && validIface(d, entered) === name;
  const entries = d.kind === 'router' ? d.interfaces : d.l3?.routedPorts ?? [];
  if (entries.filter((x) => on(x.iface)).length > 1) return null;
  for (const { ip, prefix, source } of l3WrittenSubnets(p, d)) {
    const found = { cidr: `${formatIp(ip)}/${prefix}`, ip, prefix };
    if (source.kind === 'iface' && d.kind === 'router' && on(d.interfaces[source.index]?.iface)) {
      return { ...found, field: `interfaces[${source.index}].ip` };
    }
    if (source.kind === 'routed' && d.kind === 'switch' && on(d.l3?.routedPorts[source.index]?.iface)) {
      return { ...found, field: `l3.routedPorts[${source.index}].ip` };
    }
  }
  return null;
}

/**
 * Les deux bouts d'un lien n'ont pas le même masque (link-mask-mismatch), ou ont le même masque mais pas le même réseau
 * (link-network-mismatch) ; une alerte par lien, sur le premier équipement du projet.
 */
function linkAddressMismatch(p: Project): Alert[] {
  const done = new Set<string>();
  return resolved(p).flatMap(({ a, b, l }) => {
    const ends = [{ d: a, iface: l.iface }, { d: b, iface: l.link.iface }]
      .sort((x, y) => ranks(p).get(x.d)! - ranks(p).get(y.d)!);
    const key = ends.map(({ d, iface }) => `${d.id}|${validIface(d, iface)}`).join('~');
    if (a === b || done.has(key)) return [];
    done.add(key);
    const [x, y] = ends.map(({ d, iface }) => written(p, d, iface));
    if (!x || !y) return [];
    const who = ends.map(({ d, iface }) => `${label(d)} ${iface}`).join(' et ');
    if (x.prefix !== y.prefix) {
      return [warning('link-mask-mismatch',
        `${who} : les masques diffèrent (${x.cidr} et ${y.cidr}). Vérifie l'adresse et le masque des deux côtés.`, ends[0].d.id, x.field)];
    }
    return networkOf(x.ip, x.prefix) === networkOf(y.ip, y.prefix) ? [] : [warning('link-network-mismatch',
      `${who} : les deux bouts ne sont pas dans le même réseau (${x.cidr} et ${y.cidr}) : ils ne pourront pas se joindre. Vérifie les adresses des deux côtés.`,
      ends[0].d.id, x.field)];
  });
}

/** L'équipement est la passerelle du VLAN par une sous-interface (ROAS) ou une SVI de routage. */
export const serves = (p: Project, d: Device, v: number): boolean => d.kind === 'router' ? roasIds(d).ids.includes(v) : writtenSvis(p, d).includes(v);

/** VLAN → équipements qui en sont la passerelle, dans l'ordre du projet. */
const servers = ofProject((p: Project) => {
  const out = new Map<number, Device[]>();
  for (const d of p.devices) for (const v of new Set(d.kind === 'router' ? roasIds(d).ids : writtenSvis(p, d))) {
    const list = out.get(v);
    if (list) list.push(d);
    else out.set(v, [d]);
  }
  return out;
});

/**
 * Postes d'un VLAN coupés de leur passerelle par un trunk intermédiaire qui ne le transporte pas : le switch est bien relié
 * par des trunks à l'équipement qui dessert le VLAN (ROAS, SVI de routage), mais aucun de ces chemins n'autorise le VLAN.
 * Un trunk autorisé d'un seul côté compte comme passant : link-allowed-mismatch et link-roas-vlan-missing le signalent déjà.
 */
function linkVlanIsolated(p: Project): Alert[] {
  const pairs = trunkPairs(p);
  const at = new Map<string, Pair[]>();
  for (const x of pairs) for (const { id } of [x.a, x.b]) at.set(id, [...at.get(id) ?? [], x]);
  /** Équipements qui se joignent par les trunks retenus : le même ensemble pour tous ceux qui en font partie. */
  const groups = (carries: (x: Pair) => boolean) => {
    const of = new Map<string, Set<string>>();
    return (from: string): Set<string> => {
      if (of.has(from)) return of.get(from)!;
      const seen = new Set([from]);
      for (const id of seen) for (const x of at.get(id) ?? []) if (carries(x)) seen.add(x.a.id).add(x.b.id);
      for (const id of seen) of.set(id, seen);
      return seen;
    };
  };
  const linkedTo = groups(() => true);
  // Trunk sans aucun VLAN coché : trunk-no-vlan le signale déjà, il compte comme passant.
  const perVlan = new Map<number, { servers: Device[]; path: (from: string) => Set<string> }>();
  const forVlan = (v: number) => {
    const known = perVlan.get(v) ?? {
      servers: servers(p).get(v) ?? [],
      path: groups((x) => [x.ea, x.eb].some((e) => (e.kind === 'trunk' && e.allowed.length === 0) || e.written.includes(v) || e.native === v)),
    };
    perVlan.set(v, known);
    return known;
  };
  const paired = new Set(pairs.flatMap((x) => [x.a, x.b]));
  return p.devices.flatMap((sw) => {
    if (sw.kind !== 'switch' || !paired.has(sw)) return [];
    const linked = linkedTo(sw.id);
    return [...new Set(sw.access.map((a) => a.vlanId))].flatMap((v) => {
      const { servers: all, path } = forVlan(v);
      const near = all.filter((d) => linked.has(d.id));
      if (near.length === 0 || near.includes(sw)) return [];
      const reached = path(sw.id);
      if (near.some((d) => reached.has(d.id))) return [];
      return [warning('link-vlan-isolated',
        `${label(sw)} : les postes du VLAN ${v} ne joindront pas leur passerelle (${near.map(label).join(', ')}) : un trunk sur le chemin n'autorise pas le VLAN ${v}. Coche-le sur chaque trunk entre les deux.`,
        sw.id, `access[${sw.access.findIndex((a) => a.vlanId === v)}].vlanId`)];
    });
  });
}

export const linkRules: Rule[] = [
  { name: 'link-target-missing', run: linkTargetMissing },
  { name: 'link-port-twice', run: linkPortTwice },
  { name: 'link-not-reciprocal', run: linkNotReciprocal },
  { name: 'link-mask-mismatch', run: linkAddressMismatch },
  { name: 'trunk-no-vlan', run: trunkNoVlan, each: true },
  { name: 'link-roas-vlan-missing', run: linkRoasVlanMissing },
  { name: 'link-trunk-routed', run: linkTrunkRouted },
  { name: 'link-native-mismatch', run: linkNativeMismatch },
  { name: 'link-allowed-mismatch', run: linkAllowedMismatch },
  { name: 'link-vlan-isolated', run: linkVlanIsolated },
];
