import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios/index';
import { natAclValid, natOutsideIface, natSourceCandidates, validPort } from '../../src/generators/cisco-ios/router';
import { newNatConfig, newProject, newRouter } from '../../src/model/factories';
import type { Block } from '../../src/generators/types';
import type { NatStatic } from '../../src/model/types';

function lycee() {
  const project = newProject('Lycée', 'project');
  project.vlans = [
    { id: 10, name: 'A', network: '172.16.0.192/27', gateway: '172.16.0.193' },
    { id: 20, name: 'B', network: '172.16.0.128/26', gateway: '172.16.0.129' },
    { id: 30, name: 'C', network: '172.16.0.0/25', gateway: '172.16.0.1' },
  ];
  const r = newRouter('2911');
  r.interfaces = [{ iface: 'Gi0/1', ip: '203.0.113.2/30', description: '', nat: 'outside' }];
  r.roas = { iface: 'Gi0/0', vlanIds: [10, 20, 30], nativeVlan: 99, helperAddress: '', natInside: true };
  r.defaultRoute = '203.0.113.1';
  r.nat = {
    pat: true, aclNumber: 1,
    sources: ['172.16.0.0/25', '172.16.0.128/26', '172.16.0.192/27'],
    statics: [{ protocol: 'tcp', localIp: '172.16.0.200', localPort: 80, publicIp: '203.0.113.2', publicPort: 80 }],
  };
  project.devices = [r];
  return { project, r };
}
const get = (blocks: Block[], id: string) => blocks.find((b) => b.id === id)!.lines;
const stat = (o: Partial<NatStatic>): NatStatic => ({ protocol: 'ip', localIp: '172.16.0.200', localPort: null, publicIp: '203.0.113.5', publicPort: null, ...o });

describe('génération NAT', () => {
  it('explication : le NAT statique n\'est cité que si une ligne statique est écrite', () => {
    const { project, r } = lycee();
    const text = () => generateDevice(project, r).find((b) => b.id === 'nat')!.explanation;
    expect(text()).toContain('Un NAT statique');
    r.nat!.statics = [stat({ localIp: 'zz' })];
    expect(text()).not.toContain('NAT statique');
    r.nat!.statics = [];
    expect(text()).not.toContain('NAT statique');
    expect(text()).toContain('overload');
  });

  it('écrit ACL, PAT et NAT statique, et marque les interfaces', () => {
    const { project, r } = lycee();
    const blocks = generateDevice(project, r);
    expect(get(blocks, 'nat')).toEqual([
      'no access-list 1',
      'access-list 1 permit 172.16.0.0 0.0.0.127',
      'access-list 1 permit 172.16.0.128 0.0.0.63',
      'access-list 1 permit 172.16.0.192 0.0.0.31',
      'ip nat inside source list 1 interface GigabitEthernet0/1 overload',
      'ip nat inside source static tcp 172.16.0.200 80 203.0.113.2 80',
    ]);
    const ifaces = get(blocks, 'interfaces');
    expect(ifaces.indexOf(' ip nat outside')).toBe(ifaces.indexOf(' no shutdown') - 1);
    const roas = get(blocks, 'roas');
    expect(roas.filter((l) => l === ' ip nat inside')).toHaveLength(3);
    roas.forEach((l, i) => { if (l === ' ip nat inside') expect(roas[i + 1]).toBe(' exit'); });
    const nativeStart = roas.indexOf('interface GigabitEthernet0/0.99');
    expect(nativeStart).toBeGreaterThan(-1);
    expect(roas.slice(nativeStart)).not.toContain(' ip nat inside');
    expect(blocks.map((b) => b.id).slice(-5)).toEqual(['routes', 'acl', 'nat', 'vty', 'save']);
  });

  it('static ip sans port', () => {
    const { project, r } = lycee();
    r.nat!.statics = [stat({})];
    expect(get(generateDevice(project, r), 'nat').at(-1)).toBe('ip nat inside source static 172.16.0.200 203.0.113.5');
  });

  it('omet une static tcp avec un seul port, ou un port invalide', () => {
    const { project, r } = lycee();
    r.nat!.statics = [stat({ protocol: 'tcp', localPort: 80 }), stat({ protocol: 'udp', localPort: 0, publicPort: 53 }), stat({ localIp: 'x' })];
    expect(get(generateDevice(project, r), 'nat').some((l) => l.includes('static'))).toBe(false);
  });

  it('pat sans interface outside : ACL écrite, pas de ligne overload', () => {
    const { project, r } = lycee();
    r.interfaces[0].nat = undefined;
    const lines = get(generateDevice(project, r), 'nat');
    expect(lines).toContain('access-list 1 permit 172.16.0.0 0.0.0.127');
    expect(lines.some((l) => l.includes('overload'))).toBe(false);
  });

  it('normalise une source mal alignée et ignore une source illisible', () => {
    const { project, r } = lycee();
    r.nat!.sources = ['172.16.0.5/24', 'abc'];
    expect(get(generateDevice(project, r), 'nat').slice(0, 2)).toEqual(['no access-list 1', 'access-list 1 permit 172.16.0.0 0.0.0.255']);
  });

  it('pat désactivé : seulement les statics', () => {
    const { project, r } = lycee();
    r.nat!.pat = false;
    expect(get(generateDevice(project, r), 'nat')).toEqual(['ip nat inside source static tcp 172.16.0.200 80 203.0.113.2 80']);
  });

  it('aclNumber hors 1-99 : ni ACL ni overload, statics conservées', () => {
    for (const n of [0, 100]) {
      const { project, r } = lycee();
      r.nat!.aclNumber = n;
      expect(get(generateDevice(project, r), 'nat')).toEqual(['ip nat inside source static tcp 172.16.0.200 80 203.0.113.2 80']);
    }
  });

  it('protocole inconnu : static omise', () => {
    const { project, r } = lycee();
    r.nat!.statics = [{ ...stat({}), protocol: 'icmp' as unknown as 'ip' }];
    expect(get(generateDevice(project, r), 'nat').some((l) => l.includes('static'))).toBe(false);
  });

  it('routeur sans nat : bloc vide, aucune ligne ip nat', () => {
    const { project, r } = lycee();
    r.nat = undefined; r.interfaces[0].nat = undefined; r.roas!.natInside = false;
    const blocks = generateDevice(project, r);
    expect(get(blocks, 'nat')).toEqual([]);
    expect(blocks.flatMap((b) => b.lines).some((l) => l.includes('ip nat'))).toBe(false);
    r.nat = newNatConfig();
    expect(get(generateDevice(project, r), 'nat')).toEqual([]);
  });

  it('natSourceCandidates : inside d\'abord, puis VLANs, sans doublon', () => {
    const { project, r } = lycee();
    expect(natSourceCandidates(project, r)).toEqual(['172.16.0.192/27', '172.16.0.128/26', '172.16.0.0/25']);
    r.roas!.natInside = false;
    project.vlans.push({ id: 40, name: 'D', network: '10.0.0.0/24' });
    expect(natSourceCandidates(project, r)).toEqual(['172.16.0.192/27', '172.16.0.128/26', '172.16.0.0/25', '10.0.0.0/24']);
  });
});

describe('aides NAT partagées avec la validation', () => {
  it('natAclValid : entier de 1 à 99', () => {
    expect([1, 50, 99].map(natAclValid)).toEqual([true, true, true]);
    expect([0, 100, 1.5, Number.NaN, null as never].map(natAclValid)).toEqual([false, false, false, false, false]);
  });

  it('validPort : entier de 1 à 65535', () => {
    expect([1, 80, 65535].map(validPort)).toEqual([true, true, true]);
    expect([0, 65536, 80.5, null, '80', Number.NaN].map(validPort)).toEqual([false, false, false, false, false, false]);
  });

  it('natOutsideIface : la première interface outside au nom valide', () => {
    const { r } = lycee();
    expect(natOutsideIface(r)).toBe(r.interfaces[0]);
    r.interfaces.unshift({ iface: 'Gi9/9', ip: '198.51.100.2/30', description: '', nat: 'outside' });
    expect(natOutsideIface(r)).toBe(r.interfaces[1]);
    r.interfaces[1].nat = 'inside';
    expect(natOutsideIface(r)).toBeUndefined();
  });
});
