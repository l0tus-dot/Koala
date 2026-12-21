import { getModel } from '../catalog/models';
import { normalizePortSpec } from '../catalog/ports';
import type { Device, LinkRef, Project } from '../model/types';
import { deviceName } from './devices';
import { portMode, type Stash } from './ports';
import { disconnect, linkOptions, matchTrunk, movePort, portsFor, settle, wiredPorts, type LinkKind } from './schema/link-edit';
import { holderOf, wireId, wiresOf, type Wire } from './schema/wires';

/** Brancher un câble depuis le formulaire : la ligne affichée (trunk, interface, ROAS, port routé) garde son usage, Koala règle le port d'en face. */
export type Plug = { iface: string; link?: LinkRef };

/** Câble décrit par cette ligne ; undefined si elle n'en décrit aucun, ou s'il mène à un équipement disparu. */
export function wireOf(p: Project, d: Device, owner: Plug): Wire | undefined {
  if (!owner.link) return undefined;
  const id = wireId({ id: d.id, port: normalizePortSpec(owner.iface) }, { id: owner.link.deviceId, port: normalizePortSpec(owner.link.iface) });
  // Seulement les deux bouts : la liste des ports d'un formulaire ne recalcule pas tout le réseau à chaque ligne.
  const b = p.devices.find((x) => x.id === owner.link!.deviceId);
  return wiresOf({ ...p, devices: b && b !== d ? [d, b] : [d] }).find((w) => w.id === id);
}

/**
 * Ports de b où ce câble peut aller, le meilleur en premier. kind absent : aucun usage commun que Koala sache régler en face
 * (ligne en double) ; le câble n'est alors décrit que de ce côté.
 */
export function portsTo(p: Project, d: Device, owner: Plug, b: Device): { kind?: LinkKind; list: string[]; refused: string | null } {
  const port = normalizePortSpec(owner.iface);
  const mine: LinkKind[] = holderOf(d, port) !== owner ? [] : portMode(d, port) === 'trunk' ? ['trunk'] : ['access', 'routed'];
  const keep = owner.link?.deviceId === b.id ? normalizePortSpec(owner.link.iface) : undefined;
  // Câble vers un autre équipement : il s'en ira, son usage ne compte pas.
  const wire = owner.link?.deviceId === b.id ? wireOf(p, d, owner) : undefined;
  const kinds = linkOptions(p, d, b, wire).map((o) => o.kind).filter((k) => mine.includes(k));
  // Une adresse IP sur la ligne : liaison routée si l'autre bout sait router, sinon port d'accès.
  const ip = !!(holderOf(d, port) as { ip?: string } | undefined)?.ip?.trim();
  const kind = kinds.find((k) => k === wire?.kind) ?? (ip && kinds.includes('routed') ? 'routed' : kinds[0]);
  if (kind) return { kind, ...portsFor(p, b, d, kind, keep) };
  const model = getModel(b.model);
  if (!model) return { list: [], refused: portsFor(p, b, d, 'trunk').refused };
  const wired = wiredPorts(p, b);
  if (keep) wired.delete(keep);
  const list = model.interfaces.filter((x) => !wired.has(x));
  const used = (x: string) => Number(portMode(b, x) !== 'free');
  list.sort((x, y) => used(x) - used(y));
  return { list, refused: list.length ? null : `${deviceName(b)} n’a plus de port libre.` };
}

/** Câble décrit de ce seul côté que Koala sait écrire aussi en face. */
export function completable(p: Project, d: Device, owner: Plug): boolean {
  const wire = wireOf(p, d, owner);
  const b = p.devices.find((x) => x.id === owner.link?.deviceId);
  if (!wire || !b || !(wire.oneSided || wire.kind === 'partial')) return false;
  const { kind, list } = portsTo(p, d, owner, b);
  return !!kind && list.includes(normalizePortSpec(owner.link!.iface));
}

/** Retire le câble des deux bouts ; les réglages des ports restent. Renvoie de quoi le remettre. */
export function unplug(p: Project, d: Device, owner: Plug): () => void {
  // Ligne en double sur ce port : le câble appartient à la première, seule cette mention s'en va.
  const wire = holderOf(d, normalizePortSpec(owner.iface)) === owner ? wireOf(p, d, owner) : undefined;
  const link = owner.link;
  const back = wire && disconnect(p, wire);
  delete owner.link;
  return () => {
    // Ligne d'abord libérée : le câble ne revient que sur des prises libres.
    delete owner.link;
    back?.();
    if (link) owner.link = link;
  };
}

/** Branche la ligne sur le port to de b et écrit les deux bouts. Renvoie pourquoi c'est impossible, ou null ; dans ce cas rien ne change. */
export function plug(p: Project, d: Device, owner: Plug, b: Device, stash: Stash, to: string): string | null {
  const back = unplug(p, d, owner);
  const { kind, list, refused } = portsTo(p, d, owner, b);
  const iface = normalizePortSpec(to);
  const fail = (why: string) => {
    back();
    return why;
  };
  if (refused) return fail(refused);
  if (!list.includes(iface)) return fail(`${iface} de ${deviceName(b)} sert déjà à autre chose.`);
  const fresh = portMode(b, iface) === 'free';
  owner.link = { deviceId: b.id, iface };
  if (!kind) return null;
  if (!settle(p, wireOf(p, d, owner)!, kind, stash)) return fail(`Impossible de relier ${owner.iface} à ${iface} de ${deviceName(b)}.`);
  if (kind === 'trunk' && fresh) {
    const mine = d.kind === 'switch' ? d.trunks.find((t) => t === owner) : d.roas;
    if (mine) matchTrunk(mine, b, iface);
  }
  return null;
}

/** Change le port d'en face : ses réglages suivent quand le câble est décrit des deux côtés. */
export function replug(p: Project, d: Device, owner: Plug, to: string, stash: Stash): string | null {
  const wire = wireOf(p, d, owner);
  const b = p.devices.find((x) => x.id === owner.link?.deviceId);
  if (!b) return null;
  const { kind, list } = portsTo(p, d, owner, b);
  if (!wire || !kind || wire.oneSided || wire.kind === 'partial') return plug(p, d, owner, b, stash, to);
  const iface = normalizePortSpec(to);
  if (iface !== normalizePortSpec(owner.link!.iface) && !list.includes(iface)) return `${iface} de ${deviceName(b)} sert déjà à autre chose.`;
  movePort(p, wire, wire.a.id === b.id ? 'a' : 'b', to, stash);
  return null;
}
