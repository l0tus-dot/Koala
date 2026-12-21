import { describe, expect, it } from 'vitest';
import { newProject, newRouter, newSwitch } from '../../../src/model/factories';
import type { Device, Project, RouterDevice, SwitchDevice } from '../../../src/model/types';
import { connect } from './helpers';
import { disconnect, linkOptions, movePort, refusal, settle } from '../../../src/ui/schema/link-edit';
import { wiresOf, wireText, wireTitle } from '../../../src/ui/schema/wires';
import { validateProject } from '../../../src/validation';
import { r1, sw1, validProject } from '../../validation/helpers';

const sw = (id: string, vlanIds: number[] = []): SwitchDevice => Object.assign(newSwitch(), { id, hostname: id.toUpperCase(), vlanIds });
const rt = (id: string): RouterDevice => Object.assign(newRouter(), { id, hostname: id.toUpperCase() });
function project(...devices: Device[]): Project {
  const p = newProject('Test', 'project');
  p.vlans = [{ id: 10, name: 'A', network: '192.168.10.0/24', gateway: '192.168.10.254' }, { id: 20, name: 'B', network: '192.168.20.0/24', gateway: '192.168.20.254' }];
  p.devices = devices;
  return p;
}
const codes = (p: Project) => validateProject(p).filter((a) => a.code.startsWith('link-')).map((a) => a.code);

describe('câbles lus dans le projet', () => {
  it('les deux bouts qui se citent font un seul câble, avec les VLAN qui passent', () => {
    const p = validProject();
    const [w, ...rest] = wiresOf(p);
    expect(rest).toEqual([]);
    expect(w).toMatchObject({ kind: 'trunk', vlans: [10, 20], oneSided: false, a: { id: 'sw1', port: 'Gi0/1' }, b: { id: 'r1', port: 'Gi0/0' } });
    expect(wireTitle(w, p)).toBe('Router-on-a-stick');
    expect(wireText(w)).toBe('VLAN 10, 20');
  });

  it('décrit d’un seul côté : montré, et signalé', () => {
    const p = validProject();
    delete r1(p).roas!.link;
    expect(wiresOf(p)).toMatchObject([{ kind: 'trunk', oneSided: true }]);
  });

  it('VLAN écrit d’un seul côté : il ne passe pas', () => {
    const p = validProject();
    sw1(p).trunks[0].allowedVlans = [10];
    expect(wiresOf(p)[0].vlans).toEqual([10]);
  });

  it('équipement disparu, ou relié à lui-même : aucun câble', () => {
    const p = validProject();
    p.devices.pop();
    expect(wiresOf(p)).toEqual([]);
    sw1(p).trunks[0].link = { deviceId: 'sw1', iface: 'Gi0/2' };
    expect(wiresOf(p)).toEqual([]);
  });

  it('port écrit « gi0/0 » : le même câble', () => {
    const p = validProject();
    sw1(p).trunks[0].link!.iface = 'gi0/0';
    expect(wiresOf(p)).toHaveLength(1);
  });

  it('plusieurs câbles entre les deux mêmes équipements restent distincts', () => {
    const p = project(sw('a', [10]), sw('b', [10]));
    connect(p, p.devices[0], p.devices[1], new Map());
    connect(p, p.devices[1], p.devices[0], new Map());
    const list = wiresOf(p);
    expect(new Set(list.map((w) => w.id)).size).toBe(2);
    expect(list.every((w) => w.a.id === 'a' && w.b.id === 'b')).toBe(true);
  });
});

describe('relier, modifier, débrancher', () => {
  it('deux switchs : trunk décrit des deux côtés, VLAN repris par le switch qui n’en a pas, aucune alerte de lien', () => {
    const p = project(sw('a', [10, 20]), sw('b'));
    const id = connect(p, p.devices[0], p.devices[1], new Map());
    expect(wiresOf(p)).toMatchObject([{ id, kind: 'trunk', vlans: [1, 10, 20], oneSided: false }]); // natif compris
    expect(wireText(wiresOf(p)[0])).toBe('VLAN 10, 20');
    expect((p.devices[1] as SwitchDevice).vlanIds).toEqual([10, 20]);
    expect(codes(p)).toEqual([]);
  });

  it('switch et routeur : router-on-a-stick avec les VLAN du trunk ; le second câble passe en accès', () => {
    const p = project(sw('a', [10, 20]), rt('r'));
    const [a, r] = p.devices;
    connect(p, a, r, new Map());
    expect((r as RouterDevice).roas).toMatchObject({ vlanIds: [10, 20], link: { deviceId: 'a' } });
    connect(p, r, a, new Map());
    expect(wiresOf(p).map((w) => w.kind).sort()).toEqual(['access', 'trunk']);
    expect(codes(p)).toEqual([]);
  });

  it('deux routeurs : câble routé, jusqu’au dernier port, puis refus qui dit pourquoi', () => {
    const p = project(rt('r'), rt('s'));
    const [r, s] = p.devices;
    expect(refusal(p, r, r)).toBe('Un équipement ne se relie pas à lui-même.');
    let n = 0;
    while (connect(p, r, s, new Map())) n++;
    expect(n).toBeGreaterThan(1);
    expect(wiresOf(p)).toHaveLength(n);
    expect(refusal(p, r, s)).toBe('R n’a plus de port libre.');
    expect(connect(p, r, s, new Map())).toBeNull();
    expect(wiresOf(p)).toHaveLength(n);
  });

  it('modèle inconnu : refus expliqué', () => {
    const p = project(sw('a'), Object.assign(sw('b'), { model: 'nokia' }));
    expect(refusal(p, p.devices[0], p.devices[1])).toContain('B a un modèle inconnu');
  });

  it('débrancher : plus de câble, les réglages des ports restent ; rebrancher les reprend', () => {
    const p = validProject();
    const before = JSON.stringify(p);
    disconnect(p, wiresOf(p)[0]);
    expect(wiresOf(p)).toEqual([]);
    expect(sw1(p).trunks).toHaveLength(1);
    expect(r1(p).roas!.vlanIds).toEqual([10, 20]);
    connect(p, p.devices[0], p.devices[1], new Map());
    expect(JSON.stringify(p)).toBe(before);
  });

  it('changer de port : les réglages suivent des deux côtés', () => {
    const p = validProject();
    const id = movePort(p, wiresOf(p)[0], 'a', 'Gi0/2', new Map());
    expect(wiresOf(p)).toMatchObject([{ id, vlans: [10, 20], a: { port: 'Gi0/2' }, oneSided: false }]);
    expect(sw1(p).trunks).toHaveLength(1);
    expect(r1(p).roas!.link).toEqual({ deviceId: 'sw1', iface: 'Gi0/2' });
  });

  it('changer d’usage, puis compléter un câble décrit d’un seul côté', () => {
    const p = validProject();
    const stash = new Map();
    expect(settle(p, wiresOf(p)[0], 'access', stash)).not.toBeNull();
    expect(wiresOf(p)).toMatchObject([{ kind: 'access' }]);
    const q = validProject();
    delete r1(q).roas;
    expect(wiresOf(q)).toMatchObject([{ kind: 'partial', oneSided: true }]);
    settle(q, wiresOf(q)[0], 'trunk', new Map());
    expect(wiresOf(q)).toMatchObject([{ kind: 'trunk', oneSided: false, vlans: [10, 20] }]);
  });

  it('usage impossible avec ces ports : rien ne change', () => {
    const p = validProject();
    const before = JSON.stringify(p);
    expect(settle(p, wiresOf(p)[0], 'routed', new Map())).toBeNull();
    expect(JSON.stringify(p)).toBe(before);
  });

  it('usages proposés : pas de trunk entre routeurs, pas de routé sur un 2960', () => {
    const p = project(sw('a'), sw('b'), rt('r'), rt('s'));
    const [a, b, r, s] = p.devices;
    expect(linkOptions(p, a, b).map((o) => o.kind)).toEqual(['trunk']);
    expect(linkOptions(p, a, r).map((o) => o.kind)).toEqual(['trunk', 'access']);
    expect(linkOptions(p, r, s).map((o) => o.kind)).toEqual(['routed']);
  });
});
