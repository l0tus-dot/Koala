import { describe, expect, it } from 'vitest';
import { newHost, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { Host, Project, RouterDevice, SwitchDevice } from '../../src/model/types';
import { ifacesOf, lanOf } from '../../src/simulation/switching';
import type { Cable, Iface, Lan } from '../../src/simulation/types';
import { EXAMPLES } from '../../src/ui/examples';
import { wiresOf } from '../../src/ui/schema/wires';
import { r1, sw1, validProject } from '../validation/helpers';

const vlans = [10, 20, 30].map((id) => ({ id, name: `V${id}`, network: `10.0.${id}.0/24`, gateway: `10.0.${id}.1` }));
const sw = (id: string, d: Partial<SwitchDevice> = {}): SwitchDevice => ({ ...newSwitch(), id, hostname: id, vlanIds: [10, 20], ...d });
const router = (id: string, d: Partial<RouterDevice> = {}): RouterDevice => ({ ...newRouter(), id, hostname: id, ...d });
const pc = (id: string, deviceId: string, iface: string): Host => ({ ...newHost('pc'), id, name: id, link: { deviceId, iface } });
const net = (devices: Project['devices'], hosts: Host[] = []): Project =>
  ({ app: 'koala', schemaVersion: 1, name: 't', mode: 'project', vlans, devices, hosts });
/** « A Gi0/1 B Gi0/2 » */
const cable = (text: string): Cable => {
  const [a, x, b, y] = text.split(' ');
  return { id: text, a: { id: a, port: x }, b: { id: b, port: y } };
};
const trunk = (iface: string, allowedVlans = [10, 20], nativeVlan = 1) => ({ iface, allowedVlans, nativeVlan });
const access = (vlanId: number, ports = 'Fa0/1-10') => [{ ports, vlanId }];
const roas = (vlanIds: number[], nativeVlan?: number) => ({ iface: 'Gi0/0', vlanIds, helperAddress: '', ...(nativeVlan && { nativeVlan }) });

const from = (p: Project, cables: string[], id = 'PC1'): Lan => lanOf(p, cables.map(cable), { kind: 'host', id });
const hosts = (l: Lan) => l.hosts.map((h) => `${h.id}${h.sure ? '' : ' ?'}`);
const names = (l: Lan) => l.ifaces.map((x) => `${x.iface.device} ${x.iface.name}${x.sure ? '' : ' ?'}`);
const codes = (l: Lan) => l.stops.map((s) => `${s.device} ${s.code}`);

describe('lanOf : VLAN à travers les switchs', () => {
  const two = (a: Partial<SwitchDevice> = {}, b: Partial<SwitchDevice> = {}) => net(
    [sw('A', { access: access(10), trunks: [trunk('Gi0/1')], ...a }), sw('B', { access: access(10), trunks: [trunk('Gi0/1')], ...b })],
    [pc('PC1', 'A', 'Fa0/1'), pc('PC2', 'B', 'Fa0/1')]);
  const link = ['A Gi0/1 B Gi0/1'];

  it('même switch : même VLAN seulement, sans la machine de départ', () => {
    const p = net([sw('A', { access: [...access(10), ...access(20, 'Fa0/11-20')] })], [pc('PC1', 'A', 'Fa0/1'), pc('PC2', 'A', 'Fa0/2'), pc('PC3', 'A', 'Fa0/11')]);
    const l = from(p, []);
    expect(hosts(l)).toEqual(['PC2']);
    expect(l.hosts[0].path).toEqual([{ device: 'A' }]);
  });

  it('trunk autorisé aux deux bouts : passe, avec le câble emprunté', () => {
    const l = from(two(), link);
    expect(l.hosts).toEqual([{ id: 'PC2', sure: true, path: [{ device: 'A' }, { device: 'B', cable: link[0] }] }]);
    expect(l).toMatchObject({ stops: [], loop: false });
  });

  it('câble absent de la liste : ne passe pas', () => expect(hosts(from(two(), []))).toEqual([]));

  it.each([
    ['au départ', { trunks: [trunk('Gi0/1', [20])] }, {}, 'A trunk-vlan'],
    ['en face', {}, { trunks: [trunk('Gi0/1', [20])] }, 'B trunk-vlan'],
    ['VLAN absent en face', {}, { vlanIds: [20], access: [] }, 'B vlan-missing'],
    ['port éteint en face', {}, { trunks: [], parkUnused: { vlanId: 999, name: 'Parking' } }, 'B trunk-vlan'],
    ["port d'accès en face", {}, { trunks: [], access: access(10, 'Fa0/1-10').concat(access(20, 'Gi0/1')) }, 'B trunk-vlan'],
  ])('VLAN arrêté : %s', (_, a, b, stop) => {
    const l = from(two(a, b), link);
    expect(hosts(l)).toEqual([]);
    expect(codes(l)).toEqual([stop]);
    expect(l.stops[0].text).toMatch(/^[AB] : .*Gi0\/1|VLAN 10/);
    expect(l.stops[0].text).toContain('VLAN 10');
  });

  it("VLAN porté par un port d'accès écrit, sans être dans la liste du switch : il existe", () => {
    expect(hosts(from(two({}, { vlanIds: [] }), link))).toEqual(['PC2']);
  });

  it('natif différent : pas sûr pour les VLAN touchés, sûr pour les autres', () => {
    const b = { trunks: [trunk('Gi0/1', [10, 20], 20)] };
    expect(hosts(from(two({ trunks: [trunk('Gi0/1', [10, 20], 10)] }, b), link))).toEqual(['PC2 ?']);
    expect(hosts(from(two({}, b), link))).toEqual(['PC2']);
  });

  it('trunk face à un port non configuré : pas sûr (négociation)', () => {
    expect(hosts(from(two({}, { trunks: [] }), link))).toEqual(['PC2 ?']);
  });

  it("deux ports d'accès : même VLAN sûr, VLAN différents pas sûr", () => {
    const far = (vlanId: number) => net([sw('A', { access: access(10) }), sw('B', { access: access(vlanId) })], [pc('PC1', 'A', 'Fa0/1'), pc('PC2', 'B', 'Fa0/1')]);
    expect(hosts(from(far(10), ['A Fa0/9 B Fa0/9']))).toEqual(['PC2']);
    expect(hosts(from(far(20), ['A Fa0/9 B Fa0/9']))).toEqual(['PC2 ?']);
  });

  it('deux câbles sur la même prise : pas sûr', () => {
    const p = two();
    p.devices.push(sw('C', { trunks: [trunk('Gi0/1')] }));
    expect(hosts(from(p, [...link, 'A Gi0/1 C Gi0/1']))).toEqual(['PC2 ?']);
  });

  it('boucle entre trois switchs : signalée, plus court chemin gardé', () => {
    const t = [trunk('Gi0/1'), trunk('Gi0/2')];
    const p = net(['A', 'B', 'C'].map((id) => sw(id, { access: access(10), trunks: t })), [pc('PC1', 'A', 'Fa0/1'), pc('PC2', 'B', 'Fa0/1')]);
    const l = from(p, ['A Gi0/1 B Gi0/1', 'B Gi0/2 C Gi0/1', 'C Gi0/2 A Gi0/2']);
    expect(l.loop).toBe(true);
    expect(l.hosts[0].path.map((h) => h.device)).toEqual(['A', 'B']);
    expect(from(p, ['A Gi0/1 B Gi0/1', 'B Gi0/2 C Gi0/1']).loop).toBe(false);
  });
});

describe('lanOf : routeurs', () => {
  const stick = (r: Partial<RouterDevice>, t = trunk('Gi0/1')) =>
    net([sw('A', { access: access(10), trunks: [t] }), router('R', r)], [pc('PC1', 'A', 'Fa0/1')]);
  const link = ['A Gi0/1 R Gi0/0'];

  it('sous-interface étiquetée : sûre ; seulement celle du VLAN', () => {
    expect(names(from(stick({ roas: roas([10, 20]) }), link))).toEqual(['R Gi0/0.10']);
  });
  it('natif identique aux deux bouts : sûr', () => {
    expect(names(from(stick({ roas: roas([20], 10) }, trunk('Gi0/1', [20], 10)), link))).toEqual(['R Gi0/0.10']);
  });
  it('sous-interface étiquetée mais natif du switch, et inversement : pas sûr', () => {
    expect(names(from(stick({ roas: roas([10]) }, trunk('Gi0/1', [20], 10)), link))).toEqual(['R Gi0/0.10 ?']);
    expect(names(from(stick({ roas: roas([20], 10) }), link))).toEqual(['R Gi0/0.10 ?']);
  });
  it('aucune sous-interface pour ce VLAN : arrêté sur le routeur', () => {
    const l = from(stick({ roas: roas([20]) }), link);
    expect(names(l)).toEqual([]);
    expect(codes(l)).toEqual(['R trunk-vlan']);
  });
  it("port d'accès face à un port routé : relié, et un routeur ne prolonge pas le VLAN", () => {
    const r = router('R', { interfaces: [{ iface: 'Gi0/0', ip: '10.0.10.1/24', description: '' }, { iface: 'Gi0/1', ip: '10.0.20.1/24', description: '' }] });
    const p = net([sw('A', { access: access(10) }), r, sw('B', { access: access(20) })], [pc('PC1', 'A', 'Fa0/1'), pc('PC2', 'B', 'Fa0/1')]);
    const l = from(p, ['A Fa0/9 R Gi0/0', 'R Gi0/1 B Fa0/9']);
    expect(names(l)).toEqual(['R Gi0/0']);
    expect(hosts(l)).toEqual([]);
  });
  it('machine sur un port routé, puis depuis cette interface', () => {
    const p = net([router('R', { interfaces: [{ iface: 'Gi0/0', ip: '10.0.10.1/24', description: '' }] })], [pc('PC1', 'R', 'Gi0/0')]);
    expect(names(from(p, []))).toEqual(['R Gi0/0']);
    const iface = ifacesOf(p, [], p.devices[0])[0];
    expect(hosts(lanOf(p, [], { kind: 'iface', iface }))).toEqual(['PC1']);
  });
});

describe('ifacesOf', () => {
  it('SVI : éteinte si aucun port ne porte son VLAN, comme sur un vrai switch', () => {
    const l3 = { ...newSwitchL3(), ipRouting: true, svis: [{ vlanId: 10, helperAddress: '' }] };
    const state = (d: Partial<SwitchDevice>) => ifacesOf(net([sw('D1', { model: '3560-24PS', l3, ...d })]), [], sw('D1', { model: '3560-24PS', l3, ...d }))
      .find((i) => i.name === 'Vlan10')?.state;
    expect(state({ access: [], trunks: [] })).toBe('down');
    expect(state({ access: access(10), trunks: [] })).toBe('assumed');
  });
  const state = (p: Project, cables: Cable[], id: string) =>
    Object.fromEntries(ifacesOf(p, cables, p.devices.find((d) => d.id === id)!).map((i): [string, Iface['state']] => [i.name, i.state]));

  it("2960 : l'adresse d'administration, éteinte si son VLAN manque", () => {
    const a = sw('A', { access: access(20), mgmt: { vlanId: 20, ip: '10.0.20.2/24', defaultGateway: '' } });
    const p = net([a]);
    expect(ifacesOf(p, [], a)).toMatchObject([{ device: 'A', name: 'Vlan20', vlan: 20, port: null, state: 'assumed' }]);
    a.vlanIds = [10];
    a.access = [];
    expect(state(p, [], 'A')).toEqual({ Vlan20: 'down' });
  });

  it('SVI : dessinée dès qu’une machine est sur un port du VLAN', () => {
    const a = sw('A', { model: '3560-24PS', access: [...access(10), ...access(20, 'Fa0/11')], l3: { ...newSwitchL3(), svis: [10, 20].map((vlanId) => ({ vlanId, helperAddress: '' })) } });
    expect(state(net([a], [pc('PC1', 'A', 'Fa0/1')]), [], 'A')).toEqual({ Vlan10: 'drawn', Vlan20: 'assumed' });
  });

  it('transporteur : tout ce qui est relié est dessiné ; câble coupé : les interfaces de ses deux bouts tombent', () => {
    const p = EXAMPLES.find((e) => e.id === 'transporteur')!.open();
    const wires = wiresOf(p);
    expect(state(p, wires, 'R-LILLE')).toEqual({ 'Gi0/0/1': 'drawn', 'Gi0/0/2': 'drawn', 'Gi0/0/0.210': 'drawn', 'Gi0/0/0.220': 'drawn', 'Gi0/0/0.290': 'drawn' });
    expect(state(p, wires, 'R-INTERNET')).toEqual({ 'Gi0/0': 'drawn', 'Gi0/1': 'assumed' });
    const cut = wires.filter((w) => w.id !== wires.find((x) => x.a.port === 'Gi1/0/22')!.id);
    expect(state(p, cut, 'R-LILLE')['Gi0/0/1']).toBe('down');
    expect(state(p, cut, 'DSW-LYON')['Gi1/0/22']).toBe('down');
    // Seul câble du switch coupé : sa SVI d'administration n'a plus aucun port en service.
    expect(state(p, wires.filter((w) => w.a.id !== 'SW-LYON2' && w.b.id !== 'SW-LYON2'), 'SW-LYON2')).toEqual({ Vlan190: 'down' });
  });
});

describe('projet abîmé', () => {
  it('ne plante jamais', () => {
    const p = validProject();
    p.vlans = [{ id: NaN, name: '', network: '', gateway: '' }, { id: -1, name: '', network: '/', gateway: '.' }];
    sw1(p).model = 'inconnu';
    sw1(p).access = [{ ports: '', vlanId: NaN }, { ports: 'Fa0/1-99999', vlanId: 5 }];
    sw1(p).trunks = [{ iface: '', allowedVlans: [NaN], nativeVlan: NaN, link: { deviceId: '', iface: '' } }];
    r1(p).model = 'inconnu';
    r1(p).interfaces = [{ iface: '', ip: '', description: '', link: { deviceId: 'r1', iface: 'Gi0/0' } }];
    r1(p).roas = { iface: '', vlanIds: [NaN], nativeVlan: NaN, helperAddress: '', link: { deviceId: 'sw1', iface: '' } };
    p.hosts = [pc('PC1', 'sw1', 'Fa0/1'), pc('PC2', 'disparu', ''), { ...newHost('pc'), id: 'PC3' }];
    p.devices.push(structuredClone(sw1(p)));
    const cables = [...wiresOf(p), cable('sw1 Fa0/1 sw1 Fa0/1'), cable('sw1 Fa0/1 disparu Gi0/1'), { id: 'x', a: { id: 'sw1', port: '' }, b: { id: 'r1', port: '?' } }];
    const run = () => {
      for (const d of p.devices) for (const iface of ifacesOf(p, cables, d)) lanOf(p, cables, { kind: 'iface', iface });
      for (const h of [...p.hosts!, { id: 'inconnue' }]) lanOf(p, cables, { kind: 'host', id: h.id });
    };
    expect(run).not.toThrow();
    (sw1(p) as unknown as { access: unknown }).access = undefined;
    expect(run).not.toThrow();
  });
});
