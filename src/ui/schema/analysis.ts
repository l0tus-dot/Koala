import { parseCidr } from '../../addressing/ip';
import { vlanGateway } from '../../generators/cisco-ios/router-ifaces';
import { settle } from '../../model/memo';
import type { Device, Project } from '../../model/types';
import { trace } from '../../simulation/trace';
import type { Flow, Trace } from '../../simulation/types';
import { serves } from '../../validation/rules/links';
import { deviceName, plural } from '../devices';
import { byEnd, touches, type Wire } from './wires';

/** Questions auxquelles seul le schéma répond : par où passe-t-on, que perd-on, quoi examiner. Rien n'est modifié ni simulé. */

/** Chemin le plus court en nombre de câbles. vlans : VLAN qui passent de bout en bout ; null si un câble routé, un port routé ou un routeur du trajet les arrête. */
export type Route = { devices: string[]; wires: string[]; vlans: number[] | null };

export function route(wires: Wire[], from: string, to: string, routers: Set<string> = new Set()): Route | null {
  const back = new Map<string, { id: string; wire: Wire } | null>([[from, null]]);
  const queue = [from];
  const near = byEnd(wires);
  for (const id of queue) {
    if (id === to) break;
    for (const w of near.get(id) ?? []) {
      const next = w.a.id === id ? w.b.id : w.a.id;
      if (back.has(next)) continue;
      back.set(next, { id, wire: w });
      queue.push(next);
    }
  }
  if (!back.has(to)) return null;
  const path: Route = { devices: [to], wires: [], vlans: null };
  const steps: Wire[] = [];
  for (let at = back.get(to); at; at = back.get(at.id)) {
    path.devices.unshift(at.id);
    path.wires.unshift(at.wire.id);
    steps.push(at.wire);
  }
  // Un câble d'accès finit sur un port routé : le VLAN s'y arrête, sauf si ce port est un bout du chemin.
  const ends = new Set([from, to]);
  const bridged = steps.every((w) => w.kind === 'trunk' || (w.kind === 'access' && [w.a, w.b].every((e) => e.mode !== 'routed' || ends.has(e.id))));
  // Un routeur au milieu ne fait passer aucun VLAN, même entre deux trunks.
  if (steps.length && bridged && !path.devices.slice(1, -1).some((id) => routers.has(id))) {
    path.vlans = steps.reduce((common, w) => common.filter((v) => w.vlans.includes(v)), steps[0].vlans);
  }
  return path;
}

/** Équipements atteints depuis from par les câbles gardés ; ceux de stop sont atteints, mais on ne passe pas au travers. */
function reach(wires: Wire[], from: string, keep: (w: Wire) => boolean = () => true, stop: Set<string> = new Set()): Set<string> {
  const seen = new Set([from]);
  const near = new Map<string, string[]>();
  const add = (x: string, y: string) => { const list = near.get(x); if (list) list.push(y); else near.set(x, [y]); };
  for (const w of wires) {
    if (!keep(w)) continue;
    add(w.a.id, w.b.id);
    add(w.b.id, w.a.id);
  }
  for (const id of seen) if (id === from || !stop.has(id)) for (const x of near.get(id) ?? []) seen.add(x);
  return seen;
}

/** Groupes d'équipements reliés entre eux, le plus grand d'abord. */
export function islands(ids: string[], wires: Wire[]): string[][] {
  const seen = new Set<string>();
  const out: string[][] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    const group = [...reach(wires, id)];
    for (const x of group) seen.add(x);
    out.push(group);
  }
  return out.sort((a, b) => b.length - a.length);
}

/** Passerelle du VLAN : ROAS ou SVI, ou interface de routeur qui porte l'adresse de passerelle du plan. */
function isGateway(p: Project, d: Device, v: number): boolean {
  if (serves(p, d, v)) return true;
  const gw = vlanGateway(p.vlans.find((x) => x.id === v));
  return !!gw && d.kind === 'router' && d.interfaces.some((x) => parseCidr(x.ip)?.ip === gw.ip);
}
const givesDhcp = (d: Device, v: number): boolean => !!(d.kind === 'router' ? d : d.l3)?.dhcp.some((pool) => pool.vlanId === v);

export type Impact = { isolated: string[]; lost: string[] };

/** Élément en panne. */
export type Gone = { device: string } | { wire: string };
/** Câbles qui restent. */
export const without = (wires: Wire[], gone: Gone): Wire[] => wires.filter((w) => ('wire' in gone ? w.id !== gone.wire : !touches(w, gone.device)));
/** Projet où cet équipement est éteint, pour le moteur de trajet : ses machines n'ont plus de prise, et rien n'y entre depuis Internet. */
export const switchedOff = (p: Project, id: string): Project => settle({
  ...p,
  devices: p.devices.map((d) => (d.id === id && d.kind === 'router' ? { ...d, interfaces: d.interfaces.map(({ nat: _, ...x }) => x) } : d)),
  hosts: p.hosts?.map(({ link, ...h }) => (link && link.deviceId !== id ? { ...h, link } : h)),
});
export const routersOf = (p: Project): Set<string> => new Set(p.devices.filter((d) => d.kind === 'router').map((d) => d.id));

/**
 * Trajet dans ce qui reste du réseau ; off : équipement éteint, before : le même trajet sans la panne. Venu d'Internet, le
 * paquet entre par le routeur qui porte l'adresse publique : éteint, plus personne ne la porte.
 */
export function traceGone(p: Project, cables: Wire[], flow: Flow, off: string | null, before: () => Trace | null): Trace {
  if (off !== null && flow.from.kind === 'internet' && before()?.out.find((s) => s.at)?.at === off) {
    return { verdict: 'blocked', out: [], back: [], notes: [], stop: { kind: 'fault', way: 'out', at: off, code: 'device-off', text: 'Équipement éteint.' } };
  }
  return trace(p, cables, flow);
}

/** Équipements coupés du réseau sans cet équipement ou ce câble. */
function isolatedBy(wires: Wire[], gone: Gone, routers: Set<string>): string[] {
  const id = 'device' in gone ? gone.device : null;
  const start = id ?? wires.find((w) => 'wire' in gone && w.id === gone.wire)?.a.id;
  if (!start) return [];
  const before = reach(wires, start);
  // Le plus grand morceau reste « le réseau » ; à égalité, celui qui garde un routeur.
  const router = (group: string[]) => Number(group.some((x) => routers.has(x)));
  const parts = islands([...before].filter((x) => x !== id), without(wires, gone)).sort((a, b) => b.length - a.length || router(b) - router(a));
  return parts.slice(1).flat();
}

/**
 * Pour chaque équipement, combien d'autres seraient coupés sans lui : tous ses voisins de réseau, sauf le plus grand morceau qui reste.
 * Un seul parcours en profondeur pour tous (points d'articulation), au lieu de retirer chacun à son tour.
 */
function isolatedCounts(ids: string[], wires: Wire[]): Map<string, number> {
  const near = new Map<string, Set<string>>(ids.map((id) => [id, new Set()]));
  for (const { a, b } of wires) if (a.id !== b.id) { near.get(a.id)?.add(b.id); near.get(b.id)?.add(a.id); }
  const out = new Map<string, number>();
  const rank = new Map<string, number>();
  for (const root of ids) {
    if (rank.has(root)) continue;
    type Step = { id: string; next: Iterator<string>; low: number; size: number; parts: number[] };
    const enter = (id: string): Step => { rank.set(id, rank.size); return { id, next: near.get(id)!.values(), low: rank.get(id)!, size: 1, parts: [] }; };
    const done: Step[] = [];
    const path = [enter(root)];
    while (path.length) {
      const at = path.at(-1)!;
      const { value: to, done: end } = at.next.next();
      if (!end) {
        if (!rank.has(to)) path.push(enter(to));
        else at.low = Math.min(at.low, rank.get(to)!);
        continue;
      }
      path.pop();
      done.push(at);
      const up = path.at(-1);
      if (!up) continue;
      up.size += at.size;
      up.low = Math.min(up.low, at.low);
      // Rien sous lui ne remonte plus haut que son parent : sans ce parent, ce morceau est seul.
      if (at.low >= rank.get(up.id)!) up.parts.push(at.size);
    }
    const all = done.at(-1)!.size;
    for (const { id, parts } of done) {
      const above = all - 1 - parts.reduce((sum, n) => sum + n, 0);
      out.set(id, all - 1 - Math.max(above, ...parts));
    }
  }
  return out;
}

/** Ce qui serait coupé ou perdu sans cet équipement ou ce câble, d'après les câbles et les réglages du projet. */
export function impact(p: Project, wires: Wire[], gone: Gone): Impact {
  const id = 'device' in gone ? gone.device : null;
  const rest = without(wires, gone);
  if (!('device' in gone) && !wires.some((w) => w.id === gone.wire)) return { isolated: [], lost: [] };
  const routers = routersOf(p);
  const isolated = isolatedBy(wires, gone, routers);

  const lost: string[] = [];
  const byId = new Map(p.devices.map((d) => [d.id, d]));
  const known = new Map<unknown, Map<string, boolean>>();
  /** Un équipement qui répond à test est atteint par ce VLAN. Un VLAN s'arrête au routeur : il l'atteint, mais ne le traverse pas ; tous les switchs traversés ont donc la même réponse. */
  const served = (list: Wire[], from: string, v: number, test: (d: Device, v: number) => boolean): boolean => {
    let of = known.get(test);
    if (!of) known.set(test, of = new Map());
    const key = (id: string) => `${list === wires} ${v} ${id}`;
    const before = of.get(key(from));
    if (before !== undefined) return before;
    const near = reach(list, from, (w) => w.vlans.includes(v), routers);
    const yes = [...near].some((id) => { const d = byId.get(id); return !!d && test(d, v); });
    for (const id of near) if (!routers.has(id)) of.set(key(id), yes);
    return yes;
  };
  const byVlan = (test: (d: Device, v: number) => boolean, text: string) => {
    const hit = new Map<number, string[]>();
    for (const sw of p.devices) {
      if (sw.kind !== 'switch' || sw.id === id) continue;
      for (const v of new Set(sw.access.map((a) => a.vlanId))) {
        if (served(wires, sw.id, v, test) && !served(rest, sw.id, v, test)) hit.set(v, [...(hit.get(v) ?? []), deviceName(sw)]);
      }
    }
    for (const [v, names] of [...hit].sort(([m], [n]) => m - n)) lost.push(`VLAN ${v} : les postes de ${names.join(', ')} ${text}`);
  };
  byVlan((d, v) => isGateway(p, d, v), 'perdent leur passerelle.');
  byVlan(givesDhcp, 'ne reçoivent plus d’adresse (DHCP).');
  const d = p.devices.find((x) => x.id === id);
  if (d?.kind === 'router' && d.nat) lost.push('La traduction d’adresses (NAT) vers l’extérieur disparaît avec lui.');
  return { isolated, lost };
}

export type Remark = { text: string; device?: string };

/** Points à examiner : rien d'invalide (les alertes le disent déjà), mais ce que la forme du réseau montre. */
export function remarks(p: Project, wires: Wire[]): Remark[] {
  if (p.devices.length < 2) return [];
  const names = new Map(p.devices.map((d) => [d.id, deviceName(d)]));
  const name = (id: string) => names.get(id)!;
  const groups = islands(p.devices.map((d) => d.id), wires);
  const alone = groups.filter((g) => g.length === 1).map(([id]): Remark => ({ text: `${name(id)} n’est relié à rien.`, device: id }));
  const large = groups.filter((g) => g.length > 1);
  const split: Remark[] = large.length > 1
    ? [{ text: `Le réseau est en ${large.length} parties qui ne communiquent pas.`, device: large[1][0] }] : [];
  // Seul un équipement relié à au moins deux autres peut couper le réseau ; les pertes de passerelle ne servent pas ici.
  const degree = new Map<string, number>();
  for (const w of wires) for (const x of [w.a.id, w.b.id]) degree.set(x, (degree.get(x) ?? 0) + 1);
  const cut = isolatedCounts(p.devices.map((d) => d.id), wires);
  const cuts = p.devices.filter((d) => (degree.get(d.id) ?? 0) > 1).map((d) => ({ d, n: cut.get(d.id) ?? 0 })).filter(({ n }) => n > 0)
    .sort((a, b) => b.n - a.n)
    .map(({ d, n }): Remark => ({ text: `${deviceName(d)} : point de passage unique, ${plural(n, 'équipement')} ${n > 1 ? 'en dépendent' : 'en dépend'}.`, device: d.id }));
  return [...alone, ...split, ...cuts];
}
