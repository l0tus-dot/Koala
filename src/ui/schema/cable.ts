import type { Place, Project } from '../../model/types';
import { strandOf } from '../fibres';
import { NODE } from './layout';
import { shownVlans, type Wire } from './wires';

/** Tracé d'un câble, le même à l'écran (CableEdge) et dans l'image exportée (export-image). */
export type Label = { x: number; y: number; anchor: 'start' | 'middle' | 'end' };
/** side : câble en bord de faisceau vertical, son étiquette se met à côté (-1 à gauche, 1 à droite) et non dessus. */
export type Run = { from: Place; to: Place; normal: Place; mid: Label; side: -1 | 0 | 1; ports: [Label, Label]; free: number; steep: boolean; /** Partie visible entre les deux équipements, mesurée depuis from. */ span: [number, number] };

/** Droite de centre à centre. Câbles parallèles : écartés, sans sortir des équipements. size : celle de ce qui est en b. */
export function run(a: Place, b: Place, index: number, count: number, size = NODE): Run {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  const normal = { x: -u.y, y: u.x };
  const steep = Math.abs(u.y) * NODE.w > Math.abs(u.x) * NODE.h;
  const gap = Math.min(steep ? 46 : 22, (steep ? NODE.w - 30 : NODE.h - 16) / Math.max(1, count - 1));
  const shift = (index - (count - 1) / 2) * gap;
  const from = { x: a.x + normal.x * shift, y: a.y + normal.y * shift };
  const to = { x: b.x + normal.x * shift, y: b.y + normal.y * shift };
  /** Longueur cachée sous un équipement, du centre décalé jusqu'à son bord dans la direction du câble. */
  const hidden = (s: number, box = NODE) => Math.min(
    u.x ? (box.w / 2 - Math.sign(u.x) * s * normal.x * shift) / Math.abs(u.x) : Infinity,
    u.y ? (box.h / 2 - Math.sign(u.y) * s * normal.y * shift) / Math.abs(u.y) : Infinity,
  );
  // Deux équipements au même endroit : rien n'est caché qui se mesure, le câble est un point.
  const [start, end] = Number.isFinite(hidden(1)) ? [hidden(1), length - hidden(-1, size)] : [length / 2, length / 2];
  const free = Math.max(0, end - start);
  const at = (t: number): Place => ({ x: from.x + u.x * t, y: from.y + u.y * t });
  // Parallèles : étiquettes l'une sous l'autre plutôt que côte à côte.
  const middle = at((start + end) / 2 + (steep ? (index - (count - 1) / 2) * 20 : 0));
  const port = (t: number, dir: number): Label => {
    const p = at(t);
    return steep ? { x: p.x + 8, y: p.y + (u.y * dir > 0 ? 8 : 0), anchor: 'start' } : { x: p.x, y: p.y - 7, anchor: u.x * dir > 0 ? 'start' : 'end' };
  };
  const edge = steep && count > 1 && (index === 0 || index === count - 1);
  const side = edge ? (Math.sign(normal.x * shift) as -1 | 1) : 0;
  return { from, to, normal, mid: { ...middle, anchor: 'middle' }, side, ports: [port(start + 10, 1), port(end - 10, -1)], free, steep, span: [start, end] };
}

export const line = (r: Run, side = 0): string =>
  `M${r.from.x + r.normal.x * side} ${r.from.y + r.normal.y * side}L${r.to.x + r.normal.x * side} ${r.to.y + r.normal.y * side}`;

/** L'étiquette tient entre les deux équipements sans les toucher. */
export const fits = (r: Run, text: string, charWidth = 6.6): boolean => {
  const length = Math.hypot(r.to.x - r.from.x, r.to.y - r.from.y) || 1;
  return (Math.abs(r.to.x - r.from.x) * (text.length * charWidth) + Math.abs(r.to.y - r.from.y) * 18) / length + 12 <= r.free;
};

/** Milieu de l'étiquette d'un câble, large de width ; à droite, elle laisse la place des noms de ports. */
export const labelAt = (r: Run, width: number): Place => ({ x: r.mid.x + r.side * (width / 2 + (r.side > 0 ? 44 : 10)), y: r.mid.y });

/** Brins d'un trunk ou d'un port d'accès : couleur de chaque VLAN et écart à l'axe. Quatre au plus, l'étiquette dit le reste. */
export function strands(w: Wire, p: Project): { color: string; side: number }[] {
  const ids = shownVlans(w).slice(0, 4);
  return ids.map((v, i) => ({ color: strandOf(p.vlans, v) ?? 'var(--muted)', side: (i - (ids.length - 1) / 2) * 2.6 }));
}
