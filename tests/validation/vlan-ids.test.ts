import { describe, expect, it } from 'vitest';
import type { Project } from '../../src/model/types';
import { r1, sw1, withDefect } from './helpers';
import { newSwitch, newSwitchL3 } from '../../src/model/factories';

const bad = null as unknown as number;

describe('vlan-id-invalid sur les équipements', () => {
  it.each([
    ['vlanIds', (p: Project) => { sw1(p).vlanIds.push(bad); }],
    ['access[0].vlanId', (p: Project) => { sw1(p).access[0].vlanId = bad; }],
    ['trunks[0].nativeVlan', (p: Project) => { sw1(p).trunks[0].nativeVlan = 5000; }],
    ['trunks[0].allowedVlans', (p: Project) => { sw1(p).trunks[0].allowedVlans.push(2.5); }],
    ['parkUnused.vlanId', (p: Project) => { sw1(p).parkUnused = { vlanId: 0, name: 'X' }; }],
    ['mgmt.vlanId', (p: Project) => { sw1(p).mgmt!.vlanId = bad; }],
    ['roas.vlanIds', (p: Project) => { r1(p).roas!.vlanIds.push(NaN); }],
    ['roas.nativeVlan', (p: Project) => { r1(p).roas!.nativeVlan = 4095; }],
    ['dhcp[0].vlanId', (p: Project) => { r1(p).dhcp[0].vlanId = bad; }],
  ])('champ %s', (field, mutate) => {
    const a = withDefect(mutate);
    const hit = a.filter((x) => x.code === 'vlan-id-invalid');
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatchObject({ field, level: 'error' });
    expect(hit[0].deviceId).toBeDefined();
    expect(a.filter((x) => x.code === 'vlan-not-in-plan' || x.code === 'vlan-not-on-switch')).toEqual([]);
  });
});

describe('VLAN 1 et 1002 à 1005 (C1)', () => {
  it.each([
    ['trunks[0].nativeVlan', (p: Project) => { sw1(p).trunks[0].nativeVlan = 1002; }],
    ['parkUnused.vlanId', (p: Project) => { sw1(p).parkUnused = { vlanId: 1005, name: 'X' }; }],
  ])('1002 à 1005 refusés pour %s', (field, mutate) => {
    const hit = withDefect(mutate).filter((x) => x.code === 'vlan-id-invalid');
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatchObject({ field, level: 'error' });
    expect(hit[0].message).toContain('hors 1002 à 1005');
  });

  it('le VLAN 1 compte toujours comme présent sur le switch', () => {
    const a = withDefect((p) => {
      p.vlans.push({ id: 1, name: '', network: '' });
      sw1(p).trunks[0].nativeVlan = 1;
      sw1(p).access[0].vlanId = 1;
    });
    expect(a.filter((x) => x.code === 'vlan-not-on-switch')).toEqual([]);
  });

  it('VLAN 1 nommé dans le plan : avertissement vlan1-rename', () => {
    const a = withDefect((p) => { p.vlans.push({ id: 1, name: 'Defaut', network: '' }); });
    expect(a).toEqual([expect.objectContaining({ code: 'vlan1-rename', level: 'warning', field: 'vlans[2].name' })]);
    expect(a[0].message).toBe('Le VLAN 1 existe toujours et ne peut pas être renommé : son nom ne sera pas écrit.');
    expect(withDefect((p) => { p.vlans.push({ id: 1, name: ' ', network: '' }); })).toEqual([]);
  });
});

describe('numéro de VLAN illisible dans les messages (R11)', () => {
  it('jamais « NaN » : « sans numéro »', () => {
    const a = withDefect((p) => {
      r1(p).dhcp[0].vlanId = NaN;
      r1(p).dhcp[0].dns = 'zz';
      r1(p).dhcp[0].excluded = [{ from: 'zz', to: 'zz' }];
      p.vlans.push({ id: NaN, name: 'X', network: '', gateway: '192.168.30.1' }, { id: NaN, name: 'Y', network: '192.168.40.0/24', gateway: '192.168.40.1' });
      const l3 = newSwitch('3560-24PS');
      l3.id = 'dsw';
      l3.hostname = 'DSW1';
      l3.l3 = { ...newSwitchL3(), svis: [{ vlanId: NaN, helperAddress: 'zz' }], dhcp: [{ vlanId: NaN, dns: 'zz', domainName: '', excluded: [] }] };
      p.devices.push(l3);
    });
    const withNaN = a.filter((x) => x.message.includes('NaN'));
    expect(withNaN.map((x) => x.message)).toEqual([]);
    expect(a.some((x) => x.message.includes('pool VLAN sans numéro'))).toBe(true);
  });
});
