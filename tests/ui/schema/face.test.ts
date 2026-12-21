import { describe, expect, it } from 'vitest';
import { getModel, MODELS } from '../../../src/catalog/models';
import type { Project, RouterDevice, SwitchDevice } from '../../../src/model/types';
import { FACE, faceOf, jackKey, patch, rectOf } from '../../../src/ui/schema/face';
import { connectPorts, definePort, disconnect, portRefusal, portsFor, portsFrom, portsToDefine } from '../../../src/ui/schema/link-edit';
import { wiresOf } from '../../../src/ui/schema/wires';
import { createDevice } from '../../../src/ui/state.svelte';
import { newProject } from '../../../src/model/factories';
import { validateProject } from '../../../src/validation';

const make = (kind: 'switch' | 'router', model: string, id: string) => Object.assign(createDevice(kind), { id, hostname: id, model });
function lab() {
  const [a, b, r] = [make('switch', '2960-24TT', 'SW1') as SwitchDevice, make('switch', '3560-24PS', 'SW2') as SwitchDevice, make('router', '2911', 'R1') as RouterDevice];
  for (const sw of [a, b]) Object.assign(sw, { trunks: [], access: [], vlanIds: [10] });
  r.interfaces = [];
  const p: Project = { ...newProject('lab', 'project'), vlans: [{ id: 10, name: 'A', networks: [] } as never], devices: [a, b, r] };
  return { p, a, b, r };
}
/** Trunk de SW1 vers SW2 dont le port d'en face est écrit ainsi. */
const told = (iface: string) => {
  const x = lab();
  x.a.trunks = [{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1, link: { deviceId: 'SW2', iface } }];
  return x;
};

describe('façade', () => {
  it('montre tous les ports du modèle, une fois chacun, sans chevauchement et dans le cadre', () => {
    for (const m of MODELS) {
      const f = faceOf(make(m.kind, m.key, 'X'), []);
      expect(f.jacks.map((j) => j.port)).toEqual(getModel(m.key)!.interfaces);
      for (const j of f.jacks) {
        expect(j.x - j.w / 2).toBeGreaterThanOrEqual(-f.w / 2 + FACE.name);
        expect(j.x + j.w / 2).toBeLessThan(f.w / 2);
        for (const k of f.jacks) if (j !== k) expect(Math.abs(j.x - k.x) >= j.w || Math.abs(j.y - k.y) >= j.h).toBe(true);
      }
      expect(f.w % 20).toBe(0);
    }
  });
  it('3650 : deux blocs de douze ports puis les ports de liaison, chacun avec son propre numéro', () => {
    const labels = faceOf(make('switch', '3650-24PS', 'X'), []).jacks.map((j) => j.label);
    expect(labels).toEqual([...Array.from({ length: 24 }, (_, i) => `${i + 1}`), 'G1', 'G2', 'G3', 'G4']);
    const x = faceOf(make('switch', '3650-24PS', 'X'), []).jacks.map((j) => j.x);
    const step = x[2] - x[0];
    expect(x[12] - x[10]).toBeGreaterThan(step);
    expect(x[24] - x[22]).toBeGreaterThan(step);
  });
  it('3650 : un trunk tracé sur le schéma part d’un port de liaison, un accès d’un port de façade', () => {
    const p = { ...newProject('lab', 'project'), devices: [make('switch', '3650-24PS', 'A'), make('switch', '2960-24TT', 'B')] };
    for (const d of p.devices) Object.assign(d, { trunks: [], access: [] });
    const [a, b] = p.devices;
    expect(portsFor(p, a, b, 'trunk').list[0]).toBe('Gi1/1/1');
    expect(portsFor(p, b, a, 'trunk').list[0]).toBe('Gi0/1');
    expect(portsFor(p, b, a, 'access').list[0]).toBe('Fa0/1');
  });
  it('modèle inconnu : une façade sans port, pas une erreur', () => {
    expect(faceOf(make('switch', 'inconnu', 'X'), []).jacks).toEqual([]);
  });
  it('un câble sans port connu a son propre emplacement « ? »', () => {
    for (const iface of ['', 'Fa0/30']) {
      const { p, b } = told(iface);
      const [w] = wiresOf(p);
      const lost = faceOf(b, [w]).jacks.filter((j) => j.missing);
      expect(lost).toMatchObject([{ key: jackKey(b, w, 'b'), label: '?' }]);
    }
  });
});

describe('trajet d’un câble', () => {
  const { a, r } = lab();
  const [sw, router] = [faceOf(a, []), faceOf(r, [])];
  const jack = (f: typeof sw, port: string) => f.jacks.find((j) => j.port === port)!;
  const nums = (d: string) => d.match(/-?[\d.]+/g)!.map(Number);
  const end = (d: string) => nums(d).slice(-2);

  it.each(['Fa0/1', 'Fa0/2', 'Gi0/2'])('part du bord du port %s et finit au bord de la façade, là où la courbe commence', (port) => {
    for (const y of [400, -400, 0]) {
      const j = jack(sw, port);
      const [at, to] = [{ x: 0, y: 0 }, { x: 900, y }];
      const q = patch({ at, face: sw, jack: j }, { at: to, face: router, jack: jack(router, 'Gi0/1') }, []);
      const [x0, y0] = nums(q.stubs.a);
      expect(Math.abs(x0 - j.x) === j.w / 2 || Math.abs(y0 - j.y) === j.h / 2).toBe(true);
      expect(Math.abs(end(q.stubs.a)[1])).toBe(sw.h / 2);
      expect(nums(q.body).slice(0, 2)).toEqual(end(q.stubs.a));
      const [ex, ey] = end(q.stubs.b);
      expect(end(q.body)).toEqual([to.x + ex, to.y + ey]);
    }
  });
  it('contourne une façade posée sur son chemin', () => {
    const [top, low] = [{ x: 0, y: 0 }, { x: 0, y: 600 }];
    const wall = rectOf({ x: 0, y: 300 }, sw);
    const ends = [{ at: top, face: router, jack: jack(router, 'Gi0/0') }, { at: low, face: router, jack: jack(router, 'Gi0/0') }] as const;
    expect(patch(...ends, []).mid.x).toBeGreaterThan(wall.l);
    const { mid } = patch(...ends, [wall]);
    expect(mid.x < wall.l || mid.x > wall.r).toBe(true);
  });
});

describe('relier deux ports précis', () => {
  it('écrit les deux bouts sur les ports choisis', () => {
    const { p, a, b } = lab();
    expect(connectPorts(p, a, 'Fa0/7', b, 'Fa0/12', new Map())).toBeTruthy();
    expect(wiresOf(p)).toMatchObject([{ kind: 'trunk', oneSided: false, a: { port: 'Fa0/7' }, b: { port: 'Fa0/12' } }]);
  });
  it('refuse un port occupé, des réglages incompatibles et le même équipement', () => {
    const { p, a, b, r } = lab();
    connectPorts(p, a, 'Fa0/7', b, 'Fa0/12', new Map());
    const before = JSON.stringify(p);
    expect(portRefusal(p, r, 'Gi0/0', b, 'Fa0/12')).toBe('Fa0/12 de SW2 est déjà occupé.');
    expect(portsFrom(p, a, 'Fa0/7', r).refused).toBe('Fa0/7 de SW1 est déjà occupé.');
    expect(portRefusal(p, a, 'Fa0/1', a, 'Fa0/2')).toMatch(/lui-même/);
    expect(connectPorts(p, r, 'Gi0/0', b, 'Fa0/12', new Map())).toBeNull();
    expect(JSON.stringify(p)).toBe(before);
    a.access = [{ ports: 'Fa0/1', vlanId: 10 } as never];
    // Vers un 3560 : son port prend une adresse. Vers un autre 2960 : rien ne va avec.
    expect(portRefusal(p, a, 'Fa0/1', b, 'Fa0/2')).toBeNull();
    b.model = a.model;
    expect(portRefusal(p, a, 'Fa0/1', b, 'Fa0/2')).toMatch(/réglé en accès/);
    expect(portRefusal(p, a, 'Fa0/1', r, 'Gi0/0')).toBeNull();
  });
});

describe('port non défini', () => {
  it('reste non défini tant que personne ne choisit, puis les deux bouts sont écrits', () => {
    for (const iface of ['', 'Fa0/30']) {
      const { p, b } = told(iface);
      const [w] = wiresOf(p);
      expect(w.b.port).toBe(iface);
      const { list } = portsToDefine(p, w, 'b');
      expect(list).toContain('Fa0/9');
      definePort(p, w, 'b', 'Fa0/9', new Map());
      expect(wiresOf(p)).toMatchObject([{ kind: 'trunk', oneSided: false, a: { port: 'Gi0/1' }, b: { port: 'Fa0/9' } }]);
      expect(b.trunks[0].link).toEqual({ deviceId: 'SW1', iface: 'Gi0/1' });
    }
  });
  it('bout décrit sur une ligne sans port : la ligne prend le port choisi', () => {
    const { p, a } = told('Gi0/2');
    a.trunks[0].iface = '';
    const [w] = wiresOf(p);
    expect(portsToDefine(p, w, 'a').list).toContain('Gi0/2');
    definePort(p, w, 'a', 'Gi0/2', new Map());
    expect(a.trunks).toMatchObject([{ iface: 'Gi0/2', allowedVlans: [10], link: { iface: 'Gi0/2' } }]);
    expect(wiresOf(p)).toMatchObject([{ kind: 'trunk', oneSided: false }]);
  });
  it('le port d’en face est connu si cet équipement cite ce port-ci : un seul câble', () => {
    const { p, b } = told('');
    b.trunks = [{ iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 1, link: { deviceId: 'SW1', iface: 'Gi0/1' } }];
    expect(wiresOf(p)).toMatchObject([{ a: { port: 'Gi0/1' }, b: { port: 'Gi0/2' }, oneSided: true }]);
    definePort(p, wiresOf(p)[0], 'b', 'Gi0/2', new Map());
    expect(wiresOf(p)).toHaveLength(1);
  });
  it('débrancher efface toutes les mentions du câble, et les rend', () => {
    const blank = told('');
    blank.b.trunks = [{ iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 1, link: { deviceId: 'SW1', iface: 'Gi0/1' } }];
    const twice = told('Gi0/2');
    twice.a.trunks.push(structuredClone(twice.a.trunks[0]));
    for (const { p } of [blank, twice]) {
      const before = JSON.stringify(p);
      const back = disconnect(p, wiresOf(p)[0]);
      expect(wiresOf(p)).toEqual([]);
      back();
      expect(JSON.parse(JSON.stringify(p))).toEqual(JSON.parse(before));
    }
  });
});

describe('relecture : port à port', () => {
  it('trunk vers un port neuf : il reprend le natif et les VLAN du trunk existant', () => {
    const p = newProject('T', 'project');
    p.vlans = [{ id: 10, name: 'A', network: '192.168.10.0/24', gateway: '192.168.10.254' }, { id: 20, name: 'B', network: '192.168.20.0/24', gateway: '192.168.20.254' }, { id: 99, name: 'N', network: '', gateway: '' }];
    const [a, b] = ['a', 'b'].map((id) => Object.assign(createDevice('switch'), { id, hostname: id.toUpperCase(), vlanIds: [10, 20, 99] }) as SwitchDevice);
    p.devices = [a, b];
    a.trunks.push({ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 99 });
    connectPorts(p, a, 'Gi0/1', b, 'Gi0/2', new Map());
    expect(b.trunks[0]).toMatchObject({ iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 99 });
    expect(validateProject(p).map((x) => x.code).filter((c) => /native|allowed/.test(c))).toEqual([]);
  });
});
