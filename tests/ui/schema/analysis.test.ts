import { describe, expect, it } from 'vitest';
import { newProject, newRouter, newSwitch } from '../../../src/model/factories';
import type { Project, SwitchDevice } from '../../../src/model/types';
import { impact, islands, remarks, route } from '../../../src/ui/schema/analysis';
import { connect } from './helpers';
import { wiresOf, type Wire } from '../../../src/ui/schema/wires';
import { r1, validProject } from '../../validation/helpers';

/** R1 - SW1 - SW2 - SW3, VLAN 10 partout ; SW3 a des postes. */
function chain(): Project {
  const p = validProject();
  for (const id of ['sw2', 'sw3']) {
    const sw = Object.assign(newSwitch(), { id, hostname: id.toUpperCase(), vlanIds: [10, 20] }) as SwitchDevice;
    p.devices.push(sw);
  }
  const [a, , b, c] = p.devices;
  connect(p, a, b, new Map());
  connect(p, b, c, new Map());
  (c as SwitchDevice).access = [{ ports: 'Fa0/1', vlanId: 10 }];
  return p;
}

describe('chemin entre deux équipements', () => {
  it('le plus court, avec les VLAN qui passent de bout en bout', () => {
    const p = chain();
    expect(route(wiresOf(p), 'r1', 'sw3')).toMatchObject({ devices: ['r1', 'sw1', 'sw2', 'sw3'], vlans: [10, 20] });
    const [direct] = [connect(p, p.devices[0], p.devices[3], new Map())];
    expect(route(wiresOf(p), 'r1', 'sw3')).toMatchObject({ devices: ['r1', 'sw1', 'sw3'] });
    expect(route(wiresOf(p), 'r1', 'sw3')!.wires[1]).toBe(direct);
  });

  it('sans chemin : null ; à travers un câble routé : pas de VLAN de bout en bout', () => {
    const p = chain();
    p.devices.push(Object.assign(newRouter(), { id: 'r2' }));
    expect(route(wiresOf(p), 'r2', 'sw1')).toBeNull();
    connect(p, p.devices[4], r1(p), new Map());
    expect(route(wiresOf(p), 'r2', 'sw1')).toMatchObject({ vlans: null, devices: ['r2', 'r1', 'sw1'] });
  });
});

describe('analyse d’impact', () => {
  it('switch du milieu : le bout est coupé, ses postes perdent passerelle et DHCP ; le projet ne change pas', () => {
    const p = chain();
    const before = JSON.stringify(p);
    const { isolated, lost } = impact(p, wiresOf(p), { device: 'sw2' });
    expect(isolated).toEqual(['sw3']);
    expect(lost).toEqual(['VLAN 10 : les postes de SW3 perdent leur passerelle.', 'VLAN 10 : les postes de SW3 ne reçoivent plus d’adresse (DHCP).']);
    expect(JSON.stringify(p)).toBe(before);
  });

  it('câble doublé : rien n’est coupé', () => {
    const p = chain();
    connect(p, p.devices[2], p.devices[3], new Map());
    const w = wiresOf(p).find((x) => x.a.id === 'sw2' && x.b.id === 'sw3')!;
    expect(impact(p, wiresOf(p), { wire: w.id })).toEqual({ isolated: [], lost: [] });
  });

  it('routeur : les VLAN perdent leur passerelle même si personne n’est isolé', () => {
    const { isolated, lost } = impact(chain(), wiresOf(chain()), { device: 'r1' });
    expect(isolated).toEqual([]);
    expect(lost[0]).toBe('VLAN 10 : les postes de SW1, SW3 perdent leur passerelle.');
  });
});

describe('points à examiner', () => {
  it('équipement seul, réseau en plusieurs parties, point de passage unique', () => {
    const p = chain();
    p.devices.push(Object.assign(newSwitch(), { id: 'x', hostname: 'SEUL' }));
    const list = remarks(p, wiresOf(p));
    expect(list.map((r) => r.text)).toEqual([
      'SEUL n’est relié à rien.',
      'SW1 : point de passage unique, 1 équipement en dépend.',
      'SW2 : point de passage unique, 1 équipement en dépend.',
    ]);
    expect(islands(p.devices.map((d) => d.id), wiresOf(p)).map((g) => g.length)).toEqual([4, 1]);
  });

  it('un seul équipement, ou aucun : rien à dire', () => {
    expect(remarks(newProject('Vide', 'project'), [])).toEqual([]);
  });
});

describe('relecture : analyse', () => {
  it('à travers un routeur, aucun VLAN ne passe de bout en bout, même par deux câbles d’accès', () => {
    const p = chain();
    const r = Object.assign(newRouter(), { id: 'rx', hostname: 'RX', interfaces: [{ iface: 'Gi0/0', ip: '10.0.10.1/24', description: '' }, { iface: 'Gi0/1', ip: '10.0.20.1/24', description: '' }] });
    const [s1, s2] = ['sa', 'sb'].map((id) => Object.assign(newSwitch(), { id, hostname: id, vlanIds: [10], access: [{ ports: 'Fa0/1', vlanId: 10 }] }) as SwitchDevice);
    p.devices.push(r, s1, s2);
    s1.access[0] = { ports: 'Fa0/1', vlanId: 10 };
    r.interfaces[0].link = { deviceId: 'sa', iface: 'Fa0/1' };
    r.interfaces[1].link = { deviceId: 'sb', iface: 'Fa0/1' };
    const w = wiresOf(p);
    expect(w.filter((x) => x.kind === 'access')).toHaveLength(2);
    expect(route(w, 'sa', 'sb')).toMatchObject({ devices: ['sa', 'rx', 'sb'], vlans: null });
    expect(route(w, 'sa', 'rx')).toMatchObject({ vlans: [10] });
  });

  it('points de passage unique : rapide même sur un grand réseau', () => {
    const p = newProject('Campus', 'project');
    p.vlans = [10, 20, 30].map((id) => ({ id, name: `V${id}`, network: `10.${id}.0.0/24`, gateway: `10.${id}.0.1` }));
    p.devices.push(Object.assign(newRouter(), { id: 'r' }));
    for (let c = 0; c < 6; c++) {
      const core = Object.assign(newSwitch(), { id: `c${c}`, hostname: `C${c}`, vlanIds: [10, 20, 30] });
      p.devices.push(core);
      connect(p, p.devices[c === 0 ? 0 : 1], core, new Map());
      for (let i = 0; i < 20; i++) {
        const sw = Object.assign(newSwitch(), { id: `s${c}.${i}`, vlanIds: [10, 20, 30], access: [10, 20, 30].map((v, k) => ({ ports: `Fa0/${k + 1}`, vlanId: v })) });
        p.devices.push(sw);
        connect(p, core, sw, new Map());
      }
    }
    const w = wiresOf(p);
    const t = performance.now();
    const list = remarks(p, w);
    expect(performance.now() - t).toBeLessThan(500);
    // Chaque cœur porte ses 20 switchs ; le premier, en plus, les autres cœurs. Le routeur n'a qu'un câble.
    const cuts = list.filter((r) => /point de passage unique/.test(r.text));
    expect(cuts.map((r) => r.device)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4', 'c5']);
    // Sans C0, le plus grand morceau reste « le réseau » : les 21 de C1 ; tout le reste en est coupé.
    expect(cuts[0].text).toBe('C0 : point de passage unique, 105 équipements en dépendent.');
  });
});

describe('relecture : routeur au milieu d’un chemin', () => {
  it('aucun VLAN ne le traverse, même entre deux trunks', () => {
    const end = (id: string) => ({ id, port: 'Gi0/1', mode: 'trunk' });
    const trunk = (a: string, b: string) => ({ id: `${a}-${b}`, a: end(a), b: end(b), kind: 'trunk', vlans: [10] }) as unknown as Parameters<typeof route>[0][number];
    const wires = [trunk('sw1', 'r'), trunk('r', 'sw2')];
    expect(route(wires, 'sw1', 'sw2')!.vlans).toEqual([10]);
    expect(route(wires, 'sw1', 'sw2', new Set(['r']))).toMatchObject({ devices: ['sw1', 'r', 'sw2'], vlans: null });
    expect(route(wires, 'sw1', 'r', new Set(['r']))!.vlans).toEqual([10]);
  });
});

describe('points de passage uniques, comptés en un seul parcours', () => {
  it('même compte qu’en retirant chaque équipement à son tour', () => {
    let seed = 7;
    const pick = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    for (let run = 0; run < 40; run++) {
      const p = newProject('Test', 'project');
      const n = 2 + pick(9);
      p.devices = Array.from({ length: n }, (_, i) => Object.assign(newSwitch(), { id: `d${i}`, hostname: `D${i}` }));
      const wires = Array.from({ length: pick(n + 3) }, (_, i) => {
        const [a, b] = [pick(n), pick(n)];
        return { id: `w${i}`, a: { id: `d${a}`, port: '', mode: 'trunk' }, b: { id: `d${b}`, port: '', mode: 'trunk' }, kind: 'trunk', vlans: [] } as unknown as Wire;
      }).filter((w) => w.a.id !== w.b.id);
      const said = new Map(remarks(p, wires).filter((r) => r.text.includes('passage unique')).map((r) => [r.device, Number(/(\d+) équipement/.exec(r.text)![1])]));
      for (const d of p.devices) expect(said.get(d.id) ?? 0).toBe(impact(p, wires, { device: d.id }).isolated.length);
    }
  });
});
