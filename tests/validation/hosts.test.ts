import { describe, expect, it } from 'vitest';
import { formatIp } from '../../src/addressing/ip';
import { newHost, newRouter, newSwitchL3 } from '../../src/model/factories';
import type { Host, Project } from '../../src/model/types';
import { validateProject } from '../../src/validation';
import { hostNet } from '../../src/validation/host-net';
import { mgmtAddresses } from '../../src/ui/forms/helpers';
import { codes, r1, sw1, validProject } from './helpers';

const host = (x: Partial<Host> = {}): Host => ({ ...newHost('pc'), id: 'h1', name: 'PC1', link: { deviceId: 'sw1', iface: 'Fa0/1' }, ...x });
const fixed = (ip: string, x: Partial<Host> = {}): Host => host({ dhcp: false, ip, ...x });
/** Projet sans alerte, plus ces machines. */
const lab = (...hosts: Host[]): Project => ({ ...validProject(), hosts });
const alerts = (p: Project) => validateProject(p);
const ip = (n: number | null | undefined) => (n == null ? null : formatIp(n));
const sheet = (p: Project, h = p.hosts![0]) => {
  const n = hostNet(p, h);
  return { why: n.why, vlan: n.vlan?.id, prefix: n.net?.prefix, gateway: ip(n.gateway), dns: n.dns, ranges: n.ranges.map((r) => `${ip(r.from)}-${ip(r.to)}`) };
};

describe('hostNet : ce qu’une machine reçoit de son port', () => {
  it('port d’accès : réseau, passerelle et DNS du VLAN, plages DHCP sans les exclusions', () => {
    const p = lab(host());
    r1(p).dhcp[0].excluded.push({ from: '192.168.10.100', to: '192.168.10.110' });
    expect(sheet(p)).toEqual({ why: null, vlan: 10, prefix: 24, gateway: '192.168.10.1', dns: '8.8.8.8', ranges: ['192.168.10.11-192.168.10.99', '192.168.10.111-192.168.10.254'] });
  });

  it('DNS saisi : il l’emporte en adresse fixe, pas en DHCP ; VLAN sans pool : ni DNS ni plage', () => {
    expect(sheet(lab(host({ dhcp: false, dns: ' 1.1.1.1 ' }))).dns).toBe('1.1.1.1');
    expect(sheet(lab(host({ dns: ' 1.1.1.1 ' }))).dns).toBe('8.8.8.8');
    expect(sheet(lab(host({ link: { deviceId: 'sw1', iface: 'fa0/11' } })))).toMatchObject({ why: null, vlan: 20, dns: '', ranges: [] });
  });

  it('port de routeur : le réseau de l’interface, et le VLAN du plan s’il est le même', () => {
    const p = lab(host({ link: { deviceId: 'r1', iface: 'Gi0/2' } }));
    expect(sheet(p).why).toMatch(/pas d'adresse/);
    r1(p).interfaces.push({ iface: 'Gi0/2', ip: '172.20.0.1/16', description: '' });
    expect(sheet(p)).toMatchObject({ why: null, vlan: undefined, prefix: 16, gateway: '172.20.0.1' });
  });

  it.each([
    ['aucun branchement', (h: Host) => { delete h.link; }, /branchée à aucun port/],
    ['équipement disparu', (h: Host) => { h.link!.deviceId = 'x'; }, /n'existe plus/],
    ['port inconnu du modèle', (h: Host) => { h.link!.iface = 'Gi9/9'; }, /n'existe pas/],
    ['trunk', (h: Host) => { h.link!.iface = 'Gi0/1'; }, /trunk/],
    ['router-on-a-stick', (h: Host) => { h.link = { deviceId: 'r1', iface: 'Gi0/0' }; }, /trunk/],
    ['port sans VLAN', (h: Host) => { h.link!.iface = 'Fa0/24'; }, /aucun VLAN/],
  ])('%s : dit pourquoi, sans réseau', (_, change, why) => {
    const h = host();
    change(h);
    expect(sheet(lab(h))).toMatchObject({ why: expect.stringMatching(why), prefix: undefined, gateway: null, ranges: [] });
  });
});

describe('alertes des machines', () => {
  it('machines justes : aucune alerte', () => {
    expect(codes(alerts(lab(host(), fixed('192.168.10.5', { id: 'h2', name: 'SRV', link: { deviceId: 'sw1', iface: 'Fa0/2' } }))))).toEqual([]);
  });

  it.each([
    ['débranchée', host({ link: undefined }), 'host-unplugged', 'warning'],
    ['sur un trunk', host({ link: { deviceId: 'sw1', iface: 'Gi0/1' } }), 'host-port', 'error'],
    ['adresse absente', fixed(''), 'host-ip', 'error'],
    ['hors du réseau', fixed('192.168.20.5'), 'host-ip', 'error'],
    ['adresse du réseau', fixed('192.168.10.0'), 'host-ip', 'error'],
    ['adresse de diffusion', fixed('192.168.10.255'), 'host-ip', 'error'],
    ['illisible', fixed('192.168.10'), 'ip-invalid', 'error'],
    ['DNS illisible', host({ dns: 'google' }), 'ip-invalid', 'error'],
    ['DHCP sans pool', host({ link: { deviceId: 'sw1', iface: 'Fa0/11' } }), 'host-no-dhcp', 'error'],
    ['celle de la passerelle', fixed('192.168.10.1'), 'ip-duplicate', 'error'],
    ['celle du switch', fixed('192.168.10.2'), 'ip-duplicate', 'error'],
  ])('%s', (_, h, code, level) => {
    const list = alerts(lab(h));
    expect(list.map((a) => [a.code, a.level, a.deviceId])).toEqual([[code, level, 'h1']]);
    expect(list[0].message).toContain('PC1');
  });

  it('première et dernière adresses d’hôte : acceptées', () => {
    const p = lab(fixed('192.168.20.2', { link: { deviceId: 'sw1', iface: 'Fa0/11' } }), fixed('192.168.20.254', { id: 'h2', link: { deviceId: 'sw1', iface: 'Fa0/12' } }));
    expect(codes(alerts(p))).toEqual([]);
  });

  it('VLAN sans réseau au plan : le dit une fois', () => {
    const p = lab(host({ link: { deviceId: 'sw1', iface: 'Fa0/11' } }));
    Object.assign(p.vlans[1], { network: '', gateway: '' });
    expect(alerts(p).filter((a) => a.deviceId === 'h1').map((a) => a.code)).toEqual(['host-no-network']);
  });

  it('deux machines sur le même port, ou un câble déjà dessus', () => {
    const two = alerts(lab(host(), host({ id: 'h2', name: 'PC2', link: { deviceId: 'sw1', iface: 'fa0/1' } })));
    expect(two.map((a) => [a.code, a.deviceId])).toEqual([['host-port', 'h2']]);
    expect(two[0].message).toContain('PC1');
    const p = lab(host({ link: { deviceId: 'r1', iface: 'Gi0/1' } }));
    const r2 = { ...newRouter(), id: 'r2', hostname: 'R2' };
    r2.interfaces = [{ iface: 'Gi0/0', ip: '10.0.0.2/30', description: '', link: { deviceId: 'r1', iface: 'Gi0/1' } }];
    p.devices.push(r2);
    expect(alerts(p).filter((a) => a.deviceId === 'h1').map((a) => a.code)).toContain('host-port');
  });

  it('port en double dans le formulaire : la dernière ligne compte, comme dans la configuration', () => {
    const p = lab(host());
    sw1(p).access.push({ ports: 'Fa0/1', vlanId: 20 });
    expect(sheet(p).vlan).toBe(20);
  });

  it('adresse fixe distribuée aussi par le DHCP : « Exclure » règle l’alerte', () => {
    const p = lab(fixed('192.168.10.50'));
    const [a, ...rest] = alerts(p);
    expect([a.code, a.level, rest]).toEqual(['dhcp-fixed-not-excluded', 'warning', []]);
    expect(a.fix?.label).toBe('Exclure 192.168.10.50');
    a.fix!.apply(p);
    expect(r1(p).dhcp[0].excluded.at(-1)).toEqual({ from: '192.168.10.50', to: '192.168.10.50' });
    expect(alerts(p)).toEqual([]);
  });

  it('deux équipements distribuent le même VLAN : chacun a son alerte et sa correction', () => {
    const p = lab(fixed('192.168.10.50'));
    Object.assign(sw1(p), { model: '3560-24PS', l3: { ...newSwitchL3(), dhcp: [structuredClone(r1(p).dhcp[0])] } });
    const mine = () => alerts(p).filter((a) => a.code === 'dhcp-fixed-not-excluded');
    expect(mine().map((a) => a.deviceId).sort()).toEqual(['r1', 'sw1']);
    mine().find((a) => a.deviceId === 'sw1')!.fix!.apply(p);
    expect((sw1(p) as any).l3.dhcp[0].excluded).toHaveLength(2);
    expect(r1(p).dhcp[0].excluded).toHaveLength(1);
    mine()[0].fix!.apply(p);
    expect(mine()).toEqual([]);
  });

  it('dernière adresse encore distribuée : l’exclure viderait le pool, ce n’est pas proposé', () => {
    const p = lab(fixed('192.168.10.50'));
    r1(p).dhcp[0].excluded = [{ from: '192.168.10.1', to: '192.168.10.49' }, { from: '192.168.10.51', to: '192.168.10.254' }];
    expect(alerts(p).map((a) => [a.code, a.fix])).toEqual([['dhcp-fixed-not-excluded', undefined]]);
  });

  it('beaucoup de machines à exclure : la validation reste rapide', () => {
    const p = validProject();
    p.vlans[0].network = '10.0.0.0/16';
    p.vlans[0].gateway = '10.0.0.1';
    Object.assign(sw1(p), { mgmt: undefined });
    r1(p).dhcp[0].excluded = [{ from: '10.0.0.1', to: '10.0.0.1' }];
    p.hosts = Array.from({ length: 300 }, (_, i) => fixed(`10.0.${1 + (i >> 7)}.${1 + (i & 127)}`, { id: `h${i}`, name: `PC${i}` }));
    const start = performance.now();
    const list = alerts(p).filter((a) => a.code === 'dhcp-fixed-not-excluded');
    expect(list).toHaveLength(300);
    expect(list.every((a) => a.fix)).toBe(true);
    // Un essai par correction prendrait des secondes.
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it.each([
    ['se chevauchent', [['192.168.10.1', '192.168.10.30'], ['192.168.10.20', '192.168.10.40']], ['192.168.10.41-192.168.10.254']],
    ['débordent', [['192.168.9.200', '192.168.10.9'], ['192.168.10.200', '192.168.11.9']], ['192.168.10.10-192.168.10.199']],
    ['couvrent tout', [['192.168.10.0', '192.168.10.255']], []],
    ['aucune', [], ['192.168.10.1-192.168.10.254']],
  ])('exclusions : %s', (_, list, ranges) => {
    const p = lab(host());
    r1(p).dhcp[0].excluded = list.map(([from, to]) => ({ from, to }));
    expect(sheet(p).ranges).toEqual(ranges);
  });

  it('réseau d’un port de routeur en /30 : ses deux adresses seulement', () => {
    const p = lab(fixed('10.9.9.2', { link: { deviceId: 'r1', iface: 'Gi0/2' } }));
    r1(p).interfaces.push({ iface: 'Gi0/2', ip: '10.9.9.1/30', description: '' });
    const mine = () => alerts(p).filter((a) => a.deviceId === 'h1').map((a) => a.code);
    expect(mine()).toEqual([]);
    p.hosts![0].ip = '10.9.9.3';
    expect(mine()).toEqual(['host-ip']);
    r1(p).interfaces.at(-1)!.ip = '10.9.9.1/31';
    expect(mine()).toEqual(['host-no-network']);
  });

  it('un serveur à adresse fixe dans le même réseau peut distribuer : avertissement, qui le nomme', () => {
    const srv = fixed('192.168.20.5', { kind: 'server', id: 'h2', name: 'SRV1', link: { deviceId: 'sw1', iface: 'Fa0/12' } });
    const [a, ...rest] = alerts(lab(host({ link: { deviceId: 'sw1', iface: 'Fa0/11' } }), srv));
    expect([a.code, a.level, rest]).toEqual(['host-no-dhcp', 'warning', []]);
    expect(a.message).toContain('SRV1');
  });

  it('DHCP sur un port de routeur hors du plan : le conseil commence par le plan', () => {
    const p = lab(host({ link: { deviceId: 'r1', iface: 'Gi0/2' } }));
    r1(p).interfaces.push({ iface: 'Gi0/2', ip: '172.20.0.1/16', description: '' });
    expect(alerts(p).find((a) => a.code === 'host-no-dhcp')!.message).toMatch(/plan d'adressage/);
  });

  it('ligne de port ignorée par la configuration (VLAN absent du plan) : la fiche l’ignore aussi', () => {
    const p = lab(host());
    sw1(p).access.push({ ports: 'Fa0/1', vlanId: 99 });
    expect(sheet(p).vlan).toBe(10);
    sw1(p).access = [{ ports: 'Fa0/1', vlanId: 99 }];
    expect(sheet(p).why).toMatch(/VLAN 99/);
  });

  it('VLAN sans réseau : pas d’adresse à calculer, mais le VLAN est connu', () => {
    const p = lab(host());
    p.vlans[0].network = '';
    const n = hostNet(p, p.hosts![0]);
    expect([n.cause, n.vlan?.id]).toEqual(['host-no-network', 10]);
  });

  it('adresse d’administration proposée : pas celle d’une machine', () => {
    const p = lab(fixed('192.168.10.2'));
    const sw = sw1(p);
    sw.mgmt = undefined;
    expect(mgmtAddresses(p, sw, { ip: '', defaultGateway: '' }, 10).ip).toBe('192.168.10.3/24');
  });

  it('DHCP relayé vers un vrai serveur : c’est lui qui distribue, pas d’alerte sur la machine', () => {
    const p = lab(host({ link: { deviceId: 'sw1', iface: 'Fa0/11' } }));
    r1(p).roas!.helperAddress = '192.168.10.9';
    expect(alerts(p).filter((a) => a.deviceId === 'h1')).toEqual([]);
  });

  it('adresse d’administration d’un switch distribuée par le DHCP : même correction en un clic', () => {
    const p = lab();
    r1(p).dhcp[0].excluded = [{ from: '192.168.10.1', to: '192.168.10.1' }];
    const a = alerts(p).find((x) => x.code === 'dhcp-fixed-not-excluded')!;
    expect(a.fix?.label).toBe('Exclure 192.168.10.2');
    a.fix!.apply(p);
    expect(codes(alerts(p))).toEqual([]);
  });

  it('adresse gardée d’une machine passée en DHCP : ignorée', () => {
    expect(alerts(lab(host({ ip: '192.168.10.1' })))).toEqual([]);
  });
});
