import { describe, expect, it } from 'vitest';
import { newProject, newRouter, newSwitch } from '../../../src/model/factories';
import type { Place, Project } from '../../../src/model/types';
import { freeSpot, layout, NET, NODE, places } from '../../../src/ui/schema/layout';
import { connect } from './helpers';
import { wiresOf } from '../../../src/ui/schema/wires';

/** Un routeur, des switchs de cœur, des switchs d'accès autour de chacun. */
function campus(cores: number, each: number): Project {
  const p = newProject('Campus', 'project');
  p.devices.push(Object.assign(newRouter(), { id: 'r' }));
  for (let c = 0; c < cores; c++) {
    const core = Object.assign(newSwitch(), { id: `c${c}` });
    p.devices.push(core);
    connect(p, p.devices[c === 0 ? 0 : 1], core, new Map());
    for (let i = 0; i < each; i++) {
      const sw = Object.assign(newSwitch(), { id: `s${c}.${i}` });
      p.devices.push(sw);
      connect(p, core, sw, new Map());
    }
  }
  return p;
}
function overlaps(at: Map<string, Place>): number {
  const list = [...at.values()];
  return list.reduce((n, a, i) => n + list.slice(i + 1).filter((b) => Math.abs(a.x - b.x) < NODE.w && Math.abs(a.y - b.y) < NODE.h).length, 0);
}

describe('placement automatique', () => {
  it.each([[1, 3], [4, 6], [8, 14]])('%i cœurs de %i switchs : tous placés, aucun chevauchement', (cores, each) => {
    const p = campus(cores, each);
    const at = layout(p, wiresOf(p));
    expect(at.size).toBe(p.devices.length);
    expect(overlaps(at)).toBe(0);
  });

  it('120 équipements : un ensemble ramassé, pas une ligne', () => {
    const p = campus(8, 14);
    const list = [...layout(p, wiresOf(p)).values()];
    const span = (k: 'x' | 'y') => Math.max(...list.map((q) => q[k])) - Math.min(...list.map((q) => q[k]));
    expect(span('x') / span('y')).toBeGreaterThan(0.4);
    expect(span('x') / span('y')).toBeLessThan(2.5);
  });

  it('même réseau, même dessin ; le routeur est en haut d’un petit réseau', () => {
    const p = campus(1, 3);
    const at = layout(p, wiresOf(p));
    expect([...layout(p, wiresOf(p))]).toEqual([...at]);
    expect(Math.min(...[...at.values()].map((q) => q.y))).toBe(at.get('r')!.y);
  });

  it('une zone garde ses équipements ensemble, sans chevaucher les autres', () => {
    const p = campus(3, 4);
    p.zones = [{ id: 'z', name: 'Bâtiment A' }];
    for (const d of p.devices.slice(3, 8)) d.zone = 'z';
    const at = layout(p, wiresOf(p));
    expect(overlaps(at)).toBe(0);
    const xs = p.devices.filter((d) => d.zone).map((d) => at.get(d.id)!);
    const [l, r, t, b] = [Math.min(...xs.map((q) => q.x)), Math.max(...xs.map((q) => q.x)), Math.min(...xs.map((q) => q.y)), Math.max(...xs.map((q) => q.y))];
    const inside = p.devices.filter((d) => !d.zone).map((d) => at.get(d.id)!).filter((q) => q.x > l && q.x < r && q.y > t && q.y < b);
    expect(inside).toEqual([]);
  });
});

describe('équipement sans place', () => {
  it('va près de celui auquel il est relié, sans déplacer personne', () => {
    const p = campus(1, 3);
    p.devices.slice(0, -1).forEach((d, i) => (d.pos = { x: i * 300, y: 0 }));
    const at = places(p, wiresOf(p), new Map());
    for (const d of p.devices.slice(0, -1)) expect(at.get(d.id)).toEqual(d.pos);
    expect(overlaps(at)).toBe(0);
    expect(Math.hypot(at.get('s0.2')!.x - 300, at.get('s0.2')!.y)).toBeLessThan(400);
  });

  it('la place trouvée ne bouge plus d’un affichage à l’autre', () => {
    const p = campus(1, 3);
    const auto = new Map<string, Place>();
    const first = places(p, wiresOf(p), auto);
    expect(places(p, wiresOf(p), auto)).toEqual(first);
  });

  it('freeSpot : la place demandée si elle est libre, sinon la plus proche', () => {
    expect(freeSpot([], { x: 103, y: 48 })).toEqual({ x: 100, y: 50 });
    const spot = freeSpot([{ x: 0, y: 0, ...NODE }], { x: 0, y: 0 });
    expect(Math.abs(spot.x) >= NODE.w || Math.abs(spot.y) >= NODE.h).toBe(true);
  });
});

describe('relecture : placement', () => {
  it('place introuvable (coordonnée NaN) : une place quand même, jamais une boucle sans fin', () => {
    const at = freeSpot([{ x: NaN, y: NaN, w: 200, h: 80 }], { x: 0, y: 0 });
    expect(Number.isFinite(at.x) && Number.isFinite(at.y)).toBe(true);
  });
  it('nouvel équipement sous un voisin plus haut que lui : il ne le chevauche pas', () => {
    const p = newProject('P', 'project');
    const [a, b] = [Object.assign(newSwitch(), { id: 'a', pos: { x: 0, y: 0 } }), Object.assign(newSwitch(), { id: 'b' })];
    p.devices.push(a, b);
    connect(p, a, b, new Map());
    const plan = { ...NET, size: (id: string) => (id === 'a' ? { w: 200, h: 400 } : NODE) };
    const at = places(p, wiresOf(p), new Map(), plan).get('b')!;
    expect(at.y - 200 - NODE.h / 2).toBeGreaterThanOrEqual(0);
  });
  it('équipement nommé comme le bloc d’une zone : chacun garde sa place', () => {
    const p = newProject('P', 'project');
    p.zones = [{ id: 'z1', name: 'Z' }];
    const [a, b] = [Object.assign(newSwitch(), { id: 'zone z1' }), Object.assign(newSwitch(), { id: 'b', zone: 'z1' })];
    p.devices.push(a, b);
    const at = layout(p, wiresOf(p));
    expect(Math.abs(at.get('zone z1')!.x - at.get('b')!.x) >= NODE.w || Math.abs(at.get('zone z1')!.y - at.get('b')!.y) >= NODE.h).toBe(true);
  });
});
