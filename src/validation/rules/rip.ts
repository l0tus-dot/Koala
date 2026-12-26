import { formatIp, isHostAddress, networkOf } from '../../addressing/ip';
import { l3Active, l3WrittenSubnets, switchL3, writtenRoute } from '../../generators/cisco-ios/l3';
import { hasDefaultRoute, isNormalNetwork, ripActive, ripConfig, ripIfaces } from '../../generators/cisco-ios/rip';
import type { RipIface } from '../../generators/cisco-ios/rip';
import { validIface } from '../../generators/cisco-ios/router-ifaces';
import type { Subnet } from '../../generators/cisco-ios/router-ifaces';
import { ofProject } from '../../model/memo';
import type { Device, Project } from '../../model/types';
import type { Alert } from '../types';
import { enumerate, error, label, ranks, warning } from '../util';
import type { Rule } from '../util';
import { resolved } from './links';

/** Champ de niveau 3 d'un équipement : préfixé par « l3. » sur un switch. */
const at = (d: Device, field: string): string => (d.kind === 'router' ? field : `l3.${field}`);

const active = (p: Project): Device[] => p.devices.filter(ripActive);

function noNetwork(p: Project): Alert[] {
  return active(p).filter((d) => !ripIfaces(p, d).some((i) => i.announced)).map((d) => error('rip-no-network',
    `${label(d)} : RIP est activé, mais aucun réseau n'est annoncé ; aucune ligne RIP ne sera écrite.`, d.id, at(d, 'rip.excluded')));
}

/** Entrée illisible d'un fichier (réseau exclu, interface passive) : gardée, ignorée par le générateur, signalée. */
function entryInvalid(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const rip = ripConfig(d);
    if (!rip) return [];
    // Hors forme normale (espaces, zéros en tête…), le générateur ne reconnaît pas le réseau : illisible aussi.
    const nets = rip.excluded.flatMap((n, k) => !isNormalNetwork(n) ? [error('rip-entry-invalid',
      `${label(d)} : le réseau non annoncé ${k + 1} est illisible${n.trim() ? ` (« ${n} »)` : ''} ; il est ignoré, un réseau que tu voulais exclure peut être annoncé. Vérifie les réseaux annoncés, puis coche ou décoche l'un d'eux pour retirer l'entrée illisible.`,
      d.id, at(d, 'rip.excluded'))] : []);
    const passives = rip.passive.flatMap((x, k) => {
      if (!x.iface.trim()) return [error('rip-entry-invalid',
        `${label(d)} : l'interface passive ${k + 1} est illisible ; elle est ignorée, une interface que tu voulais passive peut émettre. Vérifie les interfaces passives, puis coche ou décoche l'une d'elles pour retirer l'entrée illisible.`,
        d.id, at(d, 'rip.passive'))];
      return x.passive === null ? [error('rip-entry-invalid',
        `${label(d)} : le choix « passive » de ${x.iface} est illisible ; par sécurité, ${x.iface} est traitée comme passive (elle n'émet pas de mises à jour). Coche ou décoche ${x.iface} pour choisir.`,
        d.id, at(d, 'rip.passive'))] : [];
    });
    return [...nets, ...passives];
  });
}

function routingOff(p: Project): Alert[] {
  return p.devices.filter((d) => ripConfig(d) !== null && !ripActive(d)).map((d) => error('rip-routing-off',
    `${label(d)} : RIP est activé, mais le routage IP (ip routing) est décoché ; aucune ligne RIP ne sera écrite.`, d.id, 'l3.rip'));
}

/** Champ de saisie d'une adresse écrite. */
function subnetField(p: Project, { source }: Subnet): string {
  switch (source.kind) {
    case 'iface': return `interfaces[${source.index}].ip`;
    case 'routed': return `l3.routedPorts[${source.index}].ip`;
    case 'mgmt': return 'mgmt.ip';
    default: return `vlans[${p.vlans.findIndex((v) => v.id === source.vlanId)}].gateway`;
  }
}

type End = { d: Device; i: RipIface };
type Link = [End, End];
/** `direct` : liens décrits ; `shared` : réseaux communs sans lien décrit (équipements reliés par un switch). */
type Neighbors = { a: Device; b: Device; direct: Link[]; shared: Link[] };

const sameNet = (a: Address, b: Address): boolean =>
  a.prefix === b.prefix && networkOf(a.ip, a.prefix) === networkOf(b.ip, b.prefix);

type Address = { ip: number; prefix: number };

/** y peut utiliser les mises à jour de x : l'adresse de x est utilisable dans le réseau de y (le masque de x ne compte pas). */
const accepts = (y: Address, x: Address): boolean =>
  networkOf(x.ip, y.prefix) === networkOf(y.ip, y.prefix) && isHostAddress(x.ip, y.prefix);

const reach = (a: Address, b: Address): boolean => accepts(a, b) && accepts(b, a);

/** Liens décrits dont les deux bouts ont une adresse écrite ; liens outside exclus. */
function directLinks(p: Project): Link[] {
  const end = (d: Device, iface: string): End | null => {
    const name = validIface(d, iface);
    const i = ripIfaces(p, d).find((x) => x.name === name);
    return i && !i.outside ? { d, i } : null;
  };
  return resolved(p).flatMap(({ a, b, l }): Link[] => {
    const ea = end(a, l.iface);
    const eb = end(b, l.link.iface);
    return a.id !== b.id && ea && eb ? [[ea, eb]] : [];
  });
}

/** Bouts d'équipements différents qui se joignent, même avec des masques différents ; un bout déjà relié par un lien décrit n'est pas sur un réseau partagé. */
function sharedNets(p: Project, direct: Link[]): Link[] {
  const cabled = new Map<Device, Set<string>>();
  for (const { d, i } of direct.flat()) cabled.set(d, (cabled.get(d) ?? new Set()).add(i.name));
  const linked = (d: Device, i: RipIface) => !!cabled.get(d)?.has(i.name);
  const ends = p.devices.flatMap((d) => ripIfaces(p, d).filter((i) => !i.outside && !linked(d, i)).map((i): End => ({ d, i })));
  // Deux bouts qui se joignent ont le même réseau, même vu avec le masque le plus large de tous.
  const widest = ends.reduce((n, e) => Math.min(n, e.i.subnet.prefix), 32);
  const net = (e: End) => networkOf(e.i.subnet.ip, widest);
  const near = new Map<number, End[]>();
  for (const e of ends) near.set(net(e), [...near.get(net(e)) ?? [], e]);
  const seen = new Map<number, number>();
  return ends.flatMap((x) => {
    const k = seen.get(net(x)) ?? 0;
    seen.set(net(x), k + 1);
    return near.get(net(x))!.slice(k + 1)
    // Même adresse des deux côtés : doublon, signalé ailleurs.
    .filter((y) => y.d !== x.d && reach(x.i.subnet, y.i.subnet) && x.i.subnet.ip !== y.i.subnet.ip)
    .map((y): Link => [x, y]);
  });
}

/** Une SVI d'administration ne suffit pas à faire d'un 3560 un voisin : il peut n'être là qu'un switch d'accès. */
const viaMgmt = (l: Link): boolean => l.some((e) => e.i.subnet.source.kind === 'mgmt');

/** Paires d'équipements reliés par un lien décrit, ou à défaut par un réseau commun. */
const neighbors = ofProject((p: Project): Neighbors[] => {
  const out = new Map<string, Neighbors>();
  const add = (kind: 'direct' | 'shared', link: Link): void => {
    const [a, b] = link.map((e) => e.d);
    const key = [a.id, b.id].sort().join('|');
    const pair: Neighbors = out.get(key) ?? { a, b, direct: [], shared: [] };
    pair[kind].push(link);
    out.set(key, pair);
  };
  const direct = directLinks(p);
  direct.forEach((l) => add('direct', l));
  sharedNets(p, direct).forEach((l) => add('shared', l));
  return [...out.values()].filter((n) => n.direct.length > 0 || n.shared.some((l) => !viaMgmt(l)));
});

/** « R1 », « R1 et R2 », « R1, R2 et R3 ». */
const listed = (devices: Device[]): string => enumerate(devices.map(label));

function neighborOff(p: Project): Alert[] {
  const peers = new Map<Device, Device[]>();
  for (const { a, b } of neighbors(p)) {
    if (ripActive(a) === ripActive(b)) continue;
    const [on, off] = ripActive(a) ? [a, b] : [b, a];
    // Sans routage IP, un switch ne peut pas utiliser RIP (rip-routing-off si RIP y est configuré).
    if (off.kind === 'switch' && !l3Active(off)) continue;
    peers.set(off, [...(peers.get(off) ?? []), on]);
  }
  return [...peers].map(([off, on]) => warning('rip-neighbor-off',
    `${label(off)} est relié à ${listed(on)}, qui ${on.length > 1 ? 'utilisent' : 'utilise'} RIP, mais RIP n'est pas en service sur ${label(off)} : ils n'échangeront aucune route en RIP.`,
    off.id, at(off, 'rip')));
}

/**
 * RIP passe de x vers y : une interface passive n'émet plus mais reçoit encore ; les deux réseaux doivent être annoncés
 * et l'adresse de x utilisable dans le réseau de y (l'IOS ignore les mises à jour venues d'un autre).
 */
export const sends = ([x, y]: Link): boolean =>
  x.i.announced && !x.i.passive && y.i.announced && accepts(y.i.subnet, x.i.subnet);

/** Cause d'un échange manquant ; `none` : aucune route dans les deux sens, `mute` : seul l'envoi par x manque, `ignore` : x n'utilise pas les routes de y. */
type Cause = { x: Device; y: Device; field: string; why: string; advice: string; effect: 'none' | 'mute' | 'ignore' };

const announces = (p: Project, d: Device): boolean => ripIfaces(p, d).some((i) => i.announced);

/** Bouts muets de x dans ces liens ; aucune cause si x n'en a pas ou n'annonce aucun réseau (rip-no-network). */
function silent(p: Project, x: Device, links: Link[], advise: boolean): Pick<Cause, 'x' | 'field' | 'why' | 'advice'>[] {
  const ends = links.flat().filter((e) => e.d === x && (e.i.passive || !e.i.announced));
  if (ends.length === 0 || !announces(p, x)) return [];
  const why = [...new Set(ends.map(({ i }) => {
    const reasons = [...(i.announced ? [] : [`a un réseau non annoncé (${i.network})`]), ...(i.passive ? ['est passive'] : [])];
    return `${i.iface} ${reasons.join(' et ')}`;
  }))].join(', ');
  const field = ends.some((e) => !e.i.announced) ? 'rip.excluded' : 'rip.passive';
  // Une interface non annoncée n'a pas de case « passive ».
  const passive = [...new Set(ends.filter((e) => e.i.announced).map((e) => e.i.iface))];
  const advice = advise && passive.length ? ` Décoche « passive » sur ${passive.join(' ou ')}.` : '';
  return [{ x, field: at(x, field), why, advice }];
}

/** Liens dont un bout au moins n'accepte pas l'adresse de l'autre, une cause par lien. */
function apart(p: Project, links: Link[]): Cause[] {
  const done = new Set<string>();
  const rank = ({ d }: End) => ranks(p).get(d)!;
  return links.flatMap((l): Cause[] => {
    // Même équipement signalé, quel que soit le côté qui décrit le lien.
    const [e, f] = rank(l[0]) < rank(l[1]) ? l : [l[1], l[0]];
    const key = [e, f].map(({ d, i }) => `${d.id} ${i.name}`).sort().join('|');
    if (done.has(key) || reach(e.i.subnet, f.i.subnet) || !announces(p, e.d) || !announces(p, f.d)) return [];
    done.add(key);
    const [xe, ye] = accepts(e.i.subnet, f.i.subnet) ? [f, e] : [e, f];
    const cidr = ({ i }: End) => `${formatIp(i.subnet.ip)}/${i.subnet.prefix}`;
    const cause = { x: xe.d, y: ye.d, field: subnetField(p, xe.i.subnet), advice: '' };
    if (accepts(ye.i.subnet, xe.i.subnet)) {
      const { ip, prefix } = xe.i.subnet;
      return [{
        ...cause, effect: 'ignore', advice: " Vérifie l'adresse et le masque des deux côtés.",
        why: `${cidr(ye)} (${ye.i.iface} de ${label(ye.d)}) n'est pas une adresse utilisable dans le réseau ${formatIp(networkOf(ip, prefix))}/${prefix} de ${xe.i.iface}`,
      }];
    }
    return [{
      ...cause, effect: 'none',
      why: `${e.i.iface} (${cidr(e)}) et ${f.i.iface} de ${label(f.d)} (${cidr(f)}) ne sont pas dans le même réseau`,
    }];
  });
}

function exchangeCauses(p: Project, { a, b, direct, shared }: Neighbors): Cause[] {
  if (!ripActive(a) || !ripActive(b)) return [];
  const flip = ([e, f]: Link): Link => [f, e];
  const noLink = direct.length === 0;
  // Réseau commun en plus d'un lien décrit, ou d'administration : il ne compte que s'il sert déjà à l'échange.
  const links = [...direct, ...shared.filter((l) => (noLink && !viaMgmt(l)) || sends(l) || sends(flip(l)))];
  /** Liens, vus de x vers l'autre bout, où x envoie ses routes. */
  const sent = (x: Device) => links.map((l) => (l[0].d === x ? l : flip(l))).filter(sends);
  const ab = sent(a);
  const ba = sent(b);
  if (ab.length && ba.length) return [];
  if (!ab.length && !ba.length) {
    const none = (x: Device, y: Device) => silent(p, x, links, noLink).map((c): Cause => ({ ...c, y, effect: 'none' }));
    return [...apart(p, links), ...none(a, b), ...none(b, a)];
  }
  // Un seul sens passe : sur ses liens, les deux réseaux sont annoncés ; le bout qui n'envoie rien y est donc passif, ou ignoré.
  const [x, y, received] = ab.length ? [b, a, ab] : [a, b, ba];
  return [...apart(p, received), ...silent(p, x, received, noLink).map((c): Cause => ({ ...c, y, effect: 'mute' }))];
}

/** Une alerte par équipement et par cause, quel que soit le nombre de voisins touchés. */
function noExchange(p: Project): Alert[] {
  const groups = new Map<string, Cause[]>();
  for (const c of neighbors(p).flatMap((n) => exchangeCauses(p, n))) {
    const key = [c.x.id, c.field, c.why, c.advice].join('|');
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  return [...groups.values()].map((causes) => {
    const { x, field, why, advice } = causes[0];
    const [none, mute, ignored] = (['none', 'mute', 'ignore'] as const).map((e) => causes.filter((c) => c.effect === e).map((c) => c.y));
    const effects = [
      ...(none.length ? [`aucune route ne sera échangée en RIP avec ${listed(none)}`] : []),
      ...(mute.length ? [`${label(x)} n'enverra pas ses routes à ${listed(mute)} en RIP (il reçoit encore les ${mute.length > 1 ? 'leurs' : 'siennes'})`] : []),
      ...(ignored.length ? [`${label(x)} n'utilisera pas les routes envoyées par ${listed(ignored)} en RIP`] : []),
    ];
    return warning('rip-no-exchange', `${label(x)} : ${why} ; ${effects.join(', et ')}.${advice}`, x.id, field);
  });
}

function staticWins(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const d of active(p)) {
    const routes = (d.kind === 'router' ? d : switchL3(d))?.staticRoutes ?? [];
    routes.forEach((route, i) => {
      const c = writtenRoute(route);
      // Route par défaut, route non écrite ou réseau directement connecté : la statique ne remplace aucune route RIP.
      if (!c || c.prefix === 0 || l3WrittenSubnets(p, d).some((s) => sameNet(s, c))) return;
      const other = active(p).find((o) => o !== d && ripIfaces(p, o).some((x) => x.announced && sameNet(x.subnet, c)));
      if (!other) return;
      out.push(warning('rip-static-wins',
        `${label(d)} : la route statique vers ${formatIp(c.ip)}/${c.prefix} vise un réseau que ${label(other)} annonce en RIP ; la statique l'emporte (distance administrative 1 contre 120).`,
        d.id, at(d, `staticRoutes[${i}].network`)));
    });
  }
  return out;
}

function defaultMissing(p: Project): Alert[] {
  return active(p).filter((d) => ripConfig(d)?.defaultOriginate && !hasDefaultRoute(d, p)).map((d) => warning('rip-default-missing',
    `${label(d)} : la route par défaut doit être diffusée en RIP, mais aucune route par défaut n'est écrite ; « default-information originate » ne sera pas écrit.`,
    d.id, at(d, 'rip.defaultOriginate')));
}

function outside(p: Project): Alert[] {
  return active(p).flatMap((d) => {
    const ifaces = ripIfaces(p, d);
    return ifaces.flatMap((i) => {
      if (!i.outside || !i.announced) return [];
      const shared = ifaces.some((x) => x.network === i.network && !x.outside);
      if (!i.passive) {
        return [warning('rip-outside',
          `${label(d)} : ${i.iface} est une interface NAT outside annoncée et active : RIP parlerait au FAI. ${shared ? 'Rends-la passive' : `Décoche le réseau ${i.network}`}.`,
          d.id, at(d, shared ? 'rip.passive' : 'rip.excluded'))];
      }
      // Réseau de classe partagé avec une interface intérieure : il doit être annoncé, la passive suffit.
      if (shared) return [];
      return [warning('rip-outside',
        `${label(d)} : le réseau ${i.network} (${i.iface}, NAT outside) est annoncé : le réseau du FAI serait annoncé aux voisins. Décoche-le.`,
        d.id, at(d, 'rip.excluded'))];
    });
  });
}

export const ripRules: Rule[] = [
  { name: 'rip-no-network', run: noNetwork },
  { name: 'rip-routing-off', run: routingOff, each: true },
  { name: 'rip-entry-invalid', run: entryInvalid, each: true },
  { name: 'rip-neighbor-off', run: neighborOff },
  { name: 'rip-no-exchange', run: noExchange },
  { name: 'rip-static-wins', run: staticWins },
  { name: 'rip-default-missing', run: defaultMissing, each: true },
  { name: 'rip-outside', run: outside },
];
