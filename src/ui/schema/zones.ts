import type { Place, Project } from '../../model/types';
import { labelAt, type Run } from './cable';
import { onBoard, ZONE } from './layout';

/**
 * Cadres des zones, et place des textes qui se disputent le vide entre les équipements : noms des zones et étiquettes des
 * câbles. Calculés ensemble, pour l'écran comme pour l'image exportée. L'ordre des calques, lui, est dans SchemaCanvas.
 */
export type Rect = { l: number; t: number; r: number; b: number };
export type Frame = Rect & { id: string; name: string; ids: string[] };
/** Niveau de détail, selon le zoom. */
export type Lod = 'near' | 'mid' | 'far';
/** Taille du nom d'une zone : il grandit quand le dessin rétrécit. */
export const NAME: Record<Lod, { font: number; h: number; pad: number }> = { near: { font: 15, h: 26, pad: 10 }, mid: { font: 28, h: 42, pad: 14 }, far: { font: 60, h: 80, pad: 22 } };
const TAG_H = 18;

const meets = (a: Rect, b: Rect, gap = 0): boolean => a.l < b.r + gap && b.l < a.r + gap && a.t < b.b + gap && b.t < a.b + gap;
const around = ({ x, y }: Place, w: number, h: number): Rect => ({ l: x - w / 2, t: y - h / 2, r: x + w / 2, b: y + h / 2 });

/** Cadre de chaque zone, autour des équipements qu'elle contient ; une zone sans équipement placé n'en a pas. */
export function zoneFrames(p: Project, boxOf: (id: string) => Rect | undefined): Frame[] {
  if (!p.zones?.length) return [];
  const members = new Map(p.zones.map((z) => [z.id, [] as { id: string; box: Rect }[]]));
  for (const d of onBoard(p)) {
    const list = d.zone === undefined ? undefined : members.get(d.zone);
    const box = list && boxOf(d.id);
    if (box) list.push({ id: d.id, box });
  }
  return p.zones.flatMap((z) => {
    const inside = members.get(z.id)!;
    if (!inside.length) return [];
    const side = (k: keyof Rect, pick: (...n: number[]) => number) => pick(...inside.map(({ box }) => box[k]));
    return [{ id: z.id, name: z.name, ids: inside.map((x) => x.id), l: side('l', Math.min) - ZONE.pad, t: side('t', Math.min) - ZONE.pad - ZONE.title, r: side('r', Math.max) + ZONE.pad, b: side('b', Math.max) + ZONE.pad }];
  });
}

/**
 * Nom de chaque zone, posé sur son contour : en haut à gauche, sinon au premier endroit du bord qui ne cache ni équipement,
 * ni autre nom, ni étiquette, ni câble. Rien de libre : l'endroit qui gêne le moins.
 */
export function placeNames(frames: Frame[], lod: Lod, width: (name: string) => number, busy: { plates: Rect[]; tags: Rect[]; cables: Place[][] }, before?: Map<string, Place>): Map<string, Rect> {
  const { h, pad } = NAME[lod];
  const out = new Map<string, Rect>();
  for (const f of frames) {
    const w = Math.min(width(f.name || 'Zone sans nom') + 2 * pad, Math.max(f.r - f.l, 360));
    const reach = { l: f.l - 20, t: f.t - 2 * h, r: Math.max(f.r, f.l + w) + 40, b: Math.max(f.t + 2 * h, f.b + h) };
    const near = busy.cables.flatMap((c) => (meets(boxOf(c), reach, 1) ? c : [])).filter((q) => q.x > reach.l && q.x < reach.r && (Math.abs(q.y - f.t) < 2 * h || Math.abs(q.y - f.b) < h));
    let best: { at: Rect; cost: number } | undefined;
    const last = Math.max(f.l + 14, f.r - 14 - w);
    // 20 px entre deux essais ; une zone immense en garde 150 par bord.
    const stride = Math.max(20, (last - f.l - 14) / 150);
    [f.t, f.b, f.t - h / 2 - 4].forEach((y, row) => {
      // Ce qui croise cette ligne, une fois pour tous les essais.
      const band = { l: -Infinity, t: y - h / 2, r: Infinity, b: y + h / 2 };
      const inBand = (gap: number) => (q: Rect) => meets(band, q, gap);
      const [plates, names, tags] = [busy.plates.filter(inBand(2)), [...out.values()].filter(inBand(4)), busy.tags.filter(inBand(2))];
      const line = near.filter((q) => q.y > band.t - 2 && q.y < band.b + 2);
      const count = (list: Rect[], at: Rect, gap: number) => list.reduce((n, q) => n + Number(meets(at, q, gap)), 0);
      for (let x = f.l + 14, step = 0; x <= last; x = x < last ? Math.min(last, x + stride) : Infinity, step++) {
        const at = { l: x, t: y - h / 2, r: x + w, b: y + h / 2 };
        // Les étiquettes peuvent encore glisser le long de leur câble : les éviter compte moins.
        // Le coût monte d'un essai à l'autre : même sans rien gêner, plus aucun ne serait meilleur.
        if (best && row * 3 + step * 0.05 - 2 >= best.cost) break;
        const cost = 100 * count(plates, at, 2) + 100 * count(names, at, 4) + 4 * count(tags, at, 2) + 10 * Number(line.some((q) => q.x > at.l - 9 && q.x < at.r + 9)) + row * 3 + step * 0.05;
        // La place d'avant, relative au cadre, garde l'avantage : un nom ne saute pas d'un coin à l'autre pendant un glisser.
        const was = before?.get(f.id);
        const kept = was && Math.abs(was.x - (x - f.l)) < 1 && Math.abs(was.y - (at.t - f.t)) < 1 ? 2 : 0;
        if (!best || cost - kept < best.cost) best = { at, cost: cost - kept };
      }
    });
    out.set(f.id, best!.at);
  }
  return out;
}

const boxes = new WeakMap<Place[], Rect>();
/** Cadre des points d'un câble. */
function boxOf(points: Place[]): Rect {
  let box = boxes.get(points);
  if (!box) {
    box = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
    for (const { x, y } of points) {
      if (x < box.l) box.l = x;
      if (x > box.r) box.r = x;
      if (y < box.t) box.t = y;
      if (y > box.b) box.b = y;
    }
    boxes.set(points, box);
  }
  return box;
}

const CELL = 200;
/** Obstacles rangés par carreau du dessin : une étiquette n'est comparée qu'à ceux d'à côté. */
class Walls {
  #cells = new Map<string, Rect[]>();
  /** Carreaux que touche ce cadre ; aucun pour une place illisible (NaN). */
  *#under({ l, t, r, b }: Rect): Generator<string> {
    const [x, y] = [Math.floor(l / CELL), Math.floor(t / CELL)];
    for (let i = 0; i <= Math.floor(r / CELL) - x; i++) for (let j = 0; j <= Math.floor(b / CELL) - y; j++) yield `${x + i} ${y + j}`;
  }
  add(r: Rect): void {
    for (const k of this.#under(r)) {
      const list = this.#cells.get(k);
      if (list) list.push(r);
      else this.#cells.set(k, [r]);
    }
  }
  /** Un obstacle à moins de gap de ce cadre. */
  hit(box: Rect, gap: number): boolean {
    for (const k of this.#under({ l: box.l - gap, t: box.t - gap, r: box.r + gap, b: box.b + gap })) if (this.#cells.get(k)?.some((w) => meets(box, w, gap))) return true;
    return false;
  }
}

export type Tag = { id: string; run: Run; width: number };
export const tagRect = (at: Place, width: number): Rect => around(at, width, TAG_H);

/** Place de chaque nom par rapport au coin de son cadre : ce que placeNames garde d'une fois sur l'autre. */
export const offsets = (frames: Frame[], names: Map<string, Rect>): Map<string, Place> =>
  new Map(frames.flatMap((f) => { const q = names.get(f.id); return q ? [[f.id, { x: q.l - f.l, y: q.t - f.t }]] : []; }));

/** Étiquette de chaque câble : au milieu, sinon plus loin le long du câble, sinon à côté, là où elle ne touche ni nom de zone ni autre étiquette. */
export function placeTags(tags: Tag[], names: Iterable<Rect>): Map<string, Place> {
  const walls = new Walls();
  for (const r of names) walls.add(r);
  const out = new Map<string, Place>();
  for (const { id, run: r, width } of tags) {
    const home = labelAt(r, width);
    const length = Math.hypot(r.to.x - r.from.x, r.to.y - r.from.y) || 1;
    const u = { x: (r.to.x - r.from.x) / length, y: (r.to.y - r.from.y) / length };
    const room = Math.max(0, (r.free - Math.abs(u.x) * width - Math.abs(u.y) * TAG_H) / 2 - 3);
    const slide = [0];
    for (let d = 4; d < room; d += 4) slide.push(d, -d);
    if (room) slide.push(room, -room);
    const free = (at: Place) => !walls.hit(tagRect(at, width), 2);
    /** Première place libre le long du câble, de ce côté : calculée au fur et à mesure, pas toutes d'avance. */
    const first = (side: number): Place | undefined => {
      for (const d of slide) {
        const at = { x: home.x + u.x * d + side * (width / 2 + 14), y: home.y + u.y * d };
        if (free(at)) return at;
      }
    };
    const at = first(0) ?? (r.steep ? (first(1) ?? first(-1)) : undefined) ?? home;
    out.set(id, at);
    walls.add(tagRect(at, width));
  }
  return out;
}

/** Points le long d'un câble droit, assez serrés pour qu'un nom de zone ne passe pas entre deux. */
export function dots(run: Run): Place[] {
  let points = lines.get(run);
  if (!points) lines.set(run, points = along(run));
  return points;
}
const lines = new WeakMap<Run, Place[]>();

function along({ from, to }: Run): Place[] {
  // Un point tous les 14 px, 200 au plus : au-delà, le câble est bien plus long que l'écran.
  const n = Math.min(200, Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 14)));
  return Array.from({ length: n + 1 }, (_, i) => ({ x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n }));
}
