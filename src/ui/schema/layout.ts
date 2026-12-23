import type { Device, Host, Place, Project } from '../../model/types';
import type { Wire } from './wires';

/**
 * Taille d’un équipement sur le schéma, la même pour tous (DeviceNode) ; une place est le centre de ce cadre.
 * Multiples de deux cases : le coin et le centre tombent tous deux sur la grille.
 */
export const NODE = { w: 200, h: 80 };
/** Un poste ou un serveur, plus petit (HostNode). */
export const HOST = { w: 170, h: 60 };
/** Tout ce qui a une place sur le schéma. */
export const onBoard = (p: Project): (Device | Host)[] => [...p.devices, ...(p.hosts ?? [])];
/** Au-delà, un nom passe sur deux lignes. */
export const LONG = 13;
const GAP = { x: 40, y: 84 };
/**
 * Ce qui change d'une vue à l'autre : où la place est gardée, la taille de chaque équipement, la hauteur laissée aux câbles,
 * et l'ordre des équipements reliés à un même autre (celui de ses ports : les câbles se croisent moins).
 */
export type Plan = { key: 'pos' | 'facePos'; size: (id: string) => { w: number; h: number }; gapY: number; rank?: (from: string, to: string) => number };
export const NET: Plan = { key: 'pos', size: () => NODE, gapY: GAP.y };
/** Titre et marge d'une zone autour de ses équipements (ZoneLayer). */
export const ZONE = { pad: 28, title: 30 };
/** Au-delà de cette largeur, un arbre ne se lit plus : ses branches se rangent autour de lui. */
const MAX_TREE = 9 * (NODE.w + GAP.x);
/** Pas de la grille où l'on pose les équipements. */
export const GRID = 10;
export const snap = (n: number): number => Math.round(n / GRID) * GRID;

/** of : équipement où cette machine est branchée. */
type Box = { id: string; w: number; h: number; root: number; of?: string };
type Placed = { at: Map<string, Place>; w: number; h: number };

/** Décale les places pour que le cadre qui les entoure commence en 0, 0, et le mesure. */
function frame(at: Map<string, Place>, box: Map<string, Box>): Placed {
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [id, { x, y }] of at) {
    const { w, h } = box.get(id)!;
    [l, t, r, b] = [Math.min(l, x - w / 2), Math.min(t, y - h / 2), Math.max(r, x + w / 2), Math.max(b, y + h / 2)];
  }
  return { at: new Map([...at].map(([id, p]) => [id, { x: p.x - l, y: p.y - t }])), w: r - l, h: b - t };
}

/** Arbre couvrant en largeur depuis la racine : le plus court chemin de chacun. */
function tree(root: string, near: Map<string, string[]>, seen: Set<string>): { order: string[]; kids: Map<string, string[]> } {
  const kids = new Map<string, string[]>();
  const order = [root];
  seen.add(root);
  for (const id of order) {
    const next = near.get(id)!.filter((x) => !seen.has(x));
    for (const x of next) seen.add(x);
    kids.set(id, next);
    order.push(...next);
  }
  return { order, kids };
}

/** De haut en bas : chaque équipement au milieu de ce qui dépend de lui. */
function asTree(root: string, kids: Map<string, string[]>, box: Map<string, Box>, gapY: number): Map<string, Place> {
  const span = new Map<string, number>();
  const measure = (id: string): number => {
    const inner = kids.get(id)!.reduce((sum, k) => sum + measure(k) + GAP.x, -GAP.x);
    const w = Math.max(box.get(id)!.w, inner);
    span.set(id, w);
    return w;
  };
  measure(root);
  const rows: number[] = [];
  const depth = (id: string, n: number): void => {
    rows[n] = Math.max(rows[n] ?? 0, box.get(id)!.h);
    for (const k of kids.get(id)!) depth(k, n + 1);
  };
  depth(root, 0);
  const at = new Map<string, Place>();
  const put = (id: string, left: number, n: number, y: number): void => {
    at.set(id, { x: left + span.get(id)! / 2, y: y + rows[n] / 2 });
    const list = kids.get(id)!;
    const inner = list.reduce((sum, k) => sum + span.get(k)! + GAP.x, -GAP.x);
    let x = left + (span.get(id)! - inner) / 2;
    for (const k of list) {
      put(k, x, n + 1, y + rows[n] + gapY);
      x += span.get(k)! + GAP.x;
    }
  };
  put(root, 0, 0, 0);
  return at;
}

/** Places d'un cadre de cases égales autour d'un centre (w, h), dans le sens des aiguilles d'une montre depuis le haut. */
function slots(n: number, cell: { w: number; h: number }, centre: { w: number; h: number }): { w: number; h: number; at: Place[] } {
  const c0 = Math.max(3, Math.ceil(centre.w / cell.w) + 2);
  const r0 = Math.max(1, Math.ceil(centre.h / cell.h));
  let best = { c: c0, r: r0, cost: Infinity };
  for (let r = r0; r <= r0 + n; r++) {
    const c = Math.max(c0, Math.ceil(n / 2) - r);
    const cost = Math.max((c * cell.w) / 1.3, (r + 2) * cell.h);
    if (cost < best.cost) best = { c, r, cost };
  }
  const { c, r } = best;
  const [x, y] = [((c - 1) / 2) * cell.w, ((r + 1) / 2) * cell.h];
  const row = Array.from({ length: c }, (_, k) => k * cell.w - x);
  const column = Array.from({ length: r }, (_, k) => (k + 1) * cell.h - y);
  return {
    w: c * cell.w, h: (r + 2) * cell.h,
    at: [...row.map((a) => ({ x: a, y: -y })), ...column.map((b) => ({ x, y: b })), ...row.map((a) => ({ x: -a, y })), ...column.map((b) => ({ x: -x, y: -b }))],
  };
}

/**
 * En cadres : chacun au centre de ce qui dépend de lui, les équipements d'abord, les groupes autour. Compact ; chaque cadre
 * garde un passage du côté d'où vient son câble (gate : direction de ce câble).
 */
function asFrames(root: string, kids: Map<string, string[]>, box: Map<string, Box>, gate: Place, plan: Plan): Map<string, Place> {
  type Ring = { ids: string[]; at: Place[] };
  const rings = new Map<string, Ring[]>();
  const measure = (id: string): { w: number; h: number } => {
    let size = { w: box.get(id)!.w, h: box.get(id)!.h };
    const sized = kids.get(id)!.map((k) => ({ k, ...measure(k) }));
    const small = sized.filter((s) => !kids.get(s.k)!.length && !s.k.startsWith('zone '));
    const out: Ring[] = [];
    for (const [list, gap] of [[small, { x: GAP.x, y: plan.gapY - 20 }], [sized.filter((s) => !small.includes(s)), { x: 80, y: 80 }]] as const) {
      if (!list.length) continue;
      const cell = { w: Math.max(...list.map((s) => s.w)) + gap.x, h: Math.max(...list.map((s) => s.h)) + gap.y };
      const ring = slots(list.length + 1, cell, size);
      out.push({ ids: list.map((s) => s.k), at: ring.at });
      size = { w: ring.w, h: ring.h };
    }
    rings.set(id, out);
    return size;
  };
  measure(root);
  const at = new Map<string, Place>();
  const put = (id: string, x: number, y: number, from: Place): void => {
    at.set(id, { x, y });
    for (const { ids, at: free } of rings.get(id)!) {
      const angle = (p: Place) => Math.atan2(p.y, p.x);
      const turn = (p: Place) => ((angle(p) - angle(from)) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
      // La case la plus proche du passage reste libre ; les autres se remplissent à intervalles égaux.
      const rest = [...free].sort((a, b) => turn(a) - turn(b));
      rest.splice(turn(rest[0]) < 2 * Math.PI - turn(rest.at(-1)!) ? 0 : rest.length - 1, 1);
      ids.forEach((k, n) => {
        const q = rest[Math.floor(((n + 0.5) * rest.length) / ids.length)];
        put(k, x + q.x, y + q.y, { x: -q.x, y: -q.y });
      });
    }
  };
  put(root, 0, 0, gate);
  return at;
}

/** Blocs sans lien entre eux, posés en lignes à peu près aussi larges que hautes. */
function shelve(parts: Placed[]): Map<string, Place> {
  const gap = GAP.x * 2;
  const sorted = [...parts].sort((a, b) => b.w * b.h - a.w * a.h);
  const max = Math.max(...parts.map((p) => p.w), Math.sqrt(parts.reduce((sum, p) => sum + (p.w + gap) * (p.h + gap), 0)) * 1.5);
  const at = new Map<string, Place>();
  let [x, y, row] = [0, 0, 0];
  for (const p of sorted) {
    if (x > 0 && x + p.w > max) [x, y, row] = [0, y + row + gap, 0];
    for (const [id, q] of p.at) at.set(id, { x: q.x + x, y: q.y + y });
    x += p.w + gap;
    row = Math.max(row, p.h);
  }
  return at;
}

const UP: Place = { x: 0, y: -1 };
/** Au-delà, les machines d'un équipement se rangent sur plusieurs lignes, en un seul bloc sous lui. */
const ROW = 4;
/** gate : d'où viennent les câbles du dehors. */
function arrange(all: Box[], links: [string, string][], plan: Plan, gate = UP): Placed {
  const ids = new Set(all.map((b) => b.id));
  const groups = new Map<string, Box[]>();
  for (const b of all) if (b.of && ids.has(b.of)) groups.set(b.of, [...(groups.get(b.of) ?? []), b]);
  const blocks = [...groups].filter(([, list]) => list.length > ROW).map(([of, list]) => {
    let id = `zone machines ${of}`;
    while (ids.has(id)) id = `zone _${id}`;
    const [w, h] = [list[0].w + GAP.x, list[0].h + GAP.x];
    const cols = Math.max(ROW, Math.ceil(Math.sqrt(list.length * 2)));
    return { id, of, list, cols, w, h, box: { id, w: cols * w - GAP.x, h: Math.ceil(list.length / cols) * h - GAP.x, root: 0 } };
  });
  if (!blocks.length) return lay(all, links, plan, gate);
  const inBlock = new Set(blocks.flatMap((b) => b.list.map((x) => x.id)));
  const out = lay([...all.filter((b) => !inBlock.has(b.id)), ...blocks.map((b) => b.box)], [...links, ...blocks.map((b): [string, string] => [b.of, b.id])], plan, gate);
  for (const { id, list, cols, w, h, box } of blocks) {
    const c = out.at.get(id)!;
    out.at.delete(id);
    list.forEach((x, i) => out.at.set(x.id, { x: c.x - box.w / 2 + (i % cols) * w + x.w / 2, y: c.y - box.h / 2 + Math.floor(i / cols) * h + x.h / 2 }));
  }
  return out;
}
function lay(boxes: Box[], pairs: [string, string][], plan: Plan, gate: Place): Placed {
  const box = new Map(boxes.map((b) => [b.id, b]));
  const near = new Map<string, string[]>(boxes.map((b) => [b.id, []]));
  for (const [a, b] of pairs) {
    if (a === b || !near.has(a) || !near.has(b) || near.get(a)!.includes(b)) continue;
    near.get(a)!.push(b);
    near.get(b)!.push(a);
  }
  if (plan.rank) for (const [id, list] of near) list.sort((a, b) => plan.rank!(id, a) - plan.rank!(id, b));
  const seen = new Set<string>();
  const parts: Placed[] = [];
  // Un routeur en tête, le plus relié d'abord ; sinon l'équipement le plus relié.
  for (const { id } of [...boxes].sort((a, b) => b.root - a.root || near.get(b.id)!.length - near.get(a.id)!.length)) {
    if (seen.has(id)) continue;
    const { kids } = tree(id, near, seen);
    const part = frame(asTree(id, kids, box, plan.gapY), box);
    if (part.w <= MAX_TREE) {
      parts.push(part);
      continue;
    }
    // Trop large pour un arbre : le plus relié au centre, le reste autour.
    const group = [...kids.keys()];
    const hub = group.reduce((m, x) => (near.get(x)!.length > near.get(m)!.length ? x : m));
    parts.push(frame(asFrames(hub, tree(hub, near, new Set()).kids, box, gate, plan), box));
  }
  return frame(shelve(parts), box);
}

/** Place calculée de chaque équipement. Les équipements d'une même zone restent ensemble. */
export function layout(p: Project, wires: Wire[], plan = NET): Map<string, Place> {
  const out = new Map<string, Place>();
  const all = onBoard(p);
  if (!all.length) return out;
  const boxOf = (d: Device | Host): Box => ({ id: d.id, ...plan.size(d.id), root: root(d.kind), of: 'link' in d ? d.link?.deviceId : undefined });
  const pairs = wires.map((w): [string, string] => [w.a.id, w.b.id]);
  const root = (kind: string) => Number(kind === 'router');
  const inZone = new Map<string, Placed>();
  const outer: Box[] = [];
  const blockOf = new Map<string, string>();
  for (const d of all) {
    if (!d.zone) {
      outer.push(boxOf(d));
      blockOf.set(d.id, d.id);
      continue;
    }
    // Nom du bloc distinct de tout identifiant d'équipement, même celui d'un fichier écrit à la main.
    let block = `zone ${d.zone}`;
    while (all.some((x) => x.id === block)) block = `_${block}`;
    blockOf.set(d.id, block);
    if (inZone.has(block)) continue;
    const members = all.filter((x) => x.zone === d.zone);
    const part = arrange(members.map(boxOf), pairs, plan);
    inZone.set(block, part);
    outer.push({ id: block, w: part.w + 2 * ZONE.pad, h: part.h + 2 * ZONE.pad + ZONE.title, root: Math.max(...members.map((m) => root(m.kind))) });
  }
  const whole = arrange(outer, pairs.map(([a, b]) => [blockOf.get(a)!, blockOf.get(b)!]), plan);
  for (const { id, w, h } of outer) {
    const c = whole.at.get(id)!;
    if (!inZone.has(id)) {
      out.set(id, { x: snap(c.x), y: snap(c.y) });
      continue;
    }
    // Sa place est connue : le passage de ses câbles se tourne vers l'équipement ou la zone d'en face.
    const other = pairs.flatMap(([a, b]) => [[a, b], [b, a]]).find(([a, b]) => blockOf.get(a) === id && blockOf.get(b) !== id);
    const to = other && whole.at.get(blockOf.get(other[1])!)!;
    const members = all.filter((d) => blockOf.get(d.id) === id).map(boxOf);
    const part = to ? arrange(members, pairs, plan, { x: to.x - c.x, y: to.y - c.y }) : inZone.get(id)!;
    for (const [m, q] of part.at) out.set(m, { x: snap(c.x - w / 2 + ZONE.pad + q.x), y: snap(c.y - h / 2 + ZONE.pad + ZONE.title + q.y) });
  }
  return out;
}

type Taken = Place & { w: number; h: number };
/** Place libre la plus proche de near pour un équipement de cette taille, sans toucher à ceux déjà posés. */
export function freeSpot(taken: Iterable<Taken>, near: Place, size: { w: number; h: number } = NODE): Place {
  const all = [...taken];
  const free = ({ x, y }: Place) => all.every((p) => Math.abs(p.x - x) >= (p.w + size.w + GAP.x) / 2 || Math.abs(p.y - y) >= (p.h + size.h + GAP.x) / 2);
  const start = { x: snap(near.x), y: snap(near.y) };
  if (free(start)) return start;
  // Borné : une place illisible (NaN) rendrait toute case « prise », sans fin.
  for (let r = 1; r <= 200; r++) {
    // Carrés de plus en plus grands autour du départ ; sur chacun, la place la plus proche.
    const ring: Place[] = [];
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) === r) ring.push({ x: start.x + snap(i * (size.w / 2 + GAP.x)), y: start.y + snap(j * (size.h + GAP.x)) });
    }
    const spot = ring.filter(free).sort((a, b) => Math.hypot(a.x - start.x, a.y - start.y) - Math.hypot(b.x - start.x, b.y - start.y) || b.y - a.y)[0];
    if (spot) return spot;
  }
  return { x: snap(Math.max(start.x, ...all.map((p) => p.x + p.w / 2).filter(Number.isFinite)) + size.w / 2 + GAP.x), y: start.y };
}

/**
 * Place de chaque équipement : celle du projet, sinon celle déjà trouvée (auto, complété sur place), sinon une place libre
 * près d'un équipement relié. Aucun équipement placé : tout le schéma est organisé.
 */
export function places(p: Project, wires: Wire[], auto: Map<string, Place>, plan = NET): Map<string, Place> {
  const out = new Map<string, Place>();
  const all = onBoard(p);
  for (const d of all) {
    const at = d[plan.key] ?? auto.get(d.id);
    if (at) out.set(d.id, at);
  }
  const missing = all.filter((d) => !out.has(d.id));
  if (missing.length && !out.size) {
    for (const [id, at] of layout(p, wires, plan)) auto.set(id, at);
    return new Map(all.map((d) => [d.id, auto.get(d.id)!]));
  }
  for (const d of missing) {
    const friend = wires.map((w) => (w.a.id === d.id ? w.b.id : w.b.id === d.id ? w.a.id : '')).find((id) => out.has(id));
    const taken = [...out].map(([id, at]) => ({ ...at, ...plan.size(id) }));
    const size = plan.size(d.id);
    const near = friend
      ? { x: out.get(friend)!.x, y: out.get(friend)!.y + (plan.size(friend).h + size.h) / 2 + plan.gapY }
      : { x: taken.reduce((sum, q) => sum + q.x, 0) / taken.length, y: Math.max(...taken.map((q) => q.y)) + size.h + plan.gapY };
    const at = freeSpot(taken, near, size);
    auto.set(d.id, at);
    out.set(d.id, at);
  }
  return out;
}
