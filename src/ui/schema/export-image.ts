import type { Place, Project } from '../../model/types';
import { deviceName, hostName, modelName } from '../devices';
import { fiberOf } from '../fibres';
import { facePorts } from '../ports';
import { FACE, faceOf, HOST_FACE, jackKey, patch, rectOf } from './face';
import { fits, line, run, strands } from './cable';
import { HOST, LONG, NODE, onBoard } from './layout';
import { featureLine, schema, type View } from './schema.svelte';
import { touches, wireText, type Wire } from './wires';
import { dots, NAME, placeNames, placeTags, tagRect, zoneFrames, type Rect } from './zones';

/**
 * Schéma entier en image. Dessiné depuis les données, pas copié de l'écran : tout y est, à pleine taille, sans ce qui est
 * choisi, filtré ou survolé. Couleurs du thème affiché, sans fichier ni police à charger.
 */
const PAD = 60;
const FONT = `system-ui, 'Segoe UI', Roboto, sans-serif`;
// Caractères interdits en XML retirés : un seul rendrait l'image illisible.
const esc = (s: string): string => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff\p{Cs}]/gu, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Coupe un texte trop long. */
function clip(text: string, max: number, width: (s: string) => number): string {
  if (width(text) <= max) return text;
  return `${text.slice(0, longest(text, (n) => width(`${text.slice(0, n)}…`) <= max))}…`;
}

/** Plus grand n (au moins 1) pour lequel fits(n) : par dichotomie, une vingtaine de mesures même pour un très long texte. */
function longest(text: string, fits: (n: number) => boolean): number {
  let [lo, hi] = [1, text.length];
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(mid)) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** Début du texte qui tient sur une ligne, coupé de préférence après un tiret ou une espace. */
function breakAt(text: string, max: number, width: (s: string) => number): string {
  const n = longest(text, (k) => width(text.slice(0, k)) <= max);
  if (n === text.length) return text;
  const cut = Math.max(text.lastIndexOf('-', n - 1), text.lastIndexOf(' ', n - 1)) + 1;
  return text.slice(0, cut || n);
}

/** Largeur d'un texte en pixels. */
export type Measure = (text: string, size: number, weight: number) => number;

/** color : valeur d'une couleur du thème (« --text », ou « var(--fiber-1) »). */
export function schemaSvg(whole: Project, all: Wire[], at: Map<string, Place>, color: (name: string) => string, measure: Measure, view: View = 'net'): { svg: string; width: number; height: number } {
  // Seulement ce qui a une place : un équipement sans place (ou un câble vers lui) ne casse pas l'image.
  const p = { ...whole, devices: whole.devices.filter((d) => at.has(d.id)), hosts: (whole.hosts ?? []).filter((h) => at.has(h.id)) };
  const machines = new Set(p.hosts.map((h) => h.id));
  const wires = all.filter((w) => at.has(w.a.id) && at.has(w.b.id));
  const c = (name: string) => esc(color(name));
  const text = (x: number, y: number, s: string, size: number, o: { fill?: string; weight?: number; anchor?: string; halo?: boolean } = {}) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${o.weight ?? 400}" text-anchor="${o.anchor ?? 'start'}" fill="${o.fill ?? c('--text')}"${o.halo ? ` stroke="${c('--bg')}" stroke-width="5" stroke-linejoin="round" paint-order="stroke"` : ''}>${esc(s)}</text>`;
  const path = (d: string, stroke: string, width: number, more = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}"${more}/>`;

  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  const cover = (x: number, y: number, w: number, h: number) => { [l, t, r, b] = [Math.min(l, x), Math.min(t, y), Math.max(r, x + w), Math.max(b, y + h)]; };
  const faces = new Map(view === 'ports' ? p.devices.map((d) => [d.id, faceOf(d, wires.filter((w) => touches(w, d.id)))]) : []);
  const rect = (id: string) => rectOf(at.get(id)!, machines.has(id) ? HOST : faces.get(id) ?? NODE);
  for (const id of at.keys()) { const q = rect(id); cover(q.l, q.t, q.r - q.l, q.b - q.t); }

  const frames = zoneFrames(p, rect);
  const zones = frames.map(({ l: x, t: y, r: x2, b: y2 }) => {
    cover(x, y, x2 - x, y2 - y);
    return `<rect x="${x + 1}" y="${y + 1}" width="${x2 - x - 2}" height="${y2 - y - 2}" rx="12" fill="${c('--accent')}" fill-opacity="0.06" stroke="${c('--accent')}" stroke-width="2"/>`;
  });
  /** Mêmes places qu'à l'écran vu de près ; dessinés en dernier, au-dessus de tout. */
  const titles = (tags: Rect[], lines: Place[][]) => {
    const { font, h, pad } = NAME.near;
    const names = placeNames(frames, 'near', (s) => measure(s, font, 600) + 4, { plates: onBoard(p).map((d) => rect(d.id)), tags, cables: lines });
    const svg = frames.map(({ id, name }) => {
      const q = names.get(id)!;
      cover(q.l, q.t, q.r - q.l, h);
      return `<rect x="${q.l + 1}" y="${q.t + 1}" width="${q.r - q.l - 2}" height="${h - 2}" rx="6" fill="${c('--surface')}" stroke="${c('--accent')}" stroke-width="2"/>`
        + text(q.l + pad, q.t + h / 2 + 5, clip(name, q.r - q.l - 2 * pad, (s) => measure(s, font, 600)), font, { weight: 600, fill: c('--accent') });
    });
    return { names, svg };
  };
  let titled: ReturnType<typeof titles>;

  const pairs = new Map<string, Wire[]>();
  for (const w of wires) {
    const key = JSON.stringify([w.a.id, w.b.id]);
    pairs.set(key, [...(pairs.get(key) ?? []), w]);
  }
  const cables: string[] = [];
  const labels: string[] = [];
  /** Vue « Ports » : mêmes trajets et mêmes façades qu'à l'écran. Les bouts de câble se posent par-dessus les façades. */
  const strand = (w: Wire, d: string): string => {
    const colors = strands(w, p);
    const [ink, width] = ({ trunk: ['--field-border', 7], access: ['--muted', 4], routed: ['--text', 6], partial: ['--warn', 3] } as const)[w.kind];
    return path(d, c(ink), width, w.kind === 'partial' ? ' stroke-dasharray="7 6"' : '') + (w.kind === 'routed' ? path(d, c('--bg'), 2.5) : '')
      + colors.map((s, i) => path(d, c(s.color), w.kind === 'access' ? 3 : 4, colors.length > 1 ? ` stroke-dasharray="12 ${12 * (colors.length - 1)}" stroke-dashoffset="${-i * 12}"` : '')).join('');
  };
  if (view === 'ports') {
    const byId = new Map(p.devices.map((d) => [d.id, d]));
    const lines: Place[][] = [];
    for (const w of wires) {
      const [a, b] = (['a', 'b'] as const).map((s) => {
        const d = byId.get(w[s].id);
        const face = d ? faces.get(d.id)! : HOST_FACE;
        return { at: at.get(w[s].id)!, face, jack: d ? face.jacks.find((j) => j.key === jackKey(d, w, s)) : face.jacks[0] };
      });
      if (!a.jack || !b.jack) continue;
      const [ja, jb] = [{ ...a, jack: a.jack }, { ...b, jack: b.jack }];
      const q = patch(ja, jb, onBoard(p).filter((d) => !touches(w, d.id)).map((d) => rect(d.id)));
      lines.push(q.dots);
      cover(q.mid.x - 10, q.mid.y - 10, 20, 20);
      cables.push(path(q.body, c('--bg'), 12), strand(w, q.body));
      for (const [e, d] of [[a, q.stubs.a], [b, q.stubs.b]] as const) labels.push(`<g transform="translate(${e.at.x} ${e.at.y})">${strand(w, d)}</g>`);
    }
    titled = titles([], lines);
  } else {
    const all = [...pairs.values()].flatMap((group) => group.map((w, i) => {
      const q = run(at.get(w.a.id)!, at.get(w.b.id)!, i, group.length, machines.has(w.b.id) ? HOST : NODE);
      return { id: w.id, w, run: q, width: measure(wireText(w), 12, 600) + 8 };
    }));
    const tags = all.filter((x) => fits(x.run, wireText(x.w)));
    titled = titles(tags.map((x) => tagRect(x.run.mid, x.width)), all.map((x) => dots(x.run)));
    const spots = placeTags(tags, titled.names.values());
    for (const { w, run: q, width: wide } of all) {
      const d = line(q);
      if (w.kind === 'trunk') cables.push(path(d, c('--field-border'), 13), path(d, c('--surface'), 10.5));
      else if (w.kind === 'routed') cables.push(path(d, c('--text'), 7), path(d, c('--bg'), 3.5));
      else if (w.kind === 'partial') cables.push(path(d, c('--warn'), 2.5, ' stroke-dasharray="7 6"'));
      else cables.push(path(d, c('--muted'), 1.5));
      if (w.kind === 'trunk' || w.kind === 'access') for (const s of strands(w, p)) cables.push(path(line(q, s.side), c(s.color), w.kind === 'access' ? 3 : 1.8));
      const m = spots.get(w.id);
      if (m) {
        cover(m.x - wide / 2, m.y - 9, wide, 18);
        labels.push(`<rect x="${m.x - wide / 2}" y="${m.y - 9}" width="${wide}" height="18" rx="3" fill="${c('--bg')}"/>`, text(m.x, m.y + 4, wireText(w), 12, { weight: 600, anchor: 'middle' }));
      }
      if (q.free >= 90) [w.a, w.b].forEach((e, k) => wires.filter((x) => touches(x, e.id)).length <= 6 && labels.push(text(q.ports[k].x, q.ports[k].y, e.port || (machines.has(e.id) ? '' : 'port ?'), 11, { anchor: q.ports[k].anchor, halo: true, fill: c('--muted') })));
    }
  }

  const devices = p.devices.map((d) => {
    const { x, y } = at.get(d.id)!;
    const router = d.kind === 'router';
    const face = faces.get(d.id);
    const [bw, bh] = face ? [face.w, face.h] : [NODE.w, NODE.h];
    const ink = router ? c('--router-tint') : c('--switch-tint');
    const pad = face ? 14 : router ? 18 : 13;
    const tx = x - bw / 2 + pad + 34;
    const room = face ? FACE.name - 38 : NODE.w - pad * 2 - 34;
    const does = face ? '' : featureLine(d, p);
    const base = y + (does ? -10 : -3);
    // Nom long : deux lignes, comme à l'écran.
    const name = deviceName(d);
    const small = (s: string) => measure(s, 13.6, 600);
    const first = name.length > LONG ? breakAt(name, room, small) : name;
    const second = name.slice(first.length);
    const title = name.length > LONG
      ? text(tx, base, first, 13.6, { weight: 600 }) + (second ? text(tx, base + 16, clip(second, room, small), 13.6, { weight: 600 }) : '')
      : text(tx, base, clip(name, room, (s) => measure(s, 15, 600)), 15, { weight: 600 });
    const icon = router
      ? '<circle cx="12" cy="12" r="9.5" stroke-width="1.8"/><path d="M12 4.5v5M10 6.5l2-2 2 2M12 19.5v-5M10 17.5l2 2 2-2M4.5 12h5M6.5 10l-2 2 2 2M19.5 12h-5M17.5 10l2 2-2 2" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'
      : `<rect x="2" y="7" width="20" height="10" rx="2" stroke-width="1.8"/><path d="M6.2 12v2.6M10.2 12v2.6M14.2 12v2.6M18.2 12v2.6" stroke-width="2.4"/><circle cx="5.8" cy="9.6" r="0.9" fill="${ink}" stroke="none"/>`;
    const used = new Set(wires.flatMap((w) => [w.a, w.b].filter((e) => e.id === d.id).map((e) => e.port)));
    const state = new Map(face ? facePorts(p, d).map((s) => [s.name, s]) : []);
    const jacks = (face?.jacks ?? []).map((j) => {
      const [jx, jy, on] = [x + j.x - j.w / 2, y + j.y - j.h / 2, used.has(j.port) && !j.missing];
      const { vlan } = state.get(j.port) ?? {};
      const fiber = vlan === undefined ? null : fiberOf(p.vlans, vlan);
      return `<rect x="${jx}" y="${jy}" width="${j.w}" height="${j.h}" rx="4" fill="${on ? c('--text') : j.missing ? c('--warn-bg') : c('--surface')}" stroke="${on ? c('--text') : j.missing ? c('--warn') : c('--field-border')}" stroke-width="1.5"${j.missing ? ' stroke-dasharray="4 3"' : ''}/>`
        + (on || j.missing ? '' : `<rect x="${jx + j.w * 0.22}" y="${jy + j.h - 8}" width="${j.w * 0.56}" height="4" rx="1" fill="${c(fiber ? `--fiber-${fiber}` : '--border')}"/>`)
        + text(x + j.x, y + j.y + 5, j.label, j.row === null ? 13 : 14, { anchor: 'middle', weight: on ? 600 : 400, fill: c(on ? '--surface' : j.missing ? '--warn' : '--text') });
    }).join('');
    return `<rect x="${x - bw / 2}" y="${y - bh / 2}" width="${bw}" height="${bh}" rx="${face ? (router ? 20 : 6) : router ? NODE.h / 2 : 6}" fill="${c('--surface')}" stroke="${c('--field-border')}" stroke-width="1.5"/>`
      + `<g transform="translate(${x - bw / 2 + pad} ${y - 12})" fill="none" stroke="${ink}">${icon}</g>`
      + title + jacks
      + (second ? '' : text(tx, base + 16, clip(modelName(d.model).replace(/^(Switch|Routeur) /, ''), room, (s) => measure(s, 12, 400)), 12, { fill: c('--muted') }))
      + (does ? text(tx, base + 31, clip(does, room, (s) => measure(s, 12, 400)), 12) : '');
  });

  const hosts = p.hosts.map((h) => {
    const { l: x, t: y } = rect(h.id);
    const room = HOST.w - 54;
    const icon = h.kind === 'pc' ? '<path d="M3 5h18v11H3zM8.5 20h7M12 16v4"/>' : '<path d="M7 3h10v18H7zM10 7h4M10 10.5h4M12 16.5v1"/>';
    return `<rect x="${x}" y="${y}" width="${HOST.w}" height="${HOST.h}" rx="14" fill="${c('--surface')}" stroke="${c('--field-border')}" stroke-width="1.5"/>`
      + `<g transform="translate(${x + 11} ${y + HOST.h / 2 - 12})" fill="none" stroke="${c('--text')}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${icon}</g>`
      + text(x + 43, y + HOST.h / 2 - 2, clip(hostName(h), room, (s) => measure(s, 13.6, 600)), 13.6, { weight: 600 })
      + text(x + 43, y + HOST.h / 2 + 14, clip(h.dhcp ? 'DHCP' : h.ip.trim() || 'sans adresse', room, (s) => measure(s, 12, 400)), 12, { fill: c('--muted') });
  });

  // Rien à dessiner : une image vide, pas des dimensions infinies.
  if (!Number.isFinite(l)) [l, t, r, b] = [0, 0, 0, 0];
  const [w, h] = [r - l + 2 * PAD, b - t + 2 * PAD];
  return {
    width: w, height: h,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${l - PAD} ${t - PAD} ${w} ${h}" font-family="${FONT}">`
      + `<rect x="${l - PAD}" y="${t - PAD}" width="${w}" height="${h}" fill="${c('--bg')}"/>${zones.join('')}${cables.join('')}${devices.join('')}${hosts.join('')}${labels.join('')}${titled.svg.join('')}</svg>`,
  };
}

/** Plus grande image qu'un navigateur sait dessiner à coup sûr. */
const MAX_SIDE = 16000;
const MAX_AREA = 200e6;

/** Schéma entier en PNG, deux fois plus fin que l'écran ; null si le navigateur n'y arrive pas. */
export async function schemaImage(): Promise<Blob | null> {
  const p = schema.project;
  const ctx = document.createElement('canvas').getContext('2d');
  if (!p?.devices.length || !ctx) return null;
  const style = getComputedStyle(document.documentElement);
  const color = (name: string) => style.getPropertyValue(name.replace(/^var\((.*)\)$/, '$1')).trim() || '#000';
  const measure: Measure = (s, size, weight) => {
    ctx.font = `${weight} ${size}px ${FONT}`;
    return ctx.measureText(s).width;
  };
  const { svg, width, height } = schemaSvg(p, schema.wires, new Map(schema.nodes.map((n) => [n.id, n.position])), color, measure, schema.view);
  try {
    const img = new Image();
    // Pas decode() : il dessinerait une première fois l'image entière pour rien, drawImage la dessine à la bonne taille.
    await new Promise((done, failed) => {
      img.onload = done;
      img.onerror = failed;
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    });
    const scale = Math.min(2, MAX_SIDE / Math.max(width, height), Math.sqrt(MAX_AREA / (width * height)));
    ctx.canvas.width = Math.round(width * scale);
    ctx.canvas.height = Math.round(height * scale);
    ctx.drawImage(img, 0, 0, ctx.canvas.width, ctx.canvas.height);
    return await new Promise((done) => ctx.canvas.toBlob(done, 'image/png'));
  } catch {
    return null;
  }
}
