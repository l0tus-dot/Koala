import { describe, expect, it } from 'vitest';
import { newRouter, newSwitch } from '../../src/model/factories';
import type { Project } from '../../src/model/types';
import { validateProject } from '../../src/validation';
import { codes, r1, sw1, validProject, withDefect } from './helpers';

describe('règles des passerelles', () => {
  it('roas-vlan-no-gateway : VLAN coché sur le ROAS sans passerelle', () => {
    const a = withDefect((p) => { delete p.vlans[1].gateway; });
    expect(codes(a)).toEqual(['roas-vlan-no-gateway']);
    expect(a[0].deviceId).toBe('r1');
  });

  it('gateway-unserved : VLAN avec passerelle qu\'aucun routeur ne dessert', () => {
    const a = withDefect((p) => { r1(p).roas!.vlanIds = [10]; });
    expect(codes(a)).toEqual(['gateway-unserved']);
    expect(a[0].level).toBe('warning');
  });

  it('gateway-unserved : pas d\'alerte sans routeur', () => {
    const p = validProject();
    p.devices = [sw1(p)];
    sw1(p).trunks[0].link = undefined;
    expect(codes(validateProject(p))).toEqual([]);
  });

  it('gateway-unserved : pas d\'alerte en mode single avec un seul switch', () => {
    const p = validProject();
    p.mode = 'single';
    const sw = newSwitch();
    sw.hostname = 'SW1';
    sw.security.enableSecret = 'a';
    sw.security.consolePassword = 'b';
    sw.security.vtyPassword = 'c';
    p.devices = [sw];
    expect(validateProject(p).map((x) => x.code)).not.toContain('gateway-unserved');
    expect(codes(validateProject(p))).toEqual([]);
  });

  it('gateway-served-twice : VLAN desservi par deux routeurs', () => {
    const a = withDefect((p) => {
      const r2 = newRouter();
      r2.id = 'r2';
      r2.hostname = 'R2';
      r2.security.enableSecret = 'a';
      r2.security.consolePassword = 'b';
      r2.security.vtyPassword = 'c';
      r2.roas = { iface: 'Gi0/0', vlanIds: [20], helperAddress: '' };
      p.devices.push(r2);
    });
    expect(codes(a)).toEqual(['gateway-served-twice']);
    expect(a[0].deviceId).toBe('r2');
  });

  const second = (p: Project, vlanIds: number[], nativeVlan?: number) => {
    const r2 = newRouter();
    Object.assign(r2, { id: 'r2', hostname: 'R2' });
    Object.assign(r2.security, { enableSecret: 'a', consolePassword: 'b', vtyPassword: 'c' });
    r2.roas = { iface: 'Gi0/0', vlanIds, nativeVlan, helperAddress: '' };
    p.devices.push(r2);
  };

  it('gateway-served-twice : VLAN en double dans le plan, une seule alerte', () => {
    const a = withDefect((p) => {
      second(p, [20]);
      p.vlans.push({ id: 20, name: 'Bis', network: '192.168.21.0/24', gateway: '192.168.21.1' });
    });
    expect(codes(a).filter((c) => c === 'gateway-served-twice')).toHaveLength(1);
  });

  it('gateway-served-twice : le VLAN natif du ROAS compte, même hors de vlanIds', () => {
    expect(codes(withDefect((p) => second(p, [], 20)))).toContain('gateway-served-twice');
  });
});

describe('vlan-no-network : passerelle sans réseau', () => {
  const list = (mutate: (p: Project) => void) => withDefect(mutate).map((a) => [a.level, a.code, a.field]);

  it('utilisé par le ROAS, par un pool DHCP, ou les deux : une seule alerte, sur le plan', () => {
    const both = withDefect((p) => { p.vlans[0].network = ' '; });
    expect(both.map((a) => [a.level, a.code, a.field])).toEqual([['error', 'vlan-no-network', 'vlans[0].network']]);
    expect(both[0].message).toContain('R1 (router-on-a-stick, pool DHCP)');
    const roas = withDefect((p) => { p.vlans[1].network = ''; });
    expect(roas.map((a) => [a.code, a.field])).toEqual([['vlan-no-network', 'vlans[1].network']]);
    expect(roas[0].message).toContain('R1 (router-on-a-stick)');
    const pool = withDefect((p) => {
      p.vlans.push({ id: 30, name: 'X', network: '', gateway: '10.0.0.1' });
      r1(p).dhcp.push({ vlanId: 30, dns: '', domainName: '', excluded: [] });
    });
    expect(pool.map((a) => a.code)).toContain('vlan-no-network');
  });

  it('VLAN natif du ROAS', () => {
    expect(list((p) => {
      p.vlans.push({ id: 99, name: 'N', network: '', gateway: '192.168.99.1' });
      r1(p).roas!.nativeVlan = 99;
      sw1(p).trunks[0].nativeVlan = 99;
      sw1(p).vlanIds.push(99);
    })).toEqual([['error', 'vlan-no-network', 'vlans[2].network']]);
  });

  it('rien si le réseau est illisible (ip-invalid), refusé (ip-not-host), sans passerelle ou inutilisé', () => {
    const none = (mutate: (p: Project) => void) => expect(list(mutate).map(([, c]) => c)).not.toContain('vlan-no-network');
    none((p) => { p.vlans[0].network = 'x'; });
    none((p) => { p.vlans[0].gateway = '192.168.10.0'; });
    none((p) => { p.vlans[0].network = ''; p.vlans[0].gateway = ''; });
    none((p) => { p.vlans.push({ id: 30, name: 'X', network: '', gateway: '192.168.30.1' }); });
  });
});

describe('masque de la passerelle', () => {
  it('interface qui porte la passerelle avec un autre masque que le plan : le masque est nommé', () => {
    const p = validProject();
    r1(p).interfaces.push({ iface: 'Gi0/2', ip: '192.168.20.1/25', description: '' });
    r1(p).roas!.vlanIds = [10];
    expect(validateProject(p).filter((a) => a.code === 'gateway-mask-mismatch').map((a) => [a.deviceId, a.field])).toEqual([['r1', 'interfaces[1].ip']]);
  });
});
