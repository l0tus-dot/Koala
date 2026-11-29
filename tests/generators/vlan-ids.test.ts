import { describe, expect, it } from 'vitest';
import { generateRouter, generateSwitch } from '../../src/generators/cisco-ios/index';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import type { Block } from '../../src/generators/types';

const bad = null as unknown as number;
const text = (blocks: Block[]) => blocks.flatMap((b) => b.lines).join('\n');

describe('numéros de VLAN inutilisables', () => {
  it('le switch ignore les VLAN null, hors plage ou non entiers', () => {
    const p = newProject('Lab', 'project');
    p.vlans = [{ id: 10, name: 'A', network: '192.168.10.0/24' }, { id: bad, name: 'B', network: '' }];
    const sw = newSwitch();
    sw.vlanIds = [10, bad, 5000];
    sw.access = [{ ports: 'Fa0/1-2', vlanId: bad }, { ports: 'Fa0/3', vlanId: 10 }];
    sw.trunks = [{ iface: 'Gi0/1', allowedVlans: [10, bad, 2.5], nativeVlan: bad }];
    sw.parkUnused = { vlanId: 5000, name: 'X' };
    sw.mgmt = { vlanId: bad, ip: '192.168.10.2/24', defaultGateway: '' };
    p.devices = [sw];
    const out = text(generateSwitch(p, sw));
    expect(out).not.toMatch(/null|NaN|5000|2\.5/);
    expect(out).toContain('switchport access vlan 10');
    expect(out).toContain(' switchport trunk allowed vlan 10');
    expect(out).not.toContain('native vlan');
    expect(out).not.toContain('interface vlan');
  });

  it('le routeur ignore les VLAN inutilisables du ROAS et des pools', () => {
    const p = newProject('Lab', 'project');
    p.vlans = [{ id: 10, name: 'A', network: '192.168.10.0/24', gateway: '192.168.10.1' }, { id: bad, name: 'B', network: '192.168.20.0/24', gateway: '192.168.20.1' }];
    const r = newRouter();
    r.roas = { iface: 'Gi0/0', vlanIds: [10, bad, 5000], nativeVlan: 5000, helperAddress: '' };
    r.dhcp = [{ vlanId: bad, dns: '', domainName: '', excluded: [] }];
    p.devices = [r];
    const out = text(generateRouter(p, r));
    expect(out).not.toMatch(/null|NaN|5000/);
    expect(out).toContain('interface GigabitEthernet0/0.10');
    expect(out).not.toContain('ip dhcp pool');
  });
});

describe('VLAN 1 et 1002 à 1005 : toujours présents ou réservés (C1)', () => {
  function base() {
    const p = newProject('Lab', 'project');
    p.vlans = [{ id: 10, name: 'A', network: '192.168.10.0/24' }];
    const sw = newSwitch();
    sw.vlanIds = [10];
    sw.access = [{ ports: 'Fa0/1-10', vlanId: 10 }];
    sw.trunks = [{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1 }];
    p.devices = [sw];
    return { p, sw };
  }

  it('trunk natif 1 absent du plan : aucune ligne vlan 1', () => {
    const { p, sw } = base();
    const out = text(generateSwitch(p, sw));
    expect(out).not.toMatch(/^vlan 1$/m);
    expect(out).not.toContain('NATIF');
    expect(out).toContain(' switchport trunk native vlan 1');
    expect(out).toContain(' switchport trunk allowed vlan 1,10');
  });

  it('VLAN 1 dans le plan et sur le switch : pas de bloc vlan 1', () => {
    const { p, sw } = base();
    p.vlans.push({ id: 1, name: 'Defaut', network: '' });
    sw.vlanIds = [1, 10];
    expect(text(generateSwitch(p, sw))).not.toMatch(/^vlan 1$/m);
  });

  it('parking dans le VLAN 1 : pas de bloc vlan 1, mais les ports y sont rangés', () => {
    const { p, sw } = base();
    sw.trunks = [];
    sw.parkUnused = { vlanId: 1, name: 'Parking' };
    const blocks = generateSwitch(p, sw);
    const unused = blocks.find((b) => b.id === 'unused')!.lines;
    expect(unused).not.toContain('vlan 1');
    expect(unused).not.toContain(' name Parking');
    expect(unused).toContain(' switchport access vlan 1');
    expect(unused).toContain(' shutdown');
  });

  it('parking ou natif 1002 à 1005 : ignorés', () => {
    const { p, sw } = base();
    sw.parkUnused = { vlanId: 1002, name: 'X' };
    sw.trunks[0].nativeVlan = 1005;
    const out = text(generateSwitch(p, sw));
    expect(out).not.toMatch(/100[2-5]/);
    expect(out).not.toContain('native vlan');
  });
});
