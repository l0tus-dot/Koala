import { tick, untrack } from 'svelte';
import type { Edge, Node, Viewport } from '@xyflow/svelte';
import type { Device, Host, Place, Project } from '../../model/types';
import { newId } from '../../model/factories';
import { ofDeviceAndPlan } from '../../model/memo';
import { MAX_DEVICES } from '../../persistence/file';
import { alerts, allAtOnce, app, addDevice, addHost, createDevice, portMemory, projectSnapshot, removeDevice } from '../state.svelte';
import { askConfirm } from '../confirm.svelte';
import { countThings, DEVICE_KINDS, deviceName, HOST_KINDS, hostName, thingName, deviceStatus, kindOf, plural, renderedSections, sectionFilled, SECTION_TITLES, type SectionKey } from '../devices';
import { act } from '../history.svelte';
import { portMode } from '../ports';
import { ms } from '../motion/motion';
import { toast } from '../motion/toasts.svelte';
import { trace } from '../../simulation/trace';
import type { Step } from '../../simulation/types';
import { impact, remarks, route, routersOf, switchedOff, traceGone, without, type Gone } from './analysis';
import { faceOf, HOST_FACE, isMissing, jackKey, patch, rectOf, type Face, type Patch, type Side } from './face';
import { hostNet } from '../../validation/host-net';
import { cordsOf, hostSpot, hostSpots, hostVlans, plugHost, portWhy } from './hosts';
import { freeSpot, HOST, layout, NET, NODE, onBoard, places, snap, type Plan } from './layout';
import { choiceRefusal, commit, draftKind, draftUses, portChoices, type Draft, type PortChoice } from './draft';
import { disconnect, portRefusal, portsFrom, refusal, type LinkKind } from './link-edit';
import { fits, line, run, type Run } from './cable';
import { keepList, keepMap } from './keep';
import { isTracing, tracing } from './tracing.svelte';
import { dots, offsets, placeNames, placeTags, tagRect, zoneFrames, NAME, type Frame, type Lod, type Rect } from './zones';
import { byEnd, otherEnd, touches, wiresOf, wireText, wireTitle, type Wire } from './wires';

/**
 * État du schéma : ce qui est regardé (sélection, filtre, chemin…), jamais une copie du réseau. Nœuds et câbles sont
 * recalculés depuis le projet ; toute modification passe par edit(), donc par l'historique et l'enregistrement.
 */
export type DeviceNode = Node<Record<string, never>, 'device' | 'host'>;
export type CableEdge = Edge<{ index: number; count: number }, 'cable'>;
/** Fonctions du tableau (zoom, centrage), données par SchemaCanvas quand il est affiché. */
export type Camera = { center: (ids: string[]) => void; reveal: (id: string) => void; fit: () => void; zoom: (by: 1 | -1) => void; toFlow: (p: Place) => Place; middle: () => Place };
/** Ajout demandé à un endroit du tableau : double-clic, ou câble lâché dans le vide (from). */
export type AddMenu = { x: number; y: number; at?: Place; from: string | null; port?: string | null; only?: 'host' };
/** « Réseau » : ce qui circule. « Ports » : façades et câbles de port à port. */
export type View = 'net' | 'ports';
export const VIEWS: { value: View; label: string }[] = [{ value: 'net', label: 'Réseau' }, { value: 'ports', label: 'Ports' }];
/** Vue choisie, retenue dans ce navigateur. */
export const VIEW_KEY = 'koala:schema';
function savedView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'ports' ? 'ports' : 'net';
  } catch {
    return 'net';
  }
}
/** of : ce dont le tracé dépend. */
type Drawn = { of: unknown[]; run: Run; width: number; shown: boolean };
type Lit = { devices: Set<string>; wires: Set<string> };

/** Fonctions montrées sur les équipements et dans le filtre. */
export const FEATURES: SectionKey[] = ['roas', 'nat', 'dhcp', 'rip', 'acl', 'routes', 'routing', 'ssh'];
export const featuresOf = (d: Device, p: Project): SectionKey[] => {
  const shown = renderedSections(d, p);
  return FEATURES.filter((k) => shown.includes(k) && sectionFilled(d, p, k));
};
const SHORT: Partial<Record<SectionKey, string>> = { roas: 'ROAS', nat: 'NAT', dhcp: 'DHCP', rip: 'RIP', routes: 'Routes', routing: 'Niveau 3' };
/** Ligne des fonctions d'un équipement : autant qu'elle peut en montrer, et le compte des autres. */
export const featureLine = (d: Device, p: Project): string => lineOf(p, d);
const lineOf = ofDeviceAndPlan((p: Project, d: Device): string => {
  const all = featuresOf(d, p).filter((k) => k !== 'ssh').map((k) => SHORT[k] ?? SECTION_TITLES[k]);
  let n = all.length;
  while (n > 1 && all.slice(0, n).join(' · ').length > (n < all.length ? 14 : 18)) n--;
  return all.slice(0, n).join(' · ') + (n < all.length ? ` +${all.length - n}` : '');
}, (p) => [p.mode]);

let pen: CanvasRenderingContext2D | null | undefined;
/** Largeur d'un texte dans la police de l'application ; estimée là où rien ne peut la mesurer. */
let family: string | undefined;
const widths = new Map<string, number>();
function textWidth(text: string, size: number, weight: number): number {
  const key = `${weight} ${size} ${text}`;
  let w = widths.get(key);
  if (w !== undefined) return w;
  pen ??= document.createElement('canvas').getContext?.('2d') ?? null;
  // Lue une fois : pendant un glisser, chaque lecture forcerait le navigateur à recalculer les styles.
  family ??= getComputedStyle(document.body).fontFamily;
  if (pen) pen.font = `${weight} ${size}px ${family}`;
  w = pen ? pen.measureText(text).width : text.length * size * 0.6;
  if (widths.size > 500) widths.clear();
  widths.set(key, w);
  return w;
}
const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

class Schema {
  nodes = $state.raw<DeviceNode[]>([]);
  edges = $state.raw<CableEdge[]>([]);
  view = $state<View>(savedView());
  viewport = $state.raw<Viewport>({ x: 0, y: 0, zoom: 1 });
  camera: Camera | null = null;

  hover = $state.raw<{ device: string } | { wire: string } | null>(null);
  /** Équipement dont part le câble en cours ; target : celui qui est visé ; byDrag : le trait suit le pointeur. */
  linkFrom = $state<string | null>(null);
  target = $state<string | null>(null);
  /** Vue « Ports » : port de départ et port visé, et pointeur dans le repère du dessin. */
  linkPort = $state<string | null>(null);
  targetPort = $state<string | null>(null);
  pointer = $state.raw<Place | null>(null);
  byDrag = $state(false);
  /** Câble en cours de création ou de modification, dans les deux vues : écrit dans le projet seulement par confirmDraft(). */
  draft = $state.raw<Draft | null>(null);
  /** Mot posé près du pointeur : ce que fera le câble, ou pourquoi il est refusé. */
  bubble = $state.raw<{ x: number; y: number; text: string; refused: boolean } | null>(null);
  menu = $state.raw<AddMenu | null>(null);
  moving = $state(false);

  query = $state('');
  /** '' ; « kind:router » ; « has:nat » ; « vlan:10 ». */
  filter = $state('');
  pathTo = $state<string | null>(null);
  /** « Et s'il tombait en panne ? » sur l'élément choisi. */
  broken = $state(false);
  /** « Tester » : étape montrée, étapes dépliées ; null : repliées. */
  step = $state<number | null>(null);
  /** Petite carte : null, selon la taille du réseau. */
  map = $state<boolean | null>(null);
  /** Taille du tableau à l'écran (SchemaCanvas). */
  size = $state({ w: 0, h: 0 });
  /** Petite carte : seulement si une partie d'un grand réseau est hors de la vue. */
  mapShown = $derived(this.map ?? (this.nodes.length > 12 && this.nodes.some(({ position: p }) => {
    const { x, y, zoom } = this.viewport;
    const [cx, cy] = [p.x * zoom + x, p.y * zoom + y];
    return cx < 0 || cy < 0 || cx > this.size.w || cy > this.size.h;
  })));
  panel = $state(true);
  /** Phrase lue par les lecteurs d'écran ; la même deux fois de suite est relue (un caractère invisible la distingue). */
  #said = $state('');
  get said(): string {
    return this.#said;
  }
  set said(text: string) {
    this.#said = text && text === this.#said ? `${text}\u200b` : text;
  }
  fresh = $state.raw<Set<string>>(new Set());

  project = $derived(projectSnapshot());
  /** Valeurs d'avant de ce qui suit, hors de toute réactivité : rendues telles quelles si rien n'y a changé (keep.ts). */
  #was = {
    wires: [] as Wire[], cords: [] as Wire[], spots: new Map<string, Place>(), boxes: new Map<string, Rect>(), frames: [] as Frame[], faces: new Map<string, Face>(),
    runs: new Map<string, Drawn>(), names: new Map<string, Rect>(), tags: new Map<string, Place>(), patches: new Map<string, { of: unknown[]; patch: Patch }>(), shown: new Map<string, Patch>(),
  };
  wires = $derived((this.#was.wires = keepList(this.#was.wires, this.project ? wiresOf(this.project) : [])));
  #cords = $derived((this.#was.cords = keepList(this.#was.cords, this.project ? cordsOf(this.project) : [])));
  byId = $derived(new Map(this.project?.devices.map((d) => [d.id, d])));
  hostById = $derived(new Map(this.project?.hosts?.map((h) => [h.id, h])));
  /** Câbles entre équipements, puis ceux des machines : à dessiner et à parcourir, jamais à modifier comme un câble. */
  links = $derived(this.#cords.length ? [...this.wires, ...this.#cords] : this.wires);
  /** Câbles de chaque équipement et machine. */
  wiresAt = $derived(byEnd(this.links));
  /** Équipements à beaucoup de câbles : leurs noms de ports se chevaucheraient, ils attendent qu'on regarde un câble. */
  busy = $derived(new Set([...this.wiresAt].filter(([, l]) => l.length > 6).map(([id]) => id)));
  wireById = $derived(new Map(this.links.map((w) => [w.id, w])));
  // Par un texte : déplacer un équipement refait la liste des nœuds, pas la sélection.
  #devicesKey = $derived(JSON.stringify(this.nodes.filter((n) => n.selected).map((n) => n.id)));
  #wiresKey = $derived(JSON.stringify(this.edges.filter((e) => e.selected).map((e) => e.id)));
  /** Tout ce qui est choisi, câbles à part : équipements et machines. */
  picked = $derived((JSON.parse(this.#devicesKey) as string[]).filter((id) => this.byId.has(id) || this.hostById.has(id)));
  devices = $derived(this.picked.filter((id) => this.byId.has(id)));
  hosts = $derived(this.picked.filter((id) => this.hostById.has(id)));
  cables = $derived((JSON.parse(this.#wiresKey) as string[]).filter((id) => this.wireById.has(id)));

  verdicts = $derived.by((): Map<string, string | null> | null => {
    const [p, port] = [this.project, this.linkPort];
    const from = this.linkFrom && this.byId.get(this.linkFrom);
    const spot = (d: Device) => { const s = hostSpot(p!, d); return 'refused' in s ? s.refused : null; };
    if (this.linkFrom && this.hostById.has(this.linkFrom)) return new Map(onBoard(p!).map((x) => [x.id, 'hostname' in x ? spot(x) : NO_PAIR]));
    if (!from) return null;
    const why = port ? portWhy(p!, from, port) : spot(from);
    return new Map(onBoard(p!).map((x) => [x.id, !('hostname' in x) ? why : port ? portsFrom(p!, from, port, x).refused : refusal(p!, from, x)]));
  });

  lod = $derived<Lod>(this.viewport.zoom < 0.3 ? 'far' : this.viewport.zoom < 0.7 ? 'mid' : 'near');
  /** Place affichée de chaque équipement et machine. */
  #spots = $derived((this.#was.spots = keepMap(this.#was.spots, new Map(this.nodes.map((n) => [n.id, n.position])))));
  /** Cadre de chaque équipement, là où il est affiché. */
  boxes = $derived((this.#was.boxes = keepMap(this.#was.boxes, new Map([...this.#spots].map(([id, at]) => [id, rectOf(at, sizeOf(id))])))));
  frames = $derived((this.#was.frames = keepList(this.#was.frames, this.project ? zoneFrames(this.project, (id) => this.boxes.get(id)) : [])));
  /** Vue « Réseau » : tracé de chaque câble, et largeur de son étiquette. */
  runs = $derived.by((): Map<string, Drawn> => {
    const out = new Map<string, Drawn>();
    const [was, at] = [this.#was.runs, this.#spots];
    if (this.view !== 'net') return (this.#was.runs = out);
    for (const e of this.edges) {
      const [w, a, b] = [this.wireById.get(e.id), at.get(e.source), at.get(e.target)];
      if (!w || !a || !b) continue;
      const text = wireText(w);
      const of = [a, b, e.data!.index, e.data!.count, sizeOf(e.target), text];
      const old = was.get(e.id);
      if (old && of.every((x, i) => x === old.of[i])) {
        out.set(e.id, old);
        continue;
      }
      const r = run(a, b, e.data!.index, e.data!.count, sizeOf(e.target));
      out.set(e.id, { of, run: r, width: text.length * 6.6 + 8, shown: fits(r, text) });
    }
    return (this.#was.runs = keepMap(was, out, Object.is));
  });
  /** Places d'avant des noms de zones, hors de toute réactivité : seulement pour départager. */
  #lastNames = new Map<string, Place>();
  /** Nom de chaque zone sur son contour, puis étiquettes des câbles autour : calculés ensemble, ils ne se recouvrent pas. */
  names = $derived.by((): Map<string, Rect> => {
    if (!this.frames.length) return new Map();
    const runs = [...this.runs.values()];
    const { font } = NAME[this.lod];
    const names = placeNames(this.frames, this.lod, (s) => textWidth(s, font, 600) + 4, {
      plates: [...this.boxes.values()], tags: this.lod === 'near' ? runs.filter((r) => r.shown).map((r) => tagRect(r.run.mid, r.width)) : [],
      cables: this.view === 'net' ? runs.map((r) => dots(r.run)) : [...this.patches.values()].map((q) => q.dots),
    }, this.#lastNames);
    this.#lastNames = offsets(this.frames, names);
    return (this.#was.names = keepMap(this.#was.names, names));
  });
  /** Les étiquettes affichées d'abord : celles qu'un survol seul montre leur laissent la place. */
  tags = $derived((this.#was.tags = keepMap(this.#was.tags, placeTags([...this.runs].map(([id, r]) => ({ id, ...r })).sort((a, b) => Number(b.shown) - Number(a.shown)), this.names.values()))));

  /** Façade de chaque équipement, avec les bouts de câble sans port connu. */
  faces = $derived((this.#was.faces = keepMap(this.#was.faces, new Map<string, Face>([...(this.project?.devices.map((d) => [d.id, faceOf(d, this.wiresAt.get(d.id) ?? [])] as const) ?? []),
    ...[...this.hostById.keys()].map((id) => [id, HOST_FACE] as const)]), Object.is)));
  /** Câble branché dans chaque emplacement : « équipement emplacement » vers câble et bout. */
  plugged = $derived(new Map(this.links.flatMap((w) => (['a', 'b'] as const).flatMap((side) => {
    const d = this.byId.get(w[side].id);
    return d ? [[`${d.id} ${jackKey(d, w, side)}`, { wire: w, side }] as const] : [];
  }))));
  /** Trajet de chaque câble dans la vue « Ports », d'après les places affichées : il suit un équipement que l'on déplace. */
  patches = $derived.by((): Map<string, Patch> => {
    const out = new Map<string, Patch>();
    if (this.view !== 'ports') return out;
    const at = this.#spots;
    const walls = [...this.boxes].flatMap(([id, r]) => (this.faces.has(id) ? [{ id, r }] : []));
    const kept = new Map<string, { of: unknown[]; patch: Patch }>();
    for (const w of this.links) {
      const ends = (['a', 'b'] as const).map((s) => {
        const [d, place, face] = [this.byId.get(w[s].id), at.get(w[s].id), this.faces.get(w[s].id)];
        const jack = d ? face?.jacks.find((j) => j.key === jackKey(d, w, s)) : face?.jacks[0];
        return place && jack && { at: place, face: face!, jack };
      });
      if (!ends[0] || !ends[1]) continue;
      // Seules comptent les façades à hauteur du câble ; les mêmes qu'avant : même trajet.
      const [ra, rb] = [this.boxes.get(w.a.id)!, this.boxes.get(w.b.id)!];
      const [top, bottom] = [Math.min(ra.t, rb.t) - 170, Math.max(ra.b, rb.b) + 170];
      const near = walls.filter(({ id, r }) => r.b > top && r.t < bottom && id !== w.a.id && id !== w.b.id).map((x) => x.r);
      const of = [ends[0].at, ends[0].jack, ends[1].at, ends[1].jack, ...near];
      const old = this.#was.patches.get(w.id);
      const drawn = old && old.of.length === of.length && of.every((x, i) => x === old.of[i]) ? old : { of, patch: patch(ends[0], ends[1], near) };
      kept.set(w.id, drawn);
      out.set(w.id, drawn.patch);
    }
    this.#was.patches = kept;
    return (this.#was.shown = keepMap(this.#was.shown, out, Object.is));
  });

  /** Ports de chaque bout du brouillon, son usage, et les usages possibles. */
  draftView = $derived.by((): { a: PortChoice[]; b: PortChoice[]; kind?: LinkKind; uses: { value: LinkKind; label: string }[] } | null => {
    const [d, p] = [this.draft, this.project];
    if (!d || !p) return null;
    return {
      a: portChoices(p, this.wires, d, 'a'), b: portChoices(p, this.wires, d, 'b'), kind: draftKind(p, this.wires, d),
      uses: draftUses(p, this.wires, d).map((o) => ({ value: o.kind, label: o.label })),
    };
  });
  /** Tracé du brouillon : d'un port choisi à l'autre dans la vue « Ports », du bord de l'équipement tant qu'un port manque. */
  draftLine = $derived.by((): { d: string; mid: Place } | null => {
    const d = this.draft;
    const [ra, rb] = d ? [this.boxes.get(d.a.id), this.boxes.get(d.b.id)] : [];
    if (!d || !ra || !rb) return null;
    const middle = (r: Rect): Place => ({ x: (r.l + r.r) / 2, y: (r.t + r.b) / 2 });
    if (this.view === 'net') {
      const old = d.wire ? this.edges.find((e) => e.id === d.wire)?.data : undefined;
      const twins = this.wires.filter((w) => touches(w, d.a.id) && touches(w, d.b.id)).length;
      // Même sens que ses voisins (l'équipement placé en premier dans le projet), pour s'écarter d'eux et non les recouvrir.
      const order = [...this.byId.keys()];
      const [x, y] = order.indexOf(d.a.id) < order.indexOf(d.b.id) ? [ra, rb] : [rb, ra];
      const r = run(middle(x), middle(y), old?.index ?? twins, old?.count ?? twins + 1);
      return { d: line(r), mid: r.mid };
    }
    const ends = [{ e: d.a, box: ra }, { e: d.b, box: rb }].map(({ e, box }) => {
      const jack = e.port ? this.faces.get(e.id)?.jacks.find((j) => j.port === e.port) : undefined;
      const c = middle(box);
      return { jack, w: box.r - box.l, h: box.b - box.t, x: c.x + (jack?.x ?? 0), y: c.y + (jack?.y ?? 0) };
    });
    /** Le trait part du bord du port, ou de l'équipement : ni le numéro ni le nom ne sont barrés. */
    const [x, y] = ends.map((e, i) => {
      const [dx, dy] = [ends[1 - i].x - e.x, ends[1 - i].y - e.y];
      const t = Math.min(0.45, e.jack ? 19 / (Math.hypot(dx, dy) || 1) : Math.min(e.w / 2 / Math.abs(dx || 1e-6), e.h / 2 / Math.abs(dy || 1e-6)));
      return { x: e.x + dx * t, y: e.y + dy * t };
    });
    return { d: `M${x.x} ${x.y}L${y.x} ${y.y}`, mid: { x: (x.x + y.x) / 2, y: (x.y + y.y) / 2 } };
  });

  /** Équipements qui répondent à la recherche, dans l'ordre du projet ; null sans recherche. */
  found = $derived.by((): string[] | null => {
    const q = fold(this.query.trim());
    if (!q || !this.project) return null;
    const zones = new Map(this.project.zones?.map((z) => [z.id, z.name]));
    return onBoard(this.project).filter((d) => fold(`${'hostname' in d ? `${deviceName(d)} ${d.model}` : `${hostName(d)} ${kindOf(d)} ${d.dhcp ? '' : d.ip}`} ${zones.get(d.zone ?? '') ?? ''}`).includes(q)).map((d) => d.id);
  });
  /** Ce que garde le filtre ; null sans filtre. */
  kept = $derived.by((): Lit | null => {
    const p = this.project;
    const [kind, value] = this.filter.split(':');
    if (!p || !value) return null;
    if (kind === 'vlan') {
      const v = Number(value);
      const wires = this.links.filter((w) => w.vlans.includes(v));
      const own = p.devices.filter((d) => (d.kind === 'switch' ? d.vlanIds : d.roas?.vlanIds ?? []).includes(v));
      return { devices: new Set([...own.map((d) => d.id), ...wires.flatMap((w) => [w.a.id, w.b.id])]), wires: new Set(wires.map((w) => w.id)) };
    }
    const devices = new Set(onBoard(p).filter((d) => (kind === 'kind' ? d.kind === value : 'hostname' in d && featuresOf(d, p).includes(value as SectionKey))).map((d) => d.id));
    return { devices, wires: new Set(this.wires.filter((w) => devices.has(w.a.id) && devices.has(w.b.id)).map((w) => w.id)) };
  });

  /** Départ et arrivée du chemin demandé : deux équipements choisis, ou un seul et « Chemin vers ». */
  ends = $derived.by((): [string, string] | null => {
    const [a, b, more] = this.picked;
    if (a && b && !more) return [a, b];
    return a && !b && this.pathTo && this.pathTo !== a && (this.byId.has(this.pathTo) || this.hostById.has(this.pathTo)) ? [a, this.pathTo] : null;
  });
  path = $derived(this.ends && this.project && route(this.links, ...this.ends, routersOf(this.project)));

  /** Équipement ou câble choisi dont on simule la panne. */
  #chosen = $derived.by((): Gone | null => {
    if (!this.broken || !this.project || this.hosts.length) return null;
    if (this.devices.length === 1) return { device: this.devices[0] };
    return this.cables.length === 1 ? { wire: this.cables[0] } : null;
  });
  impact = $derived(this.#chosen && impact(this.project!, this.links, this.#chosen));
  /** Panne en vigueur pour le trajet testé : celle du schéma, sinon celle de l'onglet « Tests ». */
  gone = $derived(this.#chosen ?? (isTracing() ? tracing.outage?.gone ?? null : null));

  /** Projet et câbles donnés au moteur. wiresOf rend la même liste pour un même projet : c'est la clé de sa mémoire. */
  #world = $derived.by(() => {
    const [p, gone] = [this.project, this.gone];
    if (!p) return null;
    const cables = wiresOf(p);
    const off = gone && 'device' in gone ? gone.device : null;
    return { project: off === null ? p : switchedOff(p, off), cables: gone ? without(cables, gone) : cables, off };
  });
  /** Trajet prévu ; calculé seulement si la boîte « Tester » est ouverte. */
  trace = $derived.by(() => {
    if (!isTracing() || !tracing.flow || !this.#world) return null;
    const [{ project, cables, off }, flow, whole] = [this.#world, tracing.flow, this.project!];
    return traceGone(project, cables, flow, off, () => trace(whole, wiresOf(whole), flow));
  });
  /** Sens de parcours de chaque câble du chemin : vrai de a vers b. Un trajet testé n'a pas ces points qui défilent : un seul suit son étape. */
  course = $derived(new Map((this.trace ? null : this.path)?.wires.map((id, i) => [id, this.wireById.get(id)!.a.id === this.path!.devices[i]])));
  /** Ses étapes, aller puis retour ; wire : câble suivi pour y arriver, celui d'une machine compris (le moteur ne le nomme pas). */
  walk = $derived.by((): (Step & { way: 'out' | 'back'; wire?: string })[] => {
    const cord = (x: string | null | undefined, y: string | null) => (x && y ? this.wiresAt.get(this.hostById.has(x) ? x : y)?.find((w) => touches(w, x) && touches(w, y))?.id : undefined);
    return (['out', 'back'] as const).flatMap((way) => (this.trace?.[way] ?? []).map((s, i, all) => ({ ...s, way, wire: s.cable ?? cord(all[i - 1]?.at, s.at) })));
  });
  /** Point qui suit le paquet : sur le câble de l'étape montrée ; au départ, au bord du câble qui va suivre. forward : de a vers b. */
  dot = $derived.by((): { wire: string; forward: boolean; moving: boolean } | null => {
    if (this.step === null) return null;
    const i = Math.min(this.step, this.walk.length - 1);
    const moving = !!this.walk[i]?.wire;
    const s = moving ? this.walk[i] : this.walk[i + 1];
    const wire = s?.way === this.walk[i]?.way ? this.wireById.get(s?.wire ?? '') : undefined;
    return wire ? { wire: wire.id, forward: wire.b.id === s.at, moving } : null;
  });
  /** Où le paquet s'arrête. */
  stopped = $derived(this.trace?.verdict === 'blocked' ? this.trace.stop.at : null);
  cut = $derived(new Set(this.impact?.isolated));
  remarks = $derived(this.project ? remarks(this.project, this.wires) : []);

  /** Éléments mis en avant, le reste s'estompe ; null : tout est au même plan. */
  lit = $derived.by((): Lit | null => {
    if (this.linkFrom || this.draft) return null;
    // Avant la panne : elle garde ses hachures, et le trajet calculé avec elle reste visible.
    const seen = [...this.walk.map((s) => s.at), this.stopped].filter((id) => id !== null);
    if (seen.length) return { devices: new Set(seen), wires: new Set(this.walk.flatMap((s) => s.wire ?? [])) };
    if (this.impact) return null;
    if (this.path) return { devices: new Set(this.path.devices), wires: new Set(this.path.wires) };
    if (this.found?.length) return { devices: new Set(this.found), wires: new Set() };
    if (this.kept?.devices.size) return this.kept;
    const devices = this.hover ? ('device' in this.hover ? [this.hover.device] : []) : this.picked;
    const cables = this.hover ? ('wire' in this.hover ? [this.hover.wire] : []) : this.cables;
    const wires = this.links.filter((w) => cables.includes(w.id) || devices.some((id) => touches(w, id)));
    // Équipement sans câble : rien à relier du regard, le réseau reste lisible.
    if (!wires.length) return null;
    return { devices: new Set([...devices, ...wires.flatMap((w) => [w.a.id, w.b.id])]), wires: new Set(wires.map((w) => w.id)) };
  });
}
const NO_PAIR = 'Deux machines ne se relient pas directement : passe par un switch.';
export const schema = new Schema();

/* ---------- Du projet vers le tableau ---------- */

let owner: Project | null = null;
/** Places trouvées pour les équipements que personne n'a encore placés. Écrites dans le projet à la première modification. */
let auto = new Map<string, Place>();
/** Mise en place de la vue affichée. Chaque vue garde ses places : une façade est bien plus large qu'une plaque. */
const plan = (): Plan => (schema.view === 'net' ? { ...NET, size: sizeOf } : {
  key: 'facePos', size: sizeOf,
  // Switch plein : plus de hauteur, pour que ses câbles s'écartent avant d'arriver.
  gapY: Math.min(260, 120 + 6 * Math.max(0, ...[...schema.faces].map(([id]) => schema.wiresAt.get(id)?.length ?? 0))),
  rank: (from, to) => {
    const w = schema.wiresAt.get(from)?.find((x) => touches(x, to));
    const d = schema.byId.get(from);
    return (w && d && schema.faces.get(from)?.jacks.find((j) => j.key === jackKey(d, w, w.a.id === from ? 'a' : 'b'))?.x) || 0;
  },
});
/** Taille d'un équipement dans la vue affichée. */
export const sizeOf = (id: string): { w: number; h: number } => (schema.hostById.has(id) ? HOST : (schema.view === 'ports' && schema.faces.get(id)) || NODE);

/** Change de vue ; ce qui est choisi le reste. */
export function setView(view: View): void {
  if (view === schema.view) return;
  const [devices, cables] = [schema.devices, schema.cables];
  cancelDraft();
  stopLink();
  schema.menu = schema.bubble = schema.hover = null;
  schema.view = view;
  try {
    if (view === 'net') localStorage.removeItem(VIEW_KEY);
    else localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Stockage plein ou interdit : le choix vaut pour cette visite seulement.
  }
  auto = new Map();
  cancelAnimationFrame(frame);
  schema.nodes = [];
  schema.edges = [];
  sync();
  select(devices, cables);
  schema.said = `Vue ${VIEWS.find((v) => v.value === view)!.label}.`;
  setTimeout(() => schema.camera?.fit(), 0);
}
let frame = 0;

/** Le schéma affiché était déjà celui de ce projet : sa vue est gardée. */
export function enter(): boolean {
  const same = owner === app.project;
  if (!same) reset();
  // Tableau remonté : sans cela, Svelte Flow croit les équipements déjà mesurés et ne dessine aucun câble.
  schema.nodes = schema.nodes.map(({ measured: _, ...n }) => n);
  sync();
  return same && schema.nodes.length > 0;
}

function reset(): void {
  owner = app.project;
  auto = new Map();
  cancelAnimationFrame(frame);
  schema.nodes = [];
  schema.edges = [];
  schema.filter = schema.query = schema.said = '';
  schema.map = null;
  schema.hover = null;
  schema.draft = null;
  stopLink();
  clearAnalysis();
}

export function clearAnalysis(): void {
  schema.pathTo = null;
  schema.broken = false;
}

function nodeLabel(d: Device | Host): string {
  const mine = schema.wiresAt.get(d.id) ?? [];
  const links = mine.length;
  const { level, text } = deviceStatus(alerts(), d.id);
  const plug = 'hostname' in d ? (links ? plural(links, 'câble') : 'aucun câble') : links ? `sur ${nameOf(mine[0].a.id)} ${portText(mine[0], 'a')}` : 'débranché';
  return `${kindOf(d)} ${thingName(d)}, ${plug}${level === 'ok' ? '' : `, ${text}`}`;
}
/** Équipement ou machine. */
export const thing = (id: string): Device | Host | undefined => schema.byId.get(id) ?? schema.hostById.get(id);
export const nameOf = (id: string): string => { const x = thing(id); return x ? thingName(x) : '(supprimé)'; };
/** Ce bout n'a pas de port, ou un port que l'équipement n'a pas. */
export const lost = (w: Wire, side: Side): boolean => { const d = schema.byId.get(w[side].id); return !!d && isMissing(d, w[side].port); };
const portText = (w: Wire, side: Side): string => (!lost(w, side) ? `port ${w[side].port}` : w[side].port ? `port ${w[side].port}, absent de ce modèle` : 'port non défini');
/** Liaison en clair : « SW1 port Fa0/3 → R1 port Gi0/1 ». */
export const wireSentence = (w: Wire, from: Side = 'a'): string =>
  [from, from === 'a' ? 'b' as const : 'a' as const].map((s) => (schema.hostById.has(w[s].id) ? nameOf(w[s].id) : `${nameOf(w[s].id)} ${portText(w, s)}`)).join(' → ');
export const wireLabel = (w: Wire): string =>
  `${wireTitle(w, schema.project!)} entre ${nameOf(w.a.id)} ${lost(w, 'a') ? portText(w, 'a') : w.a.port} et ${nameOf(w.b.id)} ${lost(w, 'b') ? portText(w, 'b') : w.b.port}, ${wireText(w)}`;

/** Reflète le projet : nœuds et câbles arrivés, partis ou déplacés. Un changement de place vu d'ailleurs est glissé. */
export function sync(): void {
  const p = schema.project;
  if (!p) return;
  if (owner !== app.project) reset();
  // Lu sans s'y abonner : seul le projet redemande une synchronisation, pas les images d'un déplacement.
  const shown = untrack(() => ({ nodes: schema.nodes, edges: schema.edges }));
  const at = places(p, schema.links, auto, plan());
  const known = new Map(shown.nodes.map((n) => [n.id, n]));
  const goal = new Map<string, Place>();
  const opened = !known.size;
  const nodes = onBoard(p).map((d): DeviceNode => {
    const old = known.get(d.id);
    const ariaLabel = nodeLabel(d);
    const to = at.get(d.id)!;
    const { w: width, h: height } = sizeOf(d.id);
    if (!old) return { id: d.id, type: 'hostname' in d ? 'device' : 'host', position: to, data: {}, width, height, ariaLabel, ariaRole: 'button' };
    if (!old.dragging && (old.position.x !== to.x || old.position.y !== to.y)) goal.set(d.id, to);
    return old.ariaLabel === ariaLabel && old.width === width ? old : { ...old, ariaLabel, width };
  });
  if (nodes.length !== shown.nodes.length || nodes.some((n, i) => n !== shown.nodes[i])) schema.nodes = nodes;

  const pairs = new Map<string, number>();
  const pairOf = (w: Wire) => JSON.stringify([w.a.id, w.b.id]);
  for (const w of schema.links) pairs.set(pairOf(w), (pairs.get(pairOf(w)) ?? 0) + 1);
  const rank = new Map<string, number>();
  const oldEdges = new Map(shown.edges.map((e) => [e.id, e]));
  const edges = schema.links.map((w): CableEdge => {
    const pair = pairOf(w);
    const index = rank.get(pair) ?? 0;
    rank.set(pair, index + 1);
    const data = { index, count: pairs.get(pair)! };
    const ariaLabel = wireLabel(w);
    const old = oldEdges.get(w.id);
    if (old && old.ariaLabel === ariaLabel && old.data!.index === index && old.data!.count === data.count) return old;
    // Le câble d'une machine se règle dans son panneau : un clic dessus la choisit (SchemaCanvas).
    const own = schema.hostById.has(w.b.id) && { selectable: false, focusable: false };
    return { ...old, ...own, id: w.id, type: 'cable', source: w.a.id, target: w.b.id, data, ariaLabel, ariaRole: own ? 'img' : 'button' };
  });
  // Arrivés depuis le dernier affichage, d'ici ou d'ailleurs : ils apparaissent en douceur.
  if (!opened) untrack(() => welcome([...nodes.filter((n) => !known.has(n.id)), ...edges.filter((e) => !oldEdges.has(e.id))].map((x) => x.id)));
  if (edges.length !== shown.edges.length || edges.some((e, i) => e !== shown.edges[i])) schema.edges = edges;
  untrack(() => {
    // Parti pendant un geste (annulation, suppression ailleurs) : le geste s'arrête.
    if (schema.linkFrom && !thing(schema.linkFrom)) stopLink();
    if (schema.menu?.from && !thing(schema.menu.from)) schema.menu = null;
    const d = schema.draft;
    if (d && (!schema.byId.has(d.a.id) || !schema.byId.has(d.b.id) || (d.wire && !schema.wireById.has(d.wire)))) cancelDraft();
    travel(goal);
  });
}

const ease = (t: number): number => 1 - (1 - t) ** 3;

/** Fait glisser les équipements vers leur place ; une nouvelle demande repart d'où ils sont. */
function travel(goal: Map<string, Place>): void {
  cancelAnimationFrame(frame);
  if (!goal.size) return;
  const duration = ms('--motion-travel');
  const from = new Map(schema.nodes.map((n) => [n.id, n.position]));
  const put = (t: number) => {
    schema.nodes = schema.nodes.map((n) => {
      const [a, b] = [from.get(n.id), goal.get(n.id)];
      return a && b ? { ...n, position: t === 1 ? b : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t } } : n;
    });
  };
  if (!duration) return put(1);
  let start = 0;
  const step = (now: number) => {
    start ||= now;
    const t = Math.min(1, (now - start) / duration);
    put(ease(t));
    if (t < 1) frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
}

export function select(devices: string[], cables: string[] = []): void {
  const pick = <T extends { id: string; selected?: boolean }>(list: T[], ids: string[]) =>
    list.map((x) => (!!x.selected === ids.includes(x.id) ? x : { ...x, selected: !x.selected }));
  schema.nodes = pick(schema.nodes, devices);
  schema.edges = pick(schema.edges, cables);
}
/** Choisit ces équipements et amène la vue sur eux. */
export function show(ids: string[]): void {
  select(ids);
  schema.camera?.center(ids);
}

/* ---------- Du tableau vers le projet ---------- */

const live = (id: string): Device | Host => onBoard(app.project!).find((d) => d.id === id)!;
/** Compte de ces équipements et machines, en toutes lettres. */
export const countIds = (ids: string[]): string => countThings(ids.length, ids.filter((id) => schema.hostById.has(id)).length);
const list = (ids: string[]): string => (ids.length > 3 ? countIds(ids) : ids.map(nameOf).join(', '));

/** Une modification faite depuis le schéma : les places affichées deviennent celles du projet. false si elle n'a pas pu être enregistrée. */
export function edit(label: string, change: () => void, key?: string): boolean {
  try {
    return act(label, () => {
      const { key } = plan();
      allAtOnce(() => { for (const d of onBoard(app.project!)) if (!d[key] && auto.has(d.id)) d[key] = { ...auto.get(d.id)! }; });
      change();
    }, key);
  } finally {
    sync();
  }
}

function welcome(ids: string[]): void {
  if (!ids.length) return;
  schema.fresh = new Set([...schema.fresh, ...ids]);
  setTimeout(() => (schema.fresh = new Set([...schema.fresh].filter((id) => !ids.includes(id)))), 1200);
}

/** Fin d'un déplacement, à la souris ou aux flèches. */
export function placed(ids: string[]): void {
  const at = new Map(schema.nodes.map((n) => [n.id, n.position]));
  const there = ids.filter((id) => at.has(id) && (schema.byId.has(id) || schema.hostById.has(id)));
  if (!there.length) return;
  edit(`Déplacement de ${list(ids)}`, () => {
    const { key } = plan();
    const things = new Map(onBoard(app.project!).map((d) => [d.id, d]));
    allAtOnce(() => {
      for (const id of there) {
        const { x, y } = at.get(id)!;
        things.get(id)![key] = { x: snap(x), y: snap(y) };
      }
    });
  }, `place ${ids.join(' ')}`);
}

/** Nouvel équipement ou machine à cet endroit (ou au plus près). from : le câble qui les relie s'ouvre en brouillon ; une machine est branchée aussitôt. */
export function add(kind: Device['kind'] | Host['kind'], at?: Place, from: string | null = null, port: string | null = null): void {
  const near = at ?? (schema.picked.length === 1 ? below(schema.picked[0]) : schema.camera?.middle()) ?? { x: 0, y: 0 };
  const spot = freeSpot(schema.nodes.map((n) => ({ ...n.position, ...sizeOf(n.id) })), near,
    kind === 'pc' || kind === 'server' ? HOST : schema.view === 'ports' ? faceOf(createDevice(kind), []) : NODE);
  let id: string | null = null;
  const ok = edit(`Ajout d’${[...DEVICE_KINDS, ...HOST_KINDS].find((k) => k.kind === kind)!.one}`, () => {
    const place = { [plan().key]: spot };
    id = kind === 'pc' || kind === 'server' ? addHost(kind, place) : addDevice(kind, place);
  });
  schema.menu = null;
  if (!ok || !id) return;
  select([id]);
  schema.camera?.reveal(id);
  // Le menu ou le bouton d'où partait l'ajout a disparu : le clavier reprend sur le nouvel équipement.
  const made = id;
  void tick().then(() => {
    if (document.activeElement && document.activeElement !== document.body) return;
    document.querySelector<HTMLElement>(`.svelte-flow__node[data-id="${CSS.escape(made)}"]`)?.focus();
  });
  schema.said = `${nameOf(id)} ajouté.`;
  const why = from && link(from, id, port ? { from: port } : undefined);
  if (why) toast(`Câble impossible : ${why}`);
}
const below = (id: string): Place | undefined => {
  const n = schema.nodes.find((x) => x.id === id);
  return n && { x: n.position.x, y: n.position.y + sizeOf(id).h + plan().gapY };
};

export function startLink(from: string, byDrag = false, port: string | null = null): void {
  cancelDraft();
  schema.hover = null;
  schema.menu = null;
  schema.linkFrom = from;
  schema.target = schema.targetPort = null;
  schema.linkPort = port;
  schema.byDrag = byDrag;
  schema.said = `Câble depuis ${nameOf(from)}${port ? ` port ${port}` : ''} : choisis ${port ? 'le port' : 'l’équipement'} à relier. Échap pour renoncer.`;
}
export function stopLink(): void {
  schema.linkFrom = schema.linkPort = null;
  schema.target = schema.targetPort = null;
  schema.pointer = null;
  schema.byDrag = false;
}

/** Ouvre le brouillon d'un câble entre deux équipements, avec les seuls ports déjà désignés ; renvoie pourquoi c'est impossible, ou null. */
export function link(from: string, to: string, ports?: { from: string; to?: string }): string | null {
  if (schema.hostById.has(from)) return plug(from, to, { port: ports?.to });
  if (schema.hostById.has(to)) return plug(to, from, { port: ports?.from });
  const p = schema.project!;
  const [a, b] = [schema.byId.get(from)!, schema.byId.get(to)!];
  const why = !ports ? refusal(p, a, b) : ports.to ? portRefusal(p, a, ports.from, b, ports.to) : portsFrom(p, a, ports.from, b).refused;
  if (why) {
    schema.said = why;
    return why;
  }
  select([from]);
  openDraft({ a: { id: from, port: ports?.from ?? '' }, b: { id: to, port: ports?.to ?? '' }, wire: null, want: null });
  return null;
}

/* ---------- Postes et serveurs ---------- */

/**
 * Branche une machine sur cet équipement, au port et dans le VLAN demandés, sinon au meilleur port libre ; renvoie pourquoi
 * c'est impossible, ou null. Un port encore sans usage entre dans le VLAN : la configuration change, et on le dit.
 */
export function plug(id: string, to: string, want: { port?: string; vlan?: number } = {}): string | null {
  const p = schema.project!;
  const d = schema.byId.get(to);
  const refuse = (why: string) => (schema.said = why);
  if (!d) return refuse(NO_PAIR);
  const why = want.port ? portWhy(p, d, want.port) : null;
  if (why) return refuse(why);
  const host = schema.hostById.get(id)!;
  if (!want.port && want.vlan === undefined && host.link?.deviceId === to) return refuse(`${nameOf(id)} est déjà branché sur ${deviceName(d)}.`);
  const enters = want.port && portMode(d, want.port) === 'free';
  // Sans demande précise, elle garde son VLAN si l'équipement l'a.
  const mine = hostNet(p, host).vlan?.id;
  const keep = mine !== undefined && hostVlans(p, d).includes(mine) ? mine : undefined;
  const spot = want.port ? { port: want.port, vlan: want.vlan ?? keep ?? hostVlans(p, d)[0], enters }
    : (want.vlan === undefined && keep !== undefined && hostSpots(p, d, keep)[0]) || hostSpot(p, d, want.vlan);
  if ('refused' in spot) return refuse(spot.refused);
  // Essai sur une copie : un refus ne laisse jamais le projet à moitié changé.
  const run = (q: Project, stash: typeof portMemory) =>
    plugHost(q, q.hosts!.find((h) => h.id === id)!, q.devices.find((x) => x.id === to)!, spot.port, spot.vlan, stash);
  if (!run(structuredClone(p), new Map(portMemory))) return refuse(`${spot.port} de ${deviceName(d)} ne peut pas recevoir une machine.`);
  if (!edit(`Branchement de ${nameOf(id)}`, () => void run(app.project!, portMemory))) return null;
  select([id]);
  const vlan = hostNet(schema.project!, schema.hostById.get(id)!).vlan;
  schema.said = `${nameOf(id)} branché sur ${deviceName(d)} port ${spot.port}${vlan ? `, VLAN ${vlan.id}` : ''}.`;
  if (spot.enters) toast(`${spot.port} de ${deviceName(d)} entre dans le VLAN ${spot.vlan} : la configuration de ${deviceName(d)} change`);
  return null;
}

/** Pourquoi ces deux éléments ne se relient pas ; null s'ils le peuvent. Une machine déjà branchée sur l'autre le reste. */
export function pairRefusal(a: string, b: string): string | null {
  const [host, other] = schema.hostById.has(a) ? [a, b] : [b, a];
  const [x, y, h, p] = [schema.byId.get(a), schema.byId.get(b), schema.hostById.get(host), schema.project!];
  if (x && y) return refusal(p, x, y);
  const d = schema.byId.get(other);
  if (!d) return NO_PAIR;
  if (h?.link?.deviceId === other) return `${nameOf(host)} est déjà branché sur ${nameOf(other)}.`;
  const spot = hostSpot(p, d);
  return 'refused' in spot ? spot.refused : null;
}

export function unplug(id: string): void {
  if (edit(`${nameOf(id)} débranché`, () => { delete (live(id) as Host).link; })) schema.said = `${nameOf(id)} débranché.`;
}

/** Copie une machine : nom suivant, port suivant du même VLAN, adresse à remplir. Le switch n'est jamais modifié pour elle. */
export function duplicateHost(id: string): void {
  const p = schema.project!;
  const from = schema.hostById.get(id)!;
  const d = schema.byId.get(from.link?.deviceId ?? '');
  const vlan = d?.kind === 'switch' ? hostNet(p, from).vlan?.id : undefined;
  const spot = d && vlan !== undefined ? hostSpots(p, d, vlan).find((s) => !s.enters) : undefined;
  const at = freeSpot(schema.nodes.map((n) => ({ ...n.position, ...sizeOf(n.id) })), schema.nodes.find((n) => n.id === id)!.position, HOST);
  let made: string | null = null;
  if (!edit(`Copie de ${nameOf(id)}`, () => {
    made = addHost(from.kind, {
      dhcp: from.dhcp, dns: from.dns, [plan().key]: at,
      ...(from.zone && { zone: from.zone }), ...(d && spot && { link: { deviceId: d.id, iface: spot.port } }),
    }, from.name || undefined);
  }) || !made) return;
  select([made]);
  schema.camera?.reveal(made);
  schema.said = `${nameOf(made)} ajouté.`;
  if (vlan !== undefined && !spot) toast(`${nameOf(made)} n’est pas branché : ${deviceName(d!)} n’a plus de port libre dans le VLAN ${vlan}`);
}

/** Retire une machine ; rend de quoi la remettre. */
function removeHost(id: string): () => void {
  const p = app.project!;
  const i = p.hosts!.findIndex((h) => h.id === id);
  const gone = $state.snapshot(p.hosts![i]) as Host;
  // Ses tests restent, sous le nom qu'elle portait en partant.
  for (const t of p.tests ?? []) for (const end of [t.from, t.to]) if (end.kind === 'host' && end.id === id) end.name = gone.name;
  if (p.hosts!.length > 1) p.hosts!.splice(i, 1);
  else delete p.hosts;
  return () => {
    if ((app.project!.hosts?.length ?? 0) >= MAX_DEVICES) return void toast(`${hostName(gone)} ne revient pas : un projet compte ${MAX_DEVICES} machines au plus.`);
    app.project!.hosts = [...(app.project!.hosts ?? []).slice(0, i), gone, ...(app.project!.hosts ?? []).slice(i)];
  };
}

/* ---------- Brouillon d'un câble : commun aux deux vues ---------- */

function openDraft(d: Draft): void {
  schema.menu = schema.bubble = schema.hover = null;
  schema.draft = d;
  schema.said = `${d.wire ? 'Modification du câble' : 'Nouveau câble'} entre ${nameOf(d.a.id)} et ${nameOf(d.b.id)}. Rien n’est enregistré avant « Confirmer ». Échap pour annuler.`;
}
/** Modifie un câble enregistré : il reste tel quel jusqu'à la confirmation. Un port que l'équipement n'a pas est à choisir. */
export function editWire(id: string): void {
  const w = schema.wireById.get(id);
  if (!w) return;
  stopLink();
  select([], [id]);
  const end = (s: Side) => ({ id: w[s].id, port: lost(w, s) ? '' : w[s].port });
  openDraft({ a: end('a'), b: end('b'), wire: id, want: null });
}
/** Bout du brouillon porté par cet équipement. */
export const draftSide = (id: string): Side | null => (schema.draft?.a.id === id ? 'a' : schema.draft?.b.id === id ? 'b' : null);
/** Ports encore à choisir, en clair ; null s'il n'en manque pas. */
export function draftMissing(): string | null {
  const d = schema.draft;
  const names = d ? [d.a, d.b].filter((e) => !e.port).map((e) => nameOf(e.id)) : [];
  return names.length ? `choisis le port de ${names.join(' et celui de ')}` : null;
}
/** Choisit (ou efface, '') le port d'un bout ; renvoie pourquoi c'est impossible, ou null. */
export function pickPort(side: Side, port: string): string | null {
  const d = schema.draft;
  if (!d || !schema.project) return null;
  const why = port ? choiceRefusal(schema.project, schema.wires, d, side, port) : null;
  if (!why) schema.draft = { ...d, [side]: { ...d[side], port } };
  return why;
}
export function pickKind(want: LinkKind | undefined): void {
  if (schema.draft && want) schema.draft = { ...schema.draft, want };
}
/** Rien n'a été écrit : il suffit d'oublier le brouillon. */
export function cancelDraft(): void {
  if (!schema.draft) return;
  schema.said = schema.draft.wire ? 'Modification annulée : le câble n’a pas changé.' : 'Câble annulé : rien n’a été enregistré.';
  schema.draft = schema.bubble = null;
}
/** Le brouillon peut être confirmé : deux ports qui vont ensemble et, pour un câble modifié, quelque chose à changer. */
export function draftReady(): boolean {
  const d = schema.draft;
  const kind = schema.draftView?.kind;
  if (!d?.a.port || !d.b.port || !kind) return false;
  const w = d.wire && schema.wireById.get(d.wire);
  return !w || w.a.port !== d.a.port || w.b.port !== d.b.port || w.kind !== kind || w.oneSided;
}
/** Enregistre le brouillon en une étape annulable ; renvoie pourquoi c'est impossible, ou null. */
export function confirmDraft(): string | null {
  const d = schema.draft;
  if (!d || !draftReady()) return null;
  // Essai sur une copie : un refus ne laisse jamais le projet à moitié changé.
  if (!commit(structuredClone(schema.project!), d, new Map(portMemory))) return 'Ces deux ports ne peuvent pas être reliés.';
  const pair = `entre ${nameOf(d.a.id)} et ${nameOf(d.b.id)}`;
  let id: string | null = null;
  const memory = new Map(portMemory);
  // Fermé d'abord : le câble modifié change d'identifiant, ce n'est pas une disparition.
  schema.draft = null;
  if (!edit(d.wire ? `Modification du câble ${pair}` : `Câble ${pair}`, () => (id = commit(app.project!, d, portMemory)))) {
    // Refusé par le navigateur (stockage plein), et dit par un message : le brouillon reste ouvert.
    schema.draft = d;
    portMemory.clear();
    for (const [k, v] of memory) portMemory.set(k, v);
    return null;
  }
  if (id) {
    select([], [id]);
    schema.said = `Enregistré : ${wireLabel(schema.wireById.get(id)!)}.`;
  }
  return null;
}
/** Met le clavier sur un équipement ou un câble du dessin. */
export function focusItem(id: string): void {
  void tick().then(() => document.querySelector<HTMLElement>(`:is(.svelte-flow__edge, .svelte-flow__node)[data-id="${CSS.escape(id)}"]`)?.focus());
}

export function cutWire(id: string): void {
  cutWires([id]);
}

/** Rend ce qui a été retiré, dans l'ordre inverse ; un câble dont une prise sert depuis à autre chose ne revient pas, et on le dit. */
function giveBackAll(undo: (() => unknown)[]): void {
  const lost = [...undo].reverse().filter((f) => f() === false).length;
  if (lost) toast(`${lost > 1 ? `${lost} câbles ne sont pas revenus : leurs ports ont` : 'Le câble n’est pas revenu : un de ses ports a'} changé depuis.`);
}

/** Débranche ces câbles d'un coup : une étape à annuler, un message. */
export function cutWires(ids: string[]): void {
  const list = ids.map((id) => schema.wireById.get(id)).filter((w): w is Wire => !!w);
  if (!list.length) return;
  const text = list.length === 1 ? `Câble ${nameOf(list[0].a.id)} – ${nameOf(list[0].b.id)}` : plural(list.length, 'câble');
  const label = list.length === 1 ? `Suppression du câble entre ${nameOf(list[0].a.id)} et ${nameOf(list[0].b.id)}` : `Suppression de ${text}`;
  const undo: (() => unknown)[] = [];
  if (!edit(label, () => { for (const w of list) undo.push(disconnect(app.project!, w)); })) return;
  toast(`${text} ${list.length === 1 ? 'supprimé' : 'supprimés'}`, () => edit(list.length === 1 ? 'Retour du câble' : 'Retour des câbles', () => giveBackAll(undo)));
  schema.said = `${text} ${list.length === 1 ? 'supprimé' : 'supprimés'}.`;
}

/** Retire ces équipements et ces machines, et ces câbles choisis avec eux. Reliés : leurs câbles sont d'abord nommés, et la suppression confirmée. */
export async function removeDevices(ids: string[], cables: string[] = []): Promise<void> {
  const gone = schema.wires.filter((w) => ids.some((id) => touches(w, id)));
  const one = ids.length === 1;
  // Leurs machines restent, débranchées.
  const loose = (schema.project!.hosts ?? []).filter((h) => h.link && ids.includes(h.link.deviceId) && !ids.includes(h.id)).map(hostName);
  if (gone.length || loose.length) {
    const named = gone.slice(0, 6).map((w) => {
      const id = ids.find((x) => touches(w, x))!;
      const e = w.a.id === id ? w.a : w.b;
      const o = otherEnd(w, id);
      return `${one ? '' : `${nameOf(id)} `}${e.port} vers ${nameOf(o.id)} ${o.port} (${wireText(w)})`;
    });
    const rest = gone.length - named.length;
    const ok = await askConfirm({
      title: `Supprimer ${list(ids)} ?`,
      detail: [
        gone.length && `${gone.length > 1 ? `${gone.length} câbles partent` : 'Un câble part'} avec : ${named.join(' ; ')}${rest ? ` ; et ${rest} de plus` : ''}. Les réglages des ports d’en face restent.`,
        loose.length && (loose.length > 6 ? `${loose.length} machines seront débranchées.` : `${loose.join(', ')} ${loose.length > 1 ? 'seront débranchés' : 'sera débranché'}.`),
      ].filter(Boolean).join(' '),
      confirm: 'Supprimer', cancel: 'Garder', danger: true,
    });
    if (!ok) return;
  }
  const extra = cables.map((id) => schema.wireById.get(id)).filter((w): w is Wire => !!w && !ids.some((id) => touches(w, id)));
  const text = list(ids) + (extra.length ? ` et ${plural(extra.length, 'câble')}` : '');
  const undo: (() => unknown)[] = [];
  const zones = $state.snapshot(app.project!.zones);
  if (!edit(`Suppression de ${text}`, () => {
    for (const w of extra) undo.push(disconnect(app.project!, w));
    for (const id of ids) undo.push(schema.hostById.has(id) ? removeHost(id) : removeDevice(id));
    dropEmptyZones();
  })) return;
  toast(`${text} ${one && !extra.length ? 'supprimé' : 'supprimés'}`, () => edit(`Retour de ${text}`, () => {
    giveBackAll(undo);
    // Une zone vidée par la suppression revient, à sa place dans la liste.
    const now = app.project!.zones ?? [];
    const back = (zones ?? []).filter((z) => !now.some((x) => x.id === z.id));
    if (back.length) app.project!.zones = (zones ?? []).filter((z) => back.includes(z) || now.some((x) => x.id === z.id)).map((z) => now.find((x) => x.id === z.id) ?? z);
  }));
  schema.said = `${text} ${one && !extra.length ? 'supprimé' : 'supprimés'}.`;
}

/** Tout ce qui est choisi : équipements et câbles ensemble. */
export function removeSelection(): Promise<void> {
  if (schema.picked.length) return removeDevices(schema.picked, schema.cables);
  cutWires(schema.cables);
  return Promise.resolve();
}

/** Arrête l'animation en cours (tableau démonté). */
export function halt(): void {
  cancelAnimationFrame(frame);
}

export function arrange(): void {
  // Places d'un réseau où personne n'est encore placé : même calcul que la première ouverture.
  const at = layout(schema.project!, schema.links, plan());
  if (edit('Organisation du schéma', () => allAtOnce(() => { const { key } = plan(); for (const d of onBoard(app.project!)) d[key] = { ...at.get(d.id)! }; }))) schema.said = 'Schéma organisé.';
}

/* ---------- Zones ---------- */

function dropEmptyZones(): void {
  const p = app.project!;
  const zones = p.zones?.filter((z) => onBoard(p).some((d) => d.zone === z.id)) ?? [];
  if (zones.length) p.zones = zones;
  else delete p.zones;
}

/** Range ces équipements dans une zone, dans une nouvelle zone (nommée), ou dans aucune (null). */
export function setZone(ids: string[], zone: { id: string } | { name: string } | null): void {
  const id = zone && ('id' in zone ? zone.id : newId());
  const done = edit(zone ? `Zone de ${list(ids)}` : `${list(ids)} hors de sa zone`, () => {
    const p = app.project!;
    if (zone && 'name' in zone) p.zones = [...(p.zones ?? []), { id: id!, name: zone.name.trim() || `Zone ${(p.zones?.length ?? 0) + 1}` }];
    for (const x of ids) {
      if (id) live(x).zone = id;
      else delete live(x).zone;
    }
    dropEmptyZones();
  });
  if (done && zone && 'name' in zone) welcome([id!]);
}
export const zoneMembers = (zone: string): string[] => (schema.project ? onBoard(schema.project) : []).filter((d) => d.zone === zone).map((d) => d.id);

/* ---------- Textes partagés ---------- */

/** Choix du filtre : type, fonction, VLAN, avec le nombre d'équipements concernés. */
export function filterOptions(p: Project): { label: string; options: { value: string; label: string }[] }[] {
  const n = (test: (d: Device) => boolean) => p.devices.filter(test).length;
  return [
    { label: 'Type', options: DEVICE_KINDS.map((k) => ({ value: `kind:${k.kind}`, label: `${k.plural} (${n((d) => d.kind === k.kind)})` }))
      .concat(HOST_KINDS.map((k) => ({ kind: k, n: p.hosts?.filter((h) => h.kind === k.kind).length })).filter((x) => x.n).map(({ kind: k, n }) => ({ value: `kind:${k.kind}`, label: `${k.plural} (${n})` }))) },
    { label: 'Fonction', options: FEATURES.map((k) => ({ value: `has:${k}`, label: `${SECTION_TITLES[k]} (${n((d) => featuresOf(d, p).includes(k))})` })) },
    { label: 'VLAN', options: p.vlans.filter((v, i, all) => !Number.isNaN(v.id) && all.findIndex((x) => x.id === v.id) === i).map((v) => ({ value: `vlan:${v.id}`, label: `VLAN ${v.id} ${v.name}`.trim() })) },
  ].filter((g) => g.options.length);
}
