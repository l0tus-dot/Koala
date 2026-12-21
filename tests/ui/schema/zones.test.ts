import { describe, expect, it } from 'vitest';
import { run } from '../../../src/ui/schema/cable';
import type { Project } from '../../../src/model/types';
import { ZONE } from '../../../src/ui/schema/layout';
import { dots, offsets, placeNames, placeTags, tagRect, zoneFrames, type Frame, type Rect } from '../../../src/ui/schema/zones';

const meets = (a: Rect, b: Rect) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
const frame = (id: string, l: number, t: number, r: number, b: number): Frame => ({ id, name: id, ids: [], l, t, r, b });
const none = { plates: [], tags: [], cables: [] };

describe('places des noms de zones et des étiquettes', () => {
  it('le nom se pose en haut à gauche du contour, sinon là où rien ne le gêne', () => {
    const z = frame('z', 0, 0, 300, 200);
    const home = placeNames([z], 'near', () => 80, none).get('z')!;
    expect([home.l, (home.t + home.b) / 2]).toEqual([14, 0]);
    const moved = placeNames([z], 'near', () => 80, { ...none, plates: [{ l: 0, t: -20, r: 90, b: 20 }] }).get('z')!;
    expect(moved.l).toBeGreaterThanOrEqual(90);
  });

  it('deux zones au même coin gardent deux noms lisibles', () => {
    const names = placeNames([frame('a', 0, 0, 300, 200), frame('b', 0, 0, 300, 260)], 'near', () => 80, none);
    expect(meets(names.get('a')!, names.get('b')!)).toBe(false);
  });

  it('étiquette de câble : elle glisse hors du nom d’une zone, et des autres étiquettes', () => {
    const r = run({ x: 0, y: 0 }, { x: 0, y: 260 }, 0, 1);
    const name = { l: -60, t: r.mid.y - 13, r: 60, b: r.mid.y + 13 };
    const at = placeTags([{ id: 'a', run: r, width: 100 }, { id: 'b', run: r, width: 100 }], [name]);
    expect(meets(tagRect(at.get('a')!, 100), name)).toBe(false);
    expect(meets(tagRect(at.get('a')!, 100), tagRect(at.get('b')!, 100))).toBe(false);
    expect(dots(r).length).toBeGreaterThan(5);
  });

  it('cadre d’une zone : autour de ses seuls équipements placés, aucun pour une zone vide', () => {
    const p = { zones: [{ id: 'z', name: 'A' }, { id: 'v', name: 'Vide' }], devices: [{ id: 'a', zone: 'z' }, { id: 'b', zone: 'z' }, { id: 'c' }] } as unknown as Project;
    const boxes: Record<string, Rect> = { a: { l: 0, t: 0, r: 100, b: 50 }, b: { l: 200, t: 100, r: 300, b: 150 }, c: { l: -500, t: -500, r: 0, b: 0 } };
    expect(zoneFrames(p, (id) => boxes[id])).toEqual([{ id: 'z', name: 'A', ids: ['a', 'b'], l: -ZONE.pad, t: -ZONE.pad - ZONE.title, r: 300 + ZONE.pad, b: 150 + ZONE.pad }]);
  });

  it('à coût égal, le nom garde sa place d’avant', () => {
    const z = frame('z', 0, 0, 600, 300);
    // Un câble passe au coin : le nom se pose un peu plus loin.
    const busy = { ...none, cables: [[{ x: 40, y: 0 }]] };
    const first = placeNames([z], 'near', () => 80, busy).get('z')!;
    const moved = frame('z', 10, 0, 610, 300);
    expect(first.l).toBeGreaterThan(40);
    // Le câble est parti : le coin serait libre, mais le nom ne saute pas pour si peu.
    const again = placeNames([moved], 'near', () => 80, none, offsets([z], new Map([['z', first]]))).get('z')!;
    expect([again.l - moved.l, again.t - moved.t]).toEqual([first.l - z.l, first.t - z.t]);
    expect(placeNames([moved], 'near', () => 80, none).get('z')!.l).toBe(moved.l + 14);
  });

  it('nom vide : place réservée pour « Zone sans nom »', () => {
    const w: string[] = [];
    placeNames([frame('', 0, 0, 300, 200)], 'near', (s) => (w.push(s), 80), none);
    expect(w).toEqual(['Zone sans nom']);
  });
});

describe('relecture : zones très grandes', () => {
  it('câble immense : peu de points ; zone immense : nom placé vite', () => {
    expect(dots(run({ x: -1e5, y: 0 }, { x: 1e5, y: 0 }, 0, 1)).length).toBeLessThanOrEqual(201);
    const t = performance.now();
    const plates = Array.from({ length: 500 }, (_, i) => ({ l: i * 400, t: 0, r: i * 400 + 200, b: 80 }));
    placeNames([frame('z', -1e5, -1e5, 1e5, 1e5)], 'near', () => 80, { plates, tags: [], cables: [] });
    expect(performance.now() - t).toBeLessThan(150);
  });
});
