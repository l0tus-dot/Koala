import { parseCidr } from '../../addressing/ip';
import { vlanGateway } from '../../generators/cisco-ios/router-ifaces';
import type { Device, Project } from '../../model/types';
import { serves } from '../../validation/rules/links';
import { deviceName, plural } from '../devices';
import { touches, type Wire } from './wires';

/** Questions auxquelles seul le schéma répond : par où passe-t-on, que perd-on, quoi examiner. Rien n'est modifié ni simulé. */

/** Chemin le plus court en nombre de câbles. vlans : VLAN qui passent de bout en bout ; null si un câble routé, un port routé ou un routeur du trajet les arrête. */
export type Route = { devices: string[]; wires: string[]; vlans: number[] | null };

export function route(wires: Wire[], from: string, to: string, routers: Set<string> = new Set()): Route | null {
  const back = new Map<string, { id: string; wire: Wire } | null>([[from, null]]);
  const queue = [from];
  for (const id of queue) {
    if (id === to) break;
    for (const w of wires) {
      if (!touches(w, id)) continue;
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

type Gone = { device: string } | { wire: string };
const without = (wires: Wire[], gone: Gone): Wire[] => wires.filter((w) => ('wire' in gone ? w.id !== gone.wire : !touches(w, gone.device)));
export const routersOf = (p: Project): Set<string> => new Set(p.devices.filter((d) => d.kind === 'router').map((d) => d.id));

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

/** Ce qui serait coupé ou perdu sans cet équipement ou ce câble, d'après les câbles et les réglages du projet. */
export function impact(p: Project, wires: Wire[], gone: Gone): Impact {
  const id = 'device' in gone ? gone.device : null;
  const rest = without(wires, gone);
  if (!('device' in gone) && !wires.some((w) => w.id === gone.wire)) return { isolated: [], lost: [] };
  const routers = routersOf(p);
  const isolated = isolatedBy(wires, gone, routers);

  const lost: string[] = [];
  const byVlan = (test: (d: Device, v: number) => boolean, text: string) => {
    const hit = new Map<number, string[]>();
    for (const sw of p.devices) {
      if (sw.kind !== 'switch' || sw.id === id) continue;
      for (const v of new Set(sw.access.map((a) => a.vlanId))) {
        const has = (list: Wire[]) => {
          // Un VLAN s'arrête au routeur : il l'atteint, mais ne le traverse pas.
          const near = reach(list, sw.id, (w) => w.vlans.includes(v), routers);
          return p.devices.some((d) => near.has(d.id) && test(d, v));
        };
        if (has(wires) && !has(rest)) hit.set(v, [...(hit.get(v) ?? []), deviceName(sw)]);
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
  const name = (id: string) => deviceName(p.devices.find((d) => d.id === id)!);
  const groups = islands(p.devices.map((d) => d.id), wires);
  const alone = groups.filter((g) => g.length === 1).map(([id]): Remark => ({ text: `${name(id)} n’est relié à rien.`, device: id }));
  const large = groups.filter((g) => g.length > 1);
  const split: Remark[] = large.length > 1
    ? [{ text: `Le réseau est en ${large.length} parties qui ne communiquent pas.`, device: large[1][0] }] : [];
  // Seul un équipement relié à au moins deux autres peut couper le réseau ; les pertes de passerelle ne servent pas ici.
  const degree = new Map<string, number>();
  for (const w of wires) for (const x of [w.a.id, w.b.id]) degree.set(x, (degree.get(x) ?? 0) + 1);
  const routers = routersOf(p);
  const cuts = p.devices.filter((d) => (degree.get(d.id) ?? 0) > 1).map((d) => ({ d, n: isolatedBy(wires, { device: d.id }, routers).length })).filter(({ n }) => n > 0)
    .sort((a, b) => b.n - a.n)
    .map(({ d, n }): Remark => ({ text: `${deviceName(d)} : point de passage unique, ${plural(n, 'équipement')} ${n > 1 ? 'en dépendent' : 'en dépend'}.`, device: d.id }));
  return [...alone, ...split, ...cuts];
}
