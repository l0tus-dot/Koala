import { describe, expect, it } from 'vitest';
import { EXPLANATIONS } from '../../src/generators/cisco-ios/explanations';
import { generateDevice } from '../../src/generators/cisco-ios/index';
import { newRipConfig, ripActive, ripConfig, ripIfaces, ripLines, ripNetworks, ripPassives } from '../../src/generators/cisco-ios/rip';
import { newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';

function lab() {
  const p = newProject('Lab', 'project');
  p.vlans = [
    { id: 10, name: 'A', network: '172.16.10.0/24', gateway: '172.16.10.1' },
    { id: 20, name: 'B', network: '172.16.20.0/24', gateway: '172.16.20.1' },
  ];
  const r1 = newRouter('2911');
  const r2 = newRouter('2911');
  r1.interfaces = [
    { iface: 'Gi0/1', ip: '10.0.0.1/30', description: '', link: { deviceId: r2.id, iface: 'Gi0/0' } },
    { iface: 'Gi0/2', ip: '203.0.113.2/30', description: '', nat: 'outside' },
  ];
  r1.roas = { iface: 'Gi0/0', vlanIds: [10, 20], helperAddress: '' };
  r1.defaultRoute = '203.0.113.1';
  r2.interfaces = [{ iface: 'Gi0/0', ip: '10.0.0.2/30', description: '' }];
  p.devices = [r1, r2];
  r1.rip = { ...newRipConfig(p, r1), defaultOriginate: true };
  return { p, r1, r2 };
}

function labL3() {
  const p = newProject('Lab', 'project');
  p.vlans = [{ id: 10, name: 'A', network: '192.168.10.0/24', gateway: '192.168.10.254' }];
  const sw = newSwitch('3560-24PS');
  sw.vlanIds = [10];
  sw.mgmt = { vlanId: 99, ip: '192.168.99.2/24', defaultGateway: '' };
  sw.l3 = {
    ...newSwitchL3(),
    svis: [{ vlanId: 10, helperAddress: '' }],
    routedPorts: [{ iface: 'Gi0/1', ip: '10.0.0.2/30', description: '' }],
  };
  p.devices = [sw];
  sw.l3.rip = newRipConfig(p, sw);
  return { p, sw };
}
const passives = (lines: string[]) => lines.filter((l) => l.includes('passive-interface'));

describe('RIPv2 sur un routeur', () => {
  it('lignes attendues, juste après les routes', () => {
    const { p, r1 } = lab();
    const blocks = generateDevice(p, r1);
    expect(newRipConfig(p, r1).excluded).toEqual(['203.0.113.0']);
    expect(blocks.find((b) => b.id === 'rip')!.lines).toEqual(['router rip', ' version 2', ' no auto-summary',
      ' network 10.0.0.0', ' network 172.16.0.0',
      ' passive-interface GigabitEthernet0/0.10', ' passive-interface GigabitEthernet0/0.20',
      ' default-information originate', ' exit']);
    const ids = blocks.map((b) => b.id);
    expect(ids[ids.indexOf('routes') + 1]).toBe('rip');
    expect(ripNetworks(p, r1)).toEqual([
      { network: '10.0.0.0', announced: true }, { network: '203.0.113.0', announced: false }, { network: '172.16.0.0', announced: true }]);
    expect(ripIfaces(p, r1)[0]).toMatchObject({ iface: 'Gi0/1', name: 'GigabitEthernet0/1', outside: false, passive: false, link: { iface: 'Gi0/0' } });
  });

  it('default-information originate seulement si une route par défaut est écrite', () => {
    const { p, r1 } = lab();
    r1.defaultRoute = 'zz';
    expect(ripLines(p, r1)).not.toContain(' default-information originate');
    r1.staticRoutes = [{ network: '0.0.0.0/0', nextHop: '203.0.113.1' }];
    expect(ripLines(p, r1)).toContain(' default-information originate');
    r1.rip!.defaultOriginate = false;
    expect(ripLines(p, r1)).not.toContain(' default-information originate');
  });

  it('interface outside : ni annoncée ni active ; recochée, elle reste passive sans choix explicite', () => {
    const { p, r1 } = lab();
    expect(ripLines(p, r1).join()).not.toMatch(/203\.0\.113|0\/2/);
    expect(ripIfaces(p, r1)[1]).toMatchObject({ outside: true, passive: true, announced: false });
    r1.rip!.excluded = [];
    expect(passives(ripLines(p, r1))).toContain(' passive-interface GigabitEthernet0/2');
    r1.rip!.passive = [{ iface: 'Gi0/2', passive: false }];
    expect(passives(ripLines(p, r1))).not.toContain(' passive-interface GigabitEthernet0/2');
  });

  it('réseau partagé entre une interface outside et une autre : non exclu, outside passive', () => {
    const { p, r1 } = lab();
    r1.interfaces[1].ip = '10.9.0.1/30';
    r1.rip = newRipConfig(p, r1);
    expect(r1.rip.excluded).toEqual([]);
    expect(passives(ripLines(p, r1))).toContain(' passive-interface GigabitEthernet0/2');
  });

  it('lien non décrit ou cible disparue : active', () => {
    const { p, r1, r2 } = lab();
    r2.rip = newRipConfig(p, r2);
    expect(ripLines(p, r2)).toEqual(['router rip', ' version 2', ' no auto-summary', ' network 10.0.0.0', ' exit']);
    p.devices = [r1];
    expect(ripIfaces(p, r1)[0].passive).toBe(false);
  });

  it('relié à un switch : passive, sauf vers un port routé du 3560', () => {
    const { p, r1 } = lab();
    const { sw } = labL3();
    p.devices.push(sw);
    r1.interfaces[0].link = { deviceId: sw.id, iface: 'Gi0/1' };
    expect(ripIfaces(p, r1)[0].passive).toBe(false);
    r1.interfaces[0].link = { deviceId: sw.id, iface: 'Gi0/2' };
    expect(ripIfaces(p, r1)[0].passive).toBe(true);
    sw.model = '2960-24TT';
    r1.interfaces[0].link = { deviceId: sw.id, iface: 'Gi0/1' };
    expect(ripIfaces(p, r1)[0].passive).toBe(true);
  });

  it('interface saisie deux fois dont une outside : passive, réseaux des deux saisies décochés', () => {
    const { p, r1 } = lab();
    r1.interfaces[0].nat = 'outside';
    r1.interfaces.push({ iface: 'Gi0/1', ip: '192.0.2.1/30', description: '' });
    r1.rip = newRipConfig(p, r1);
    expect(ripIfaces(p, r1).filter((i) => i.iface === 'Gi0/1').map((i) => [i.outside, i.passive])).toEqual([[true, true], [true, true]]);
    expect(r1.rip.excluded).toEqual(['10.0.0.0', '203.0.113.0', '192.0.2.0']);
  });

  it('ripPassives : une entrée par interface écrite, passive si une entrée annoncée l’est', () => {
    const { p, r1 } = lab();
    const sw = newSwitch('2960-24TT');
    p.devices.push(sw);
    r1.interfaces = [
      r1.interfaces[0],
      { iface: 'Gi0/1', ip: '192.168.1.1/24', description: '', link: { deviceId: sw.id, iface: 'Fa0/1' } },
    ];
    r1.rip = { excluded: ['172.16.0.0'], passive: [], defaultOriginate: false };
    const one = { iface: 'Gi0/1', name: 'GigabitEthernet0/1' };
    expect(ripPassives(p, r1)).toEqual([{ ...one, passive: true, byDefault: true }]);
    r1.rip.passive = [{ iface: 'Gi0/1', passive: false }];
    expect(ripPassives(p, r1)).toEqual([{ ...one, passive: false, byDefault: true }]);
    // L'entrée reliée au switch n'est plus annoncée : elle ne compte pas.
    r1.rip = { excluded: ['172.16.0.0', '192.168.1.0'], passive: [], defaultOriginate: false };
    expect(ripPassives(p, r1)).toEqual([{ ...one, passive: false, byDefault: false }]);
  });

  it('interface physique du ROAS adressée : le lien du ROAS compte', () => {
    const { p, r1 } = lab();
    const { sw } = labL3();
    p.devices.push(sw);
    r1.interfaces.push({ iface: 'Gi0/0', ip: '192.168.1.1/24', description: '' });
    r1.roas!.link = { deviceId: sw.id, iface: 'Gi0/2' };
    expect(ripIfaces(p, r1).find((i) => i.iface === 'Gi0/0')!.passive).toBe(true);
  });

  it('un choix inverse le défaut dans les deux sens ; le premier doublon gagne', () => {
    const { p, r1 } = lab();
    r1.rip!.passive = [
      { iface: 'Gi0/1', passive: true }, { iface: 'Gi0/1', passive: false }, { iface: 'Gi0/0.10', passive: false }];
    expect(passives(ripLines(p, r1))).toEqual([' passive-interface GigabitEthernet0/1', ' passive-interface GigabitEthernet0/0.20']);
  });

  it('choix périmés ignorés', () => {
    const { p, r1 } = lab();
    const before = ripLines(p, r1);
    r1.rip!.excluded.push('198.51.100.0', 'zz');
    r1.rip!.passive = [{ iface: 'Gi0/7', passive: true }, { iface: 'Gi0/0.30', passive: true }];
    expect(ripLines(p, r1)).toEqual(before);
    r1.interfaces = [];
    r1.roas = undefined;
    expect(ripLines(p, r1)).toEqual([]);
  });

  it('réseau de classe partagé décoché : toutes ses interfaces sans passive-interface', () => {
    const { p, r1 } = lab();
    r1.rip!.excluded.push('172.16.0.0');
    expect(ripLines(p, r1)).toEqual(['router rip', ' version 2', ' no auto-summary', ' network 10.0.0.0', ' default-information originate', ' exit']);
    r1.rip!.excluded.push('10.0.0.0');
    expect(ripLines(p, r1)).toEqual([]);
  });

  it('adresse hors classes A, B, C : ignorée', () => {
    const { p, r1 } = lab();
    r1.interfaces[0].ip = '224.0.0.5/24';
    expect(ripNetworks(p, r1).map((n) => n.network)).toEqual(['203.0.113.0', '172.16.0.0']);
  });

  it('sans rip : aucun bloc', () => {
    const { p, r2 } = lab();
    expect(ripActive(r2)).toBe(false);
    expect(ripLines(p, r2)).toEqual([]);
    expect(generateDevice(p, r2).some((b) => b.id === 'rip')).toBe(false);
  });

  it('explication', () => {
    const { p, r1 } = lab();
    const text = generateDevice(p, r1).find((b) => b.id === 'rip')!.explanation;
    for (const s of ['30 s', 'classful', 'version 2', 'no auto-summary', 'discontigus', '15 sauts', 'passive', 'default-information originate', '« no network … »',
      '« no passive-interface … »', '« no default-information originate »', 'mais en reçoit encore']) {
      expect(text).toContain(s);
    }
  });
});

describe('RIPv2 sur un 3560', () => {
  it('SVI passives, administration comprise, port routé actif', () => {
    const { p, sw } = labL3();
    const blocks = generateDevice(p, sw);
    expect(blocks.find((b) => b.id === 'rip')!.lines).toEqual(['router rip', ' version 2', ' no auto-summary',
      ' network 192.168.99.0', ' network 192.168.10.0', ' network 10.0.0.0',
      ' passive-interface Vlan99', ' passive-interface Vlan10', ' exit']);
    const ids = blocks.map((b) => b.id);
    expect(ids[ids.indexOf('routes') + 1]).toBe('rip');
    expect(ripIfaces(p, sw).map((i) => i.iface)).toEqual(['Vlan99', 'Vlan10', 'Gi0/1']);
  });

  it('port routé relié à un trunk : passif ; relié à un port routé : actif', () => {
    const { p, sw } = labL3();
    const other = labL3().sw;
    p.devices.push(other);
    other.trunks = [{ iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 1 }];
    sw.l3!.routedPorts[0].link = { deviceId: other.id, iface: 'Gi0/2' };
    expect(passives(ripLines(p, sw))).toContain(' passive-interface GigabitEthernet0/1');
    sw.l3!.routedPorts[0].link = { deviceId: other.id, iface: 'Gi0/1' };
    expect(passives(ripLines(p, sw))).not.toContain(' passive-interface GigabitEthernet0/1');
  });

  it('explication routing : route par défaut statique ou apprise par RIP si RIP est actif', () => {
    const { p, sw } = labL3();
    const text = () => generateDevice(p, sw).find((b) => b.id === 'routing')!.explanation;
    expect(text()).toContain("c'est la route par défaut (« ip route 0.0.0.0 0.0.0.0 … » en statique, ou apprise par RIP) qui compte");
    delete sw.l3!.rip;
    expect(text()).toBe(EXPLANATIONS.routing.text);
    expect(text()).not.toContain('RIP');
    sw.l3!.rip = newRipConfig(p, sw);
    sw.l3!.ipRouting = false;
    expect(text()).not.toContain('RIP');
  });

  it('routage inactif, 2960 ou rip absent : aucune ligne', () => {
    const off = labL3();
    off.sw.l3!.ipRouting = false;
    expect(ripLines(off.p, off.sw)).toEqual([]);
    expect(generateDevice(off.p, off.sw).find((b) => b.id === 'rip')?.lines ?? []).toEqual([]);
    const l2 = labL3();
    l2.sw.model = '2960-24TT';
    expect(ripConfig(l2.sw)).toBeNull();
    expect(ripLines(l2.p, l2.sw)).toEqual([]);
    const none = labL3();
    delete none.sw.l3!.rip;
    expect(ripLines(none.p, none.sw)).toEqual([]);
  });
});
