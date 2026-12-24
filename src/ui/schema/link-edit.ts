import { getModel, isLayer3, isUplink } from '../../catalog/models';
import { normalizePortSpec } from '../../catalog/ports';
import { ofProject } from '../../model/memo';
import type { Device, LinkRef, Project, SwitchDevice } from '../../model/types';
import { cabledElsewhere, linksOf } from '../../validation/rules/links';
import { deviceName } from '../devices';
import { accessRow, moveRoas, portMode, renameRoutedRow, routedRow, setPortMode, setPortVlan, trunkRow, type PortMode, type Stash } from '../ports';
import { holderOf, otherEnd, wireId, wiresOf, type End, type Wire } from './wires';

/**
 * Créer, modifier et supprimer un câble depuis le schéma. Les lignes du projet (trunk, interface, ROAS, port d'accès) sont
 * écrites par les mêmes fonctions que la façade du formulaire ; la validation de l'application fait le reste.
 */
export type LinkKind = 'trunk' | 'access' | 'routed';
/** refused : pourquoi cet usage est impossible ; sinon les ports proposés, le meilleur en premier. */
export type LinkOption = { kind: LinkKind; label: string; ports: [string[], string[]]; refused: string | null };

/** Ports déjà pris par un câble, des deux bouts, ou par une machine. Un lien vers un équipement disparu ne prend rien. */
export const wiredPorts = (p: Project, d: Device): Set<string> => new Set(wired(p).get(d.id));

/** Équipement → ports pris. Lu en une fois pour tous : chacun demande de parcourir les liens de tous les autres. */
const wired = ofProject((p: Project) => {
  const out = new Map(p.devices.map((d) => [d.id, new Set<string>()]));
  const take = (id: string, iface: string) => out.get(id)?.add(normalizePortSpec(iface));
  for (const d of p.devices) {
    for (const { iface, link } of linksOf(d)) {
      if (!out.has(link.deviceId)) continue;
      take(d.id, iface);
      if (link.deviceId !== d.id) take(link.deviceId, link.iface);
    }
  }
  for (const h of p.hosts ?? []) if (h.link) take(h.link.deviceId, h.link.iface);
  return out;
});

/** Usage du port de d pour ce câble vers o. « Accès » : port d'accès du switch, port à adresse IP en face (routeur, ou 3560 vers un 2960). */
const modeFor = (d: Device, o: Device, kind: LinkKind): PortMode =>
  (kind === 'access' && (d.kind === 'router' || (o.kind === 'switch' && isLayer3(d.model))) ? 'routed' : kind);

/** Ports qui peuvent recevoir ce câble : libres, ou déjà réglés pour cet usage et sans câble. keep : port du câble que l'on modifie. */
export function portsFor(p: Project, d: Device, o: Device, kind: LinkKind, keep?: string): { list: string[]; refused: string | null } {
  const name = deviceName(d);
  const model = getModel(d.model);
  if (!model) return { list: [], refused: `${name} a un modèle inconnu : choisis-le d’abord dans son formulaire.` };
  const mode = modeFor(d, o, kind);
  const wired = wiredPorts(p, d);
  if (keep) wired.delete(keep);
  // Un routeur n'a qu'un router-on-a-stick : un second câble déplacerait le premier.
  if (d.kind === 'router' && mode === 'trunk' && d.roas) {
    const port = normalizePortSpec(d.roas.iface);
    if (port !== keep && wired.has(port)) return { list: [], refused: `${name} a déjà son router-on-a-stick sur ${port}, et n’en a qu’un.` };
    if (port !== keep && model.interfaces.includes(port)) return { list: [port], refused: null };
  }
  /** Rang : trunk déjà prêt ou adresse encore vide, port libre (de liaison d'abord), puis port déjà réglé. */
  const rank = (port: string): number => {
    if (port === keep) return 0;
    const now = portMode(d, port);
    if (now === 'free') return d.kind === 'router' || mode === 'access' || isUplink(d.model, port) ? 2 : 3;
    if (now !== mode) return -1;
    return mode === 'trunk' || (mode === 'routed' && !holderOf(d, port)?.ip) ? 1 : 4;
  };
  const list = model.interfaces.filter((x) => !wired.has(x)).map((x) => ({ x, r: rank(x) })).filter(({ r }) => r >= 0)
    .sort((m, n) => m.r - n.r).map(({ x }) => x);
  return { list, refused: list.length ? null : `${name} n’a plus de port libre.` };
}

/** Usages possibles entre ces deux équipements, le plus courant en premier. */
export function linkOptions(p: Project, a: Device, b: Device, keep?: Wire): LinkOption[] {
  const routes = (d: Device) => d.kind === 'router' || isLayer3(d.model);
  const both = a.kind === b.kind;
  const kinds: { kind: LinkKind; label: string }[] = [];
  if (!(both && a.kind === 'router')) kinds.push({ kind: 'trunk', label: both ? 'Trunk' : 'Router-on-a-stick' });
  if (!both || routes(a) !== routes(b)) kinds.push({ kind: 'access', label: 'Accès' });
  if (routes(a) && routes(b)) kinds.push({ kind: 'routed', label: 'Routé' });
  return kinds.map(({ kind, label }) => {
    const [x, y] = [a, b].map((d) => portsFor(p, d, d === a ? b : a, kind, keep && [keep.a, keep.b].find((e) => e.id === d.id)?.port));
    return { kind, label, ports: [x.list, y.list], refused: x.refused ?? y.refused };
  });
}

/** Pourquoi on ne peut pas relier ces deux équipements ; null si on le peut. */
export function refusal(p: Project, a: Device, b: Device): string | null {
  if (a === b || a.id === b.id) return 'Un équipement ne se relie pas à lui-même.';
  const options = linkOptions(p, a, b);
  return options.some((o) => !o.refused) ? null : options.at(-1)!.refused;
}

/** VLAN d'un trunk neuf : ceux que les deux switchs ont en commun. Un switch encore sans VLAN reprend ceux de l'autre. */
function shareVlans(a: SwitchDevice, b: SwitchDevice): number[] {
  if (!a.vlanIds.length) a.vlanIds = [...b.vlanIds];
  if (!b.vlanIds.length) b.vlanIds = [...a.vlanIds];
  const common = a.vlanIds.filter((v) => b.vlanIds.includes(v));
  return common.length ? common : a.vlanIds;
}

type TrunkSide = { allowedVlans?: number[]; vlanIds?: number[]; nativeVlan?: number };
/** Trunk neuf en face d'un trunk existant : même VLAN natif, et mêmes VLAN autorisés, parmi ceux que l'équipement connaît. */
export function matchTrunk(mine: TrunkSide, b: Device, iface: string): void {
  const vlans = mine.allowedVlans ?? mine.vlanIds ?? [];
  const native = mine.nativeVlan ?? 1;
  if (b.kind === 'router') {
    if (b.roas && native !== 1 && b.roas.vlanIds.includes(native)) b.roas.nativeVlan = native;
    return;
  }
  const trunk = holderOf(b, iface) as { allowedVlans: number[]; nativeVlan: number };
  trunk.nativeVlan = native;
  if (!b.vlanIds.length) b.vlanIds = [...vlans];
  const common = vlans.filter((v) => b.vlanIds.includes(v));
  if (common.length) trunk.allowedVlans = common;
}

/**
 * Ports de b qu'un câble parti de ce port de a peut rejoindre, avec l'usage qu'il prendra. Vide : refused dit pourquoi.
 */
export function portsFrom(p: Project, a: Device, port: string, b: Device): { ports: Map<string, LinkKind>; refused: string | null } {
  const none = (refused: string) => ({ ports: new Map<string, LinkKind>(), refused });
  if (a.id === b.id) return none('Un équipement ne se relie pas à lui-même.');
  const ports = new Map<string, LinkKind>();
  const options = linkOptions(p, a, b);
  for (const o of options) if (!o.refused && o.ports[0].includes(port)) for (const x of o.ports[1]) if (!ports.has(x)) ports.set(x, o.kind);
  if (ports.size) return { ports, refused: null };
  const name = deviceName(a);
  return none(wiredPorts(p, a).has(port) ? `${port} de ${name} est déjà occupé.`
    : options.find((o) => o.refused && !o.ports[1].length)?.refused ?? `${port} de ${name} est réglé en ${SAID[portMode(a, port)]} : aucun port de ${deviceName(b)} ne va avec.`);
}
const SAID: Record<PortMode, string> = { free: 'port libre', access: 'accès', trunk: 'trunk', routed: 'port routé' };

/** Pourquoi ces deux ports ne se relient pas ; null s'ils le peuvent. */
export function portRefusal(p: Project, a: Device, port: string, b: Device, to: string): string | null {
  if (wiredPorts(p, b).has(to)) return `${to} de ${deviceName(b)} est déjà occupé.`;
  const { ports, refused } = portsFrom(p, a, port, b);
  return refused ?? (ports.has(to) ? null : `${port} de ${deviceName(a)} (${SAID[portMode(a, port)]}) et ${to} de ${deviceName(b)} (${SAID[portMode(b, to)]}) ne vont pas ensemble.`);
}

/** Relie un port précis de a à un port précis de b, par l'usage demandé (absent : le plus courant). null si c'est impossible. */
export function connectPorts(p: Project, a: Device, port: string, b: Device, to: string, stash: Stash, want?: LinkKind): string | null {
  const uses = a.id === b.id ? [] : linkOptions(p, a, b).filter((o) => !o.refused && o.ports[0].includes(port) && o.ports[1].includes(to));
  const kind = (want ? uses.find((o) => o.kind === want) : uses[0])?.kind;
  return kind ? join(p, a, b, kind, [port, to], stash) : null;
}

/** Ports où ce bout, sans port connu, peut être branché ; le meilleur en premier. Dépend de l'usage de l'autre bout. */
export function portsToDefine(p: Project, w: Wire, side: 'a' | 'b'): { list: string[]; refused: string | null } {
  const [d, o] = [deviceOf(p, w[side]), w[side === 'a' ? 'b' : 'a']];
  const own = w[side].mode !== 'free' ? w[side].mode : null;
  const fits = linkOptions(p, deviceOf(p, w.a), deviceOf(p, w.b)).map((x) => x.kind)
    .filter((k) => (!own || own === modeFor(d, deviceOf(p, o), k)) && (o.mode === 'free' || o.mode === modeFor(deviceOf(p, o), d, k)));
  const found = fits.map((k) => portsFor(p, d, deviceOf(p, o), k));
  const list = [...new Set(found.flatMap((f) => f.list))];
  return { list, refused: list.length ? null : found.find((f) => f.refused)?.refused ?? `Les réglages de ${deviceName(deviceOf(p, o))} ne vont avec aucun port de ${deviceName(d)}.` };
}

/** Donne un port à un bout qui n'en avait pas, et accorde les deux bouts si leurs usages le permettent. */
export function definePort(p: Project, w: Wire, side: 'a' | 'b', port: string, stash: Stash): string {
  const id = movePort(p, w, side, port, stash);
  const now = wiresOf(p).find((x) => x.id === id)!;
  for (const o of linkOptions(p, deviceOf(p, now.a), deviceOf(p, now.b), now)) {
    const suits = [now.a, now.b].every((e) => e.mode === 'free' || e.mode === modeFor(deviceOf(p, e), deviceOf(p, otherEnd(now, e.id)), o.kind));
    const done = suits && settle(p, now, o.kind, stash);
    if (done) return done;
  }
  return id;
}

/** Donne leur usage aux deux ports et décrit le câble des deux côtés. */
function join(p: Project, a: Device, b: Device, kind: LinkKind, ports: [string, string], stash: Stash): string {
  const ends = [{ d: a, port: ports[0] }, { d: b, port: ports[1] }];
  const modes = [modeFor(a, b, kind), modeFor(b, a, kind)];
  const fresh = ends.map(({ d, port }, i) => portMode(d, port) !== modes[i]);
  ends.forEach(({ d, port }, i) => setPortMode(p, d, [port], modes[i], stash));
  if (kind === 'trunk') {
    const [x, y] = [a, b];
    if (x.kind === 'switch' && y.kind === 'switch') {
      if (fresh[0] && fresh[1]) {
        const common = shareVlans(x, y);
        ends.forEach(({ d, port }) => { const sw = d as SwitchDevice; sw.trunks[trunkRow(sw, port)].allowedVlans = [...common]; });
      } else if (fresh[0] !== fresh[1]) {
        const [old, neu] = fresh[0] ? [ends[1], ends[0]] : [ends[0], ends[1]];
        matchTrunk(holderOf(old.d, old.port) as TrunkSide, neu.d, neu.port);
      }
    } else {
      const sw = ends.find((e) => e.d.kind === 'switch')!;
      const r = (a.kind === 'router' ? a : b) as Extract<Device, { kind: 'router' }>;
      const trunk = (sw.d as SwitchDevice).trunks[trunkRow(sw.d as SwitchDevice, sw.port)];
      if (!r.roas!.vlanIds.length) r.roas!.vlanIds = [...trunk.allowedVlans];
    }
  }
  describe(ends);
  return wireId({ id: a.id, port: ends[0].port }, { id: b.id, port: ends[1].port });
}

/** Chaque bout cite l'autre ; un port d'accès n'a pas de champ pour cela. */
function describe(ends: { d: Device; port: string }[]): void {
  ends.forEach(({ d, port }, i) => {
    const holder = holderOf(d, port);
    const to = ends[1 - i];
    if (holder) holder.link = { deviceId: to.d.id, iface: to.port };
  });
}

const deviceOf = (p: Project, e: End): Device => p.devices.find((d) => d.id === e.id)!;

/**
 * Débranche le câble. Les réglages des ports restent, comme quand on retire un câble d'un vrai équipement. Renvoie de quoi
 * rebrancher ; false si c'est devenu impossible (prise reliée à autre chose, port changé, équipement disparu) : rien ne change alors.
 */
export function disconnect(p: Project, w: Wire): () => boolean {
  const links: { holder: { iface: string; link?: LinkRef }; iface: string; link: LinkRef }[] = [];
  for (const [e, o] of [[w.a, w.b], [w.b, w.a]]) {
    const d = deviceOf(p, e);
    // Toutes les lignes de ce port : un ancien fichier peut le décrire deux fois, ou sans dire le port d'en face.
    const rows: { iface: string; link?: LinkRef }[] = d.kind === 'switch' ? [...d.trunks, ...(d.l3?.routedPorts ?? [])] : [...d.interfaces, ...(d.roas ? [d.roas] : [])];
    for (const holder of rows) {
      const { link } = holder;
      if (link?.deviceId !== o.id || normalizePortSpec(holder.iface) !== e.port || (link.iface.trim() && normalizePortSpec(link.iface) !== o.port)) continue;
      links.push({ holder, iface: holder.iface, link });
      delete holder.link;
    }
  }
  return () => {
    const ends = [w.a, w.b];
    if (links.some(({ holder, iface }) => holder.link || holder.iface !== iface)
      || ends.some((e, i) => !p.devices.some((d) => d.id === e.id) || cabledElsewhere(p, e, ends[1 - i]))) return false;
    for (const { holder, link } of links) holder.link = link;
    return true;
  };
}

/** Donne cet usage au câble, sur les mêmes ports. Sert aussi à compléter un câble décrit d'un seul côté. Impossible : null, rien ne change. */
export function settle(p: Project, w: Wire, kind: LinkKind, stash: Stash): string | null {
  const [a, b] = [deviceOf(p, w.a), deviceOf(p, w.b)];
  const option = linkOptions(p, a, b, w).find((o) => o.kind === kind);
  if (!option || option.refused || !option.ports[0].includes(w.a.port) || !option.ports[1].includes(w.b.port)) return null;
  disconnect(p, w);
  return join(p, a, b, kind, [w.a.port, w.b.port], stash);
}

/** Branche un bout du câble sur un autre port : ses réglages le suivent, sauf si ce port en a déjà pour le même usage. */
export function movePort(p: Project, w: Wire, side: 'a' | 'b', port: string, stash: Stash): string {
  const e = w[side];
  const o = w[side === 'a' ? 'b' : 'a'];
  const d = deviceOf(p, e);
  if (port === e.port) return w.id;
  if (portMode(d, port) !== 'free') disconnect(p, w);
  else if (e.mode === 'access' && d.kind === 'switch') {
    const { vlanId } = d.access[accessRow(d, e.port)];
    setPortMode(p, d, [e.port], 'free', stash);
    setPortVlan(d, [port], vlanId);
  } else if (e.mode === 'trunk' && d.kind === 'router') moveRoas(d, port);
  else if (e.mode === 'trunk') (d as SwitchDevice).trunks[trunkRow(d as SwitchDevice, e.port)].iface = port;
  else if (e.mode === 'routed') renameRoutedRow(d, routedRow(d, e.port), port);
  describe([{ d, port }, { d: deviceOf(p, o), port: o.port }]);
  return wireId({ id: e.id, port }, o);
}
