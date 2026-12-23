import { getModel } from '../../catalog/models';
import type { Project } from '../../model/types';
import { normalizePortSpec } from '../../catalog/ports';
import { deviceName, hostName } from '../devices';
import { facePorts, portMode, type Stash } from '../ports';
import { isMissing, type Side } from './face';
import { connectPorts, definePort, linkOptions, movePort, portsToDefine, settle, type LinkKind, type LinkOption } from './link-edit';
import { touches, wiresOf, type Wire } from './wires';

/**
 * Câble en cours de création ou de modification, commun aux deux vues : rien n'en est écrit dans le projet avant commit().
 * port vide : pas encore choisi, et jamais choisi à la place de l'utilisateur. wire : câble modifié ; null : câble neuf.
 */
export type Draft = { a: { id: string; port: string }; b: { id: string; port: string }; wire: string | null; want: LinkKind | null };
/** free, ready : on peut le choisir (vierge, ou déjà réglé pour ce câble) ; used : déjà relié ; other : réglé pour autre chose. */
export type PortChoice = { port: string; state: 'free' | 'ready' | 'used' | 'other'; said: string };

const far = (side: Side): Side => (side === 'a' ? 'b' : 'a');
const accepts = (o: LinkOption, side: Side, port: string): boolean => !port || o.ports[side === 'a' ? 0 : 1].includes(port);

/** Usages possibles entre les deux équipements, le câble modifié gardant ses ports ; aucun si l'un d'eux n'existe plus. */
function usesOf(p: Project, wires: Wire[], d: Draft): LinkOption[] {
  const [a, b] = [d.a, d.b].map((e) => p.devices.find((x) => x.id === e.id));
  const wire = wires.find((w) => w.id === d.wire);
  return a && b && (d.wire === null || wire) ? linkOptions(p, a, b, wire).filter((o) => !o.refused) : [];
}

/** Usages qui vont avec les ports déjà choisis. */
export const draftUses = (p: Project, wires: Wire[], d: Draft): LinkOption[] =>
  usesOf(p, wires, d).filter((o) => accepts(o, 'a', d.a.port) && accepts(o, 'b', d.b.port));

/** Usage du câble : celui que l'on a demandé, sinon le sien, sinon le plus courant. */
export function draftKind(p: Project, wires: Wire[], d: Draft): LinkKind | undefined {
  const uses = draftUses(p, wires, d);
  const own = wires.find((w) => w.id === d.wire)?.kind;
  return (uses.find((o) => o.kind === d.want) ?? uses.find((o) => o.kind === own) ?? uses[0])?.kind;
}

/** Tous les ports d'un bout, avec ce qu'ils sont ; seuls « free » et « ready » se choisissent. */
export function portChoices(p: Project, wires: Wire[], d: Draft, side: Side): PortChoice[] {
  const device = p.devices.find((x) => x.id === d[side].id);
  if (!device) return [];
  const fits = usesOf(p, wires, d).filter((o) => accepts(o, far(side), d[far(side)].port));
  const uses = fits.some((o) => o.kind === d.want) ? fits.filter((o) => o.kind === d.want) : fits;
  const wire = wires.find((w) => w.id === d.wire);
  // Bout sans port connu : seulement les ports qui vont avec ce que l'autre bout est déjà.
  const known = wire && isMissing(device, wire[side].port) ? portsToDefine(p, wire, side).list : null;
  const open = new Set(uses.flatMap((o) => o.ports[side === 'a' ? 0 : 1]).filter((x) => !known || known.includes(x)));
  const said = new Map(facePorts(p, device).map((x) => [x.name, x.said]));
  return (getModel(device.model)?.interfaces ?? []).map((port): PortChoice => {
    if (open.has(port)) return portMode(device, port) === 'free' ? { port, state: 'free', said: '' } : { port, state: 'ready', said: said.get(port) ?? '' };
    const machine = p.hosts?.find((h) => h.link?.deviceId === device.id && normalizePortSpec(h.link.iface) === port);
    if (machine) return { port, state: 'used', said: `pris par ${hostName(machine)}` };
    const plug = wires.find((w) => w.id !== d.wire && touches(w, device.id) && (w.a.id === device.id ? w.a : w.b).port === port);
    if (!plug) return { port, state: 'other', said: said.get(port) ?? '' };
    const o = plug.a.id === device.id ? plug.b : plug.a;
    return { port, state: 'used', said: `relié à ${deviceName(p.devices.find((x) => x.id === o.id)!)}${o.port ? ` ${o.port}` : ''}` };
  });
}

/** Pourquoi ce port ne peut pas être choisi pour ce bout ; null s'il le peut. */
export function choiceRefusal(p: Project, wires: Wire[], d: Draft, side: Side, port: string): string | null {
  const c = portChoices(p, wires, d, side).find((x) => x.port === port);
  if (c?.state === 'free' || c?.state === 'ready') return null;
  const name = deviceName(p.devices.find((x) => x.id === d[side].id)!);
  return c?.state === 'used' ? `${port} de ${name} est déjà occupé : ${c.said}.` : `${port} de ${name} ne va pas avec ce câble${c?.said ? ` (${c.said})` : ''}.`;
}

/**
 * Écrit le brouillon dans p ; renvoie l'identifiant du câble, ou null si c'est impossible. À essayer d'abord sur une copie :
 * un refus peut laisser p à moitié changé.
 */
export function commit(p: Project, d: Draft, stash: Stash): string | null {
  const before = wiresOf(p);
  const kind = draftKind(p, before, d);
  if (!d.a.port || !d.b.port || !kind) return null;
  const device = (id: string) => p.devices.find((x) => x.id === id)!;
  const find = (id: string | null) => wiresOf(p).find((w) => w.id === id);
  let id = d.wire;
  if (id === null) id = connectPorts(p, device(d.a.id), d.a.port, device(d.b.id), d.b.port, stash, kind);
  else {
    for (const side of ['a', 'b'] as const) {
      const w = find(id);
      if (!w) return null;
      if (w[side].port !== d[side].port) id = (isMissing(device(w[side].id), w[side].port) ? definePort : movePort)(p, w, side, d[side].port, stash);
    }
    const w = find(id);
    if (w && (w.kind !== kind || w.oneSided)) id = settle(p, w, kind, stash);
  }
  // Le câble demandé, et tous les autres encore là : jamais une liaison remplacée sans le dire.
  const now = new Map(wiresOf(p).map((w) => [w.id, w]));
  const done = id === null ? undefined : now.get(id);
  return done?.kind === kind && !done.oneSided && before.every((w) => w.id === d.wire || now.has(w.id)) ? done.id : null;
}
