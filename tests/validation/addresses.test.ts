import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios';
import { newProject, newRouter } from '../../src/model/factories';
import type { Project } from '../../src/model/types';
import { validateProject } from '../../src/validation';
import { codes, r1, sw1, validProject, withDefect } from './helpers';

const only = (code: string, mutate: (p: Project) => void) => withDefect(mutate).filter((a) => a.code === code);

describe('ip-not-host (I2)', () => {
  it.each([
    ['adresse réseau', 'interfaces[0].ip', (p: Project) => { r1(p).interfaces[0].ip = '10.0.0.0/30'; }],
    ['adresse de diffusion', 'interfaces[0].ip', (p: Project) => { r1(p).interfaces[0].ip = '10.0.0.3/30'; }],
    ['/31', 'interfaces[0].ip', (p: Project) => { r1(p).interfaces[0].ip = '10.0.0.1/31'; }],
    ['/32', 'interfaces[0].ip', (p: Project) => { r1(p).interfaces[0].ip = '10.0.0.1/32'; }],
    ['/0', 'interfaces[0].ip', (p: Project) => { r1(p).interfaces[0].ip = '10.0.0.1/0'; }],
    ['SVI réseau', 'mgmt.ip', (p: Project) => { sw1(p).mgmt!.ip = '192.168.10.0/24'; }],
    ['SVI /32', 'mgmt.ip', (p: Project) => { sw1(p).mgmt!.ip = '192.168.10.2/32'; }],
    ['passerelle = réseau', 'vlans[0].gateway', (p: Project) => { p.vlans[0].gateway = '192.168.10.0'; }],
    ['passerelle = diffusion', 'vlans[1].gateway', (p: Project) => { p.vlans[1].gateway = '192.168.20.255'; }],
  ])('%s', (_name, field, mutate) => {
    const hit = only('ip-not-host', mutate);
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatchObject({ field, level: 'error' });
  });

  it('message clair qui nomme l’équipement et l’interface', () => {
    const [a] = only('ip-not-host', (p) => { r1(p).interfaces[0].ip = '10.0.0.3/30'; });
    expect(a.message).toContain('R1');
    expect(a.message).toContain('Gi0/1');
    expect(a.message).toContain('diffusion');
  });
});

describe('iface-overlap (I2)', () => {
  it('deux interfaces physiques dans le même réseau', () => {
    const a = withDefect((p) => { r1(p).interfaces.push({ iface: 'Gi0/2', ip: '10.0.0.2/30', description: '' }); });
    expect(codes(a)).toEqual(['iface-overlap']);
    expect(a[0]).toMatchObject({ deviceId: 'r1', field: 'interfaces[1].ip', level: 'error' });
    expect(a[0].message).toContain('Gi0/1');
    expect(a[0].message).toContain('Gi0/2');
  });

  it('interface physique et sous-interface ROAS', () => {
    const hit = only('iface-overlap', (p) => { r1(p).interfaces[0].ip = '192.168.20.5/24'; });
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatchObject({ field: 'roas.vlanIds' });
  });

  it('deux sous-interfaces ROAS', () => {
    const hit = only('iface-overlap', (p) => {
      p.vlans[1].network = '192.168.10.128/25';
      p.vlans[1].gateway = '192.168.10.129';
    });
    expect(hit).toHaveLength(1);
    expect(hit[0].message).toContain('VLAN 20');
  });
});

describe('interface physique passerelle d’un VLAN (I3)', () => {
  function project(): Project {
    const p = newProject('Lab', 'project');
    p.vlans = [{ id: 10, name: 'LAN', network: '192.168.10.0/24', gateway: '192.168.10.1' }];
    const r = newRouter('1941');
    r.id = 'r1';
    r.hostname = 'R1';
    r.interfaces = [{ iface: 'Gi0/0', ip: '192.168.10.1/24', description: '' }];
    r.security.enableSecret = 'a';
    r.security.consolePassword = 'b';
    r.security.vtyPassword = 'c';
    p.devices = [r];
    return p;
  }

  it('ni ip-duplicate ni gateway-unserved', () => {
    expect(validateProject(project())).toEqual([]);
  });

  it('gateway-served-twice si un autre routeur dessert aussi le VLAN', () => {
    const p = project();
    const r2 = structuredClone(p.devices[0]);
    r2.id = 'r2';
    r2.hostname = 'R2';
    if (r2.kind === 'router') {
      r2.interfaces = [];
      r2.roas = { iface: 'Gi0/1', vlanIds: [10], helperAddress: '' };
    }
    p.devices.push(r2);
    expect(codes(validateProject(p))).toEqual(['gateway-served-twice']);
  });

  it('deux interfaces avec la même adresse restent signalées', () => {
    const p = project();
    const r = p.devices[0];
    if (r.kind === 'router') r.interfaces.push({ iface: 'Gi0/1', ip: '192.168.10.1/24', description: '' });
    expect(codes(validateProject(p))).toContain('ip-duplicate');
  });
});

describe('interface physique passerelle : routeur compté une fois, même préfixe exigé', () => {
  function base(): Project {
    const p = newProject('Lab', 'project');
    p.vlans = [{ id: 10, name: 'LAN', network: '192.168.10.0/24', gateway: '192.168.10.1' }];
    const r = newRouter('1941');
    r.id = 'r1';
    r.hostname = 'R1';
    r.interfaces = [{ iface: 'Gi0/0', ip: '192.168.10.1/24', description: '' }];
    r.security.enableSecret = 'a';
    r.security.consolePassword = 'b';
    r.security.vtyPassword = 'c';
    p.devices = [r];
    return p;
  }

  it('même routeur par le ROAS et une interface physique : pas de gateway-served-twice', () => {
    const p = base();
    const r = p.devices[0];
    if (r.kind === 'router') r.roas = { iface: 'Gi0/1', vlanIds: [10], helperAddress: '' };
    expect(codes(validateProject(p))).not.toContain('gateway-served-twice');
  });

  it('préfixe différent de celui du VLAN : ne dessert pas le VLAN, et c’est le masque qui est signalé', () => {
    const p = base();
    const r = p.devices[0];
    if (r.kind === 'router') r.interfaces[0].ip = '192.168.10.1/25';
    const a = validateProject(p);
    const c = codes(a);
    expect(c).toContain('gateway-mask-mismatch');
    expect(a.find((x) => x.code === 'gateway-mask-mismatch')!.field).toBe('interfaces[0].ip');
    // Ni « adresse en double » ni « aucun routeur ne porte la passerelle » : ils cachaient la vraie cause.
    expect(c).not.toContain('ip-duplicate');
    expect(c).not.toContain('gateway-unserved');
  });
});

describe('ip-not-host : premier octet inutilisable', () => {
  it.each([
    ['0.0.0.1/24', 'commence par 0'], ['127.0.0.1/8', 'boucle locale'], ['224.0.0.5/24', 'multicast'],
    ['240.0.0.1/24', 'réservée'], ['0.0.0.0/24', 'commence par 0'],
  ])('%s', (ip, why) => {
    const a = withDefect((p) => { r1(p).interfaces[0].ip = ip; });
    expect(a.map((x) => [x.code, x.field])).toEqual([['ip-not-host', 'interfaces[0].ip']]);
    expect(a[0].message).toContain(why);
    const p = validProject();
    r1(p).interfaces[0].ip = ip;
    expect(generateDevice(p, r1(p)).flatMap((b) => b.lines).join('\n')).not.toContain(ip.split('/')[0]);
  });
});

describe('ip-invalid : exemple de format selon le champ', () => {
  const message = (mutate: (p: Project) => void) => withDefect(mutate).find((a) => a.code === 'ip-invalid')!.message;

  it('réseau : adresse de réseau en exemple ; interface : adresse d’hôte', () => {
    expect(message((p) => { p.vlans[0].network = 'abc'; })).toContain('(attendu : 192.168.10.0/24)');
    expect(message((p) => { r1(p).staticRoutes = [{ network: 'abc', nextHop: '10.0.0.2' }]; })).toContain('(attendu : 192.168.10.0/24)');
    expect(message((p) => { r1(p).interfaces[0].ip = 'abc'; })).toContain('(attendu : 192.168.10.2/24)');
    expect(message((p) => { sw1(p).mgmt!.ip = 'abc'; })).toContain('(attendu : 192.168.10.2/24)');
  });
});
