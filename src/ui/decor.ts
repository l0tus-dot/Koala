/**
 * Dessins des décorations (paramètre « Décorations ») : des tracés calculés, sans image ni bibliothèque.
 * Les couleurs et le relief viennent de Decor.svelte, donc du thème.
 */
export const DECORS = [
  { value: 'wood', label: 'Bois et collines', note: 'Cernes d’un tronc dans le fond, collines au pied du menu.' },
  { value: 'leaves', label: 'Feuillage', note: 'De grandes feuilles gravées dans le fond.' },
  { value: 'undergrowth', label: 'Feuillage et sous-bois', note: 'Le feuillage, et de petites plantes au pied du menu.' },
  { value: 'wave', label: 'Filet d’eau', note: 'Une petite onde à côté du titre, rien d’autre.' },
  { value: 'none', label: 'Aucune', note: 'Koala tout simple.' },
] as const;
export type DecorSet = (typeof DECORS)[number]['value'];
/** page : fond de la zone de travail ; rail : pied du menu ; hero : panneau vert de l'accueil ; title : à côté du titre. */
export type DecorZone = 'page' | 'rail' | 'hero' | 'title';

/** c : classe de style (Decor.svelte) ; w : épaisseur du trait. */
type Path = { d: string; c: string; w?: number };
/** share : part de la largeur de la zone occupée par le dessin. */
export type Motif = { w: number; h: number; share: number; fade?: boolean; groups: { c?: string; paths: Path[] }[] };

type Point = [number, number];
type Curve = [Point, Point, Point, Point];
const n = (v: number) => String(Math.round(v * 10) / 10);
const at = (...points: Point[]) => points.map(([x, y]) => `${n(x)} ${n(y)}`).join(' ');

/** Feuille posée en (x, y), longueur l, demi-largeur w, courbée de bend. */
function leaf(x: number, y: number, angle: number, l: number, w: number, bend: number) {
  const cos = Math.cos(angle), sin = Math.sin(angle), b = bend * l;
  const p = (a: number, c: number): Point => [x + a * cos - c * sin, y + a * sin + c * cos];
  const side = (s: number): [Point, Point] => [p(l * 0.14, s * w + b * 0.5), p(l * 0.66, s * w * 0.95 + b)];
  const [a1, a2] = side(-1), [b1, b2] = side(1);
  return {
    outline: `M${at(p(0, 0))}C${at(a1, a2, p(l, 0))}C${at(b2, b1, p(0, 0))}Z`,
    rib: `M${at(p(0, 0))}Q${at(p(l * 0.5, b), p(l * 0.94, 0))}`,
  };
}

type Sprig = { count: number; l: number; w: number; from: number; open: number; shrink: number; bend: number };
/** Rameau : feuilles en alternance le long d'une courbe, plus petites vers la pointe. */
function sprig([a, b, c, d]: Curve, o: Sprig) {
  const on = (t: number) => {
    const u = 1 - t;
    const pos = (i: 0 | 1) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i];
    const dir = (i: 0 | 1) => u * u * (b[i] - a[i]) + 2 * u * t * (c[i] - b[i]) + t * t * (d[i] - c[i]);
    return { x: pos(0), y: pos(1), angle: Math.atan2(dir(1), dir(0)) };
  };
  const leaves = Array.from({ length: o.count }, (_, i) => {
    const t = o.from + ((0.97 - o.from) * i) / o.count, side = i % 2 ? 1 : -1, k = 1 - o.shrink * t, p = on(t);
    return leaf(p.x, p.y, p.angle + (side * (o.open - 14 * t) * Math.PI) / 180, o.l * k, o.w * k, -side * o.bend);
  });
  const tip = on(1);
  leaves.push(leaf(tip.x, tip.y, tip.angle, o.l * (1 - o.shrink), o.w * (1 - o.shrink), 0.05));
  return { stem: `M${at(a)}C${at(b, c, d)}`, leaves };
}

/** Boucle fermée irrégulière : rayon r, déformée par des ondes lentes. */
function loop(cx: number, cy: number, r: number, wobble: number, phase: number, stretch = 1): string {
  const points = Array.from({ length: 72 }, (_, i): Point => {
    const a = (i / 72) * 2 * Math.PI;
    const k = r * (1 + wobble * (0.5 * Math.sin(2 * a + phase) + 0.32 * Math.sin(3 * a - phase * 1.7) + 0.18 * Math.sin(5 * a + phase * 2.3)));
    return [cx + Math.cos(a) * k * stretch, cy + Math.sin(a) * k];
  });
  return `M${at(points[0])}L${at(...points.slice(1))}Z`;
}

/** Grandes feuilles gravées, décalées de (dx, dy) pour n'en montrer qu'un coin. */
function engraved(w: number, h: number, share: number, dx = 0, dy = 0): Motif {
  const move = (c: Curve) => c.map(([x, y]) => [x + dx, y + dy]) as Curve;
  const branches = [
    sprig(move([[700, 640], [520, 520], [420, 300], [130, 190]]), { count: 9, l: 250, w: 44, from: 0.02, open: 46, shrink: 0.35, bend: 0.17 }),
    sprig(move([[760, 330], [640, 260], [560, 170], [470, 30]]), { count: 5, l: 170, w: 32, from: 0.1, open: 46, shrink: 0.35, bend: 0.16 }),
  ];
  return {
    w, h, share, fade: true,
    groups: branches.flatMap((b) => [
      { paths: [{ d: b.stem, c: 'line', w: 3 }] },
      ...b.leaves.map((l) => ({ c: 'raised', paths: [{ d: l.outline, c: 'ground' }, { d: l.rib, c: 'line', w: 1.4 }] })),
    ]),
  };
}

/** Cernes d'un tronc, son cœur en bas à droite. */
function rings(): Motif {
  const paths: Path[] = [];
  for (let r = 23, i = 0; r < 460; i++) {
    paths.push({ d: loop(520, 430, r, 0.1, 0.7 + r * 0.0012, 1.1), c: 'line', w: i % 4 === 0 ? 2 : 1 });
    r += 460 * (0.028 + 0.0022 * ((i * 37) % 10));
  }
  return { w: 600, h: 480, share: 0.6, fade: true, groups: [{ c: 'glint', paths }] };
}

/** Sol ondulé passant par des hauteurs (0 à 1) également réparties ; jamais sous le bas du dessin. */
function ground(w: number, h: number, heights: number[]) {
  const last = heights.length - 1, point = (i: number) => heights[Math.max(0, Math.min(last, i))];
  const y = (x: number) => {
    const t = (x / w) * last, i = Math.min(last - 1, Math.floor(t)), k = t - i;
    const [a, b, c, d] = [point(i - 1), point(i), point(i + 1), point(i + 2)];
    return h - h * Math.max(0, 0.5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k * k * k));
  };
  const top = Array.from({ length: Math.ceil(w / 4) + 1 }, (_, i): Point => [Math.min(w, i * 4), y(Math.min(w, i * 4))]);
  return { y, d: `M${at([0, h])}L${at(...top, [w, h])}Z` };
}

/** Collines superposées, de la plus lointaine à la plus proche, et un astre bas. */
const hills = (w: number, h: number, share: number, [sx, sy, sr]: [number, number, number], layers: number[][]): Motif => ({
  w, h, share,
  groups: [{ paths: [{ d: loop(sx, sy, sr, 0, 0), c: 'star' }] },
    ...layers.map((l, i) => ({ c: 'layer', paths: [{ d: ground(w, h, l).d, c: `far${i}` }] }))],
});

/** Petites plantes en trois épaisseurs ; grow : de plus en plus hautes vers la droite. */
function undergrowth(w: number, h: number, share: number, size: number, grow: boolean): Motif {
  const layer = (heights: number[], s: number, seed: number, i: number) => {
    const soil = ground(w, h, heights), d = [soil.d], stems: string[] = [];
    for (let x = s * (grow ? 0.45 : 0.2), j = seed; x < w; x += s * 0.95, j++) {
      const k = grow ? 0.35 + (0.75 * x) / w : 1, up = s * k * (0.85 + (((j * 37) % 11) / 11) * 0.7);
      const lean = (((j * 53) % 13) / 13 - 0.5) * s * 0.7, b = soil.y(x) + 8;
      const plant = sprig([[x, b], [x, b - up * 0.4], [x + lean * 0.4, b - up * 0.7], [x + lean, b - up]],
        { count: 7, l: s * k * 0.62, w: s * k * 0.15, from: 0.1, open: 50, shrink: 0.45, bend: 0.14 });
      stems.push(plant.stem);
      d.push(...plant.leaves.map((l) => l.outline));
    }
    return { c: 'layer', paths: [{ d: d.join(''), c: `plant${i}` }, { d: stems.join(''), c: `plant${i} stem`, w: 2 }] };
  };
  return {
    w, h, share,
    groups: [layer([0.02, 0.1, 0.24, 0.42], size * 1.2, 3, 0), layer([0, 0.04, 0.1, 0.24], size, 8, 1), layer([0, 0, 0.03, 0.08], size * 0.8, 1, 2)],
  };
}

const TITLE = { w: 120, h: 22, share: 1 };
function sprigLine(): Motif {
  const leaves = [0, 1, 2].map((i) => leaf(86 + i * 10, 11.5 - i * 0.2, i % 2 ? 0.56 : -0.56, 9 - i * 0.7, 2.5, 0.1));
  leaves.push(leaf(110, 11, -0.07, 8, 2.2, 0.05));
  return { ...TITLE, groups: [{ paths: [{ d: 'M1 12C36 14 72 9 110 11', c: 'thread', w: 1 }, { d: leaves.map((l) => l.outline).join(''), c: 'bud' }] }] };
}
function waveLine(): Motif {
  const points = Array.from({ length: 60 }, (_, i): Point => [1 + i * 2, 11 + Math.sin((1 + i * 2) / 5.2) * 3.4 * Math.max(0, 1 - (1 + i * 2) / 102)]);
  return { ...TITLE, fade: true, groups: [{ paths: [{ d: `M${at(points[0])}L${at(...points.slice(1))}`, c: 'thread', w: 1.5 }] }] };
}

const leavesPage = () => engraved(720, 620, 0.62);
const MOTIFS: Record<DecorSet, Partial<Record<DecorZone, () => Motif>>> = {
  wood: {
    page: rings, title: waveLine,
    rail: () => hills(256, 150, 1, [188, 45, 17], [[0.3, 0.52, 0.42, 0.66, 0.5], [0.34, 0.24, 0.4, 0.3, 0.42], [0.1, 0.2, 0.12, 0.2, 0.14]]),
    hero: () => hills(330, 210, 0.53, [229, 72, 27], [[0, 0.14, 0.5, 0.46, 0.66], [0, 0, 0.2, 0.42, 0.34], [0, 0, 0.03, 0.14, 0.24]]),
  },
  leaves: { page: leavesPage, title: sprigLine, hero: () => engraved(300, 215, 0.48, -400, -405) },
  undergrowth: {
    page: leavesPage, title: sprigLine,
    rail: () => undergrowth(256, 92, 1, 34, false), hero: () => undergrowth(230, 130, 0.37, 46, true),
  },
  wave: { title: waveLine },
  none: {},
};

/** Dessin d'une zone ; null : rien à cet endroit pour ce choix. */
export const motif = (set: DecorSet, zone: DecorZone): Motif | null => MOTIFS[set][zone]?.() ?? null;
