import { getModel } from '../../catalog/models';
import type { Device, Place } from '../../model/types';
import { faceBlocks, shortPort } from '../ports';
import { HOST } from './layout';
import type { Wire } from './wires';
import type { Rect } from './zones';

/**
 * Vue « Ports » : géométrie des façades et trajet des câbles. Tout est calculé d'après le modèle de l'équipement et ses
 * câbles, pour que l'écran, la mise en place et l'image exportée posent chaque port au même endroit.
 */
/** Port dessiné, placé par rapport au centre de la façade. row : 0 en haut, 1 en bas ; null : seul rang, d'où un câble sort des deux côtés. */
export type Jack = { key: string; port: string; label: string; x: number; y: number; w: number; h: number; row: 0 | 1 | null; missing: boolean };
export type Face = { w: number; h: number; jacks: Jack[] };
export type Side = 'a' | 'b';

export const FACE = { h: 100, name: 136, pad: 14 };
const JACK = { h: 32, switch: 26, router: 56 };
/** Entre deux colonnes de ports : la largeur d'un câble, qui y passe sans cacher de numéro. */
const GUTTER = 8;
const BLOCK_GAP = 18;

const ifaces = (d: Device): string[] => getModel(d.model)?.interfaces ?? [];
/** Emplacement du port de ce bout : le port lui-même, ou un emplacement « ? » propre au câble si le modèle n'a pas ce port. */
export function jackKey(d: Device, w: Wire, side: Side): string {
  return ifaces(d).includes(w[side].port) ? w[side].port : `? ${side} ${w.id}`;
}
export const isMissing = (d: Device, port: string): boolean => !ifaces(d).includes(port);

/** Façade d'un équipement. Les bouts de câble sans port connu ont leur propre emplacement, à droite. */
export function faceOf(d: Device, wires: Wire[]): Face {
  const lost = wires.flatMap((w) => (['a', 'b'] as const).filter((s) => w[s].id === d.id && isMissing(d, w[s].port)).map((s) => ({ key: jackKey(d, w, s), port: w[s].port })));
  const key = JSON.stringify([d.kind, d.model, lost]);
  let face = drawn.get(key);
  if (!face) {
    if (drawn.size > 1000) drawn.clear();
    drawn.set(key, face = draw(d, lost));
  }
  return face;
}
/** Façades déjà dessinées : deux équipements de même allure ont la même. */
const drawn = new Map<string, Face>();

function draw(d: Device, lost: { key: string; port: string }[]): Face {
  const many = d.kind === 'switch';
  const blocks = faceBlocks(d.model, ifaces(d).map((name) => ({ name }))).map((b) => b.map(({ name }) => ({ key: name, port: name, label: shortPort(d, name), missing: false })));
  if (lost.length) blocks.push(lost.map((x) => ({ ...x, label: '?', missing: true })));
  const jacks: Jack[] = [];
  const w = many ? JACK.switch : JACK.router;
  const rows = many ? 2 : 1;
  let x = FACE.pad + FACE.name;
  blocks.forEach((block) => {
    block.forEach((p, i) => {
      const row = many ? ((i % 2) as 0 | 1) : null;
      jacks.push({ ...p, x: x + Math.floor(i / rows) * (w + GUTTER) + w / 2, y: row === null ? 0 : row ? JACK.h / 2 + 4 : -JACK.h / 2 - 4, w, h: JACK.h, row });
    });
    x += Math.ceil(block.length / rows) * (w + GUTTER) - GUTTER + BLOCK_GAP;
  });
  // Multiple de deux cases de la grille, comme les plaques de l'autre vue.
  const width = Math.ceil((jacks.length ? x - BLOCK_GAP + FACE.pad : FACE.name + 2 * FACE.pad) / 20) * 20;
  return { w: width, h: FACE.h, jacks: jacks.map((j) => ({ ...j, x: j.x - width / 2 })) };
}

/** Machine : pas de façade à ports, son câble arrive au milieu d'un bord. */
export const HOST_FACE: Face = { ...HOST, jacks: [{ key: 'machine', port: '', label: '', x: 0, y: 0, w: 0, h: HOST.h, row: null, missing: false }] };

/* ---------- Trajet d'un câble ---------- */

export type Plugged = { at: Place; face: Face; jack: Jack };
/** stubs : partie posée sur chaque façade, du port au bord, par rapport à son centre ; body : entre les deux ; mid : milieu, pour une étiquette. */
export type Patch = { stubs: Record<Side, string>; body: string; mid: Place; dots: Place[] };

export const rectOf = (at: Place, f: { w: number; h: number }): Rect => ({ l: at.x - f.w / 2, t: at.y - f.h / 2, r: at.x + f.w / 2, b: at.y + f.h / 2 });

/** Du port au bord de la façade, côté out (-1 en haut, 1 en bas). Port de l'autre rang : par l'intervalle entre deux colonnes. */
function exit({ at, face, jack }: Plugged, out: -1 | 1): Place[] {
  const [x, y, edge] = [at.x + jack.x, at.y + jack.y, at.y + (out * face.h) / 2];
  if (jack.row === null || (jack.row ? 1 : -1) === out) return [{ x, y: y + (out * jack.h) / 2 }, { x, y: edge }];
  const gutter = x + (jack.w + GUTTER) / 2;
  return [{ x: x + jack.w / 2, y }, { x: gutter, y }, { x: gutter, y: edge }];
}

/** Ligne brisée aux coins arrondis, par rapport à ce point. */
function bend(points: Place[], o: Place): string {
  const [first, ...rest] = points.map((p) => ({ x: p.x - o.x, y: p.y - o.y }));
  return `M${first.x} ${first.y}` + rest.map((p, i) => {
    const next = rest[i + 1];
    if (!next) return `L${p.x} ${p.y}`;
    const dy = Math.sign(next.y - p.y) * 6;
    return `Q${p.x} ${p.y} ${p.x} ${p.y + dy}`;
  }).join('');
}

type Curve = [Place, Place, Place, Place];
const point = ([a, b, c, d]: Curve, t: number): Place => {
  const u = 1 - t;
  const mix = (k: 'x' | 'y') => u ** 3 * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t ** 3 * d[k];
  return { x: mix('x'), y: mix('y') };
};

/** Courbe qui quitte et rejoint les façades à la verticale. */
function curve(p: Place, sp: number, q: Place, sq: number): Curve {
  const [dx, dy] = [Math.abs(q.x - p.x), Math.abs(q.y - p.y)];
  const reach = sp === sq ? 36 + Math.min(130, dx * 0.12) : Math.max(28, Math.min(dy * 0.5, 220));
  return [p, { x: p.x, y: p.y + sp * reach }, { x: q.x, y: q.y + sq * reach }, q];
}

/** Façades que ce trajet passe dessous. */
function hits(path: Curve[], walls: Rect[]): Rect[] {
  if (!walls.length) return [];
  const points = path.flatMap((c) => Array.from({ length: 15 }, (_, i) => point(c, (i + 1) / 16)));
  return walls.filter((w) => points.some(({ x, y }) => x > w.l - 4 && x < w.r + 4 && y > w.t - 4 && y < w.b + 4));
}

/** Trajet de port à port. walls : les autres façades, que le câble contourne quand un côté est libre. */
export function patch(a: Plugged, b: Plugged, walls: Rect[]): Patch {
  const [ra, rb] = [rectOf(a.at, a.face), rectOf(b.at, b.face)];
  let [sa, sb]: (-1 | 1)[] = [1, -1];
  if (rb.b <= ra.t) [sa, sb] = [-1, 1];
  else if (rb.t < ra.b) {
    // Côte à côte : les deux bouts sortent du même côté, celui d'un de leurs ports.
    const own = ({ jack }: Plugged) => (jack.row === null ? 0 : jack.row ? 1 : -1);
    sa = sb = own(a) || own(b) || -1;
  }
  const [ea, eb] = [exit(a, sa), exit(b, sb)];
  const [p, q] = [ea.at(-1)!, eb.at(-1)!];
  let best: Curve[] = [curve(p, sa, q, sb)];
  const near = walls.filter((w) => w.b > Math.min(p.y, q.y) - 170 && w.t < Math.max(p.y, q.y) + 170);
  let under = hits(best, near);
  // Contour par la gauche ou la droite de ce qui gêne ; gardé seulement s'il passe sous moins de façades.
  if (under.length && sa !== sb) {
    const wall: Rect = { l: Math.min(...under.map((w) => w.l)), r: Math.max(...under.map((w) => w.r)), t: Math.min(...under.map((w) => w.t)), b: Math.max(...under.map((w) => w.b)) };
    const tries = [wall.l - 26, wall.r + 26].map((x) => {
      const [m, n] = sa === 1 ? [{ x, y: wall.t }, { x, y: wall.b }] : [{ x, y: wall.b }, { x, y: wall.t }];
      const path: Curve[] = [curve(p, sa, m, -sa), [m, m, n, n], curve(n, sa, q, sb)];
      return { path, under: hits(path, near), far: Math.abs(x - p.x) + Math.abs(x - q.x) };
    }).sort((u, v) => u.under.length - v.under.length || u.far - v.far);
    if (tries[0].under.length < under.length) [best, under] = [tries[0].path, tries[0].under];
  }
  const body = `M${p.x} ${p.y}` + best.map(([, c1, c2, end]) => `C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${end.x} ${end.y}`).join('');
  return { stubs: { a: bend(ea, a.at), b: bend(eb, b.at) }, body, mid: point(best[Math.floor(best.length / 2)], 0.5), dots: best.flatMap((c) => Array.from({ length: 25 }, (_, i) => point(c, i / 24))) };
}
