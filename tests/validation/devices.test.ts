import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios';
import { validateProject } from '../../src/validation';
import { codes, r1, sw1, validProject, withDefect } from './helpers';

describe('règles des équipements', () => {
  it('ip-invalid : adresse de gestion « 192.168.1 » (Review Focus 1)', () => {
    const a = withDefect((p) => { sw1(p).mgmt!.ip = '192.168.1'; });
    expect(codes(a)).toEqual(['ip-invalid']);
    expect(a[0]).toMatchObject({ field: 'mgmt.ip', deviceId: 'sw1', level: 'error' });
    expect(a[0].message).toContain('SW1');
    expect(a[0].message).toContain('192.168.1');
  });

  it.each([
    ['mgmt.defaultGateway', (p: ReturnType<typeof validProject>) => { sw1(p).mgmt!.defaultGateway = 'abc'; }],
    ['interfaces[0].ip', (p: ReturnType<typeof validProject>) => { r1(p).interfaces[0].ip = '10.0.0.1'; }],
    ['roas.helperAddress', (p: ReturnType<typeof validProject>) => { r1(p).roas!.helperAddress = '1.2.3'; }],
    ['staticRoutes[0].network', (p: ReturnType<typeof validProject>) => { r1(p).staticRoutes = [{ network: '10.0.0.0', nextHop: '10.0.0.2' }]; }],
    ['staticRoutes[0].nextHop', (p: ReturnType<typeof validProject>) => { r1(p).staticRoutes = [{ network: '10.1.0.0/24', nextHop: 'x' }]; }],
    ['defaultRoute', (p: ReturnType<typeof validProject>) => { r1(p).defaultRoute = '10.0.0.999'; }],
    ['dhcp[0].dns', (p: ReturnType<typeof validProject>) => { r1(p).dhcp[0].dns = 'dns'; }],
    ['dhcp[0].excluded[1].from', (p: ReturnType<typeof validProject>) => {
      r1(p).dhcp[0].excluded.push({ from: '192.168.10.x', to: '192.168.10.30' });
    }],
  ])('ip-invalid : champ %s', (field, mutate) => {
    const a = withDefect(mutate);
    expect(codes(a)).toEqual(['ip-invalid']);
    expect(a[0].field).toBe(field);
  });

  it('hostname-invalid : espace, accent ou souligné corrigés (avertissement), vide (avertissement)', () => {
    for (const [hostname, written] of [['Salle 1', 'Salle-1'], ['Élève', 'Eleve'], ['SW_1', 'SW-1'], ['', '']]) {
      const a = withDefect((p) => { sw1(p).hostname = hostname; });
      expect(codes(a)).toEqual(['hostname-invalid']);
      expect(a[0].level).toBe('warning');
      if (written) expect(a[0].message).toContain(`« ${written} »`);
    }
    expect(withDefect((p) => { sw1(p).hostname = '  SW1 '; })).toEqual([]);
  });

  it('hostname-invalid : erreur si le nom ne commence pas par une lettre (M2)', () => {
    for (const hostname of ['1SW', '-a', '???']) {
      const a = withDefect((p) => { sw1(p).hostname = hostname; });
      expect(codes(a)).toEqual(['hostname-invalid']);
      expect(a[0]).toMatchObject({ level: 'error', field: 'hostname' });
      expect(a[0].message).toContain('commence par une lettre');
    }
  });

  it('iface-unknown : accès, trunk, interface routeur et ROAS hors modèle', () => {
    expect(codes(withDefect((p) => { sw1(p).access.push({ ports: 'Fa0/30', vlanId: 10 }); }))).toEqual(['iface-unknown']);
    expect(codes(withDefect((p) => { sw1(p).access.push({ ports: 'n importe quoi', vlanId: 10 }); }))).toEqual(['iface-unknown']);
    expect(codes(withDefect((p) => { sw1(p).trunks.push({ iface: 'Gi0/9', allowedVlans: [10], nativeVlan: 1 }); }))).toEqual(['iface-unknown']);
    expect(codes(withDefect((p) => { r1(p).interfaces.push({ iface: 'Gi0/9', ip: '', description: '' }); }))).toEqual(['iface-unknown']);
    expect(codes(withDefect((p) => { r1(p).roas!.iface = 'Gi0/9'; }))).toEqual(['iface-unknown', 'gateway-unserved', 'gateway-unserved', 'link-not-reciprocal']);
  });

  it('iface-used-twice : port d\'accès et trunk, ou ROAS et IP sur la même interface', () => {
    const a = withDefect((p) => { sw1(p).access.push({ ports: 'Gi0/1', vlanId: 10 }); });
    expect(codes(a)).toEqual(['iface-used-twice']);
    expect(a[0].field).toBe('trunks[0].iface');
    const b = withDefect((p) => { r1(p).interfaces.push({ iface: 'Gi0/0', ip: '10.9.0.1/30', description: '' }); });
    expect(codes(b)).toEqual(['iface-used-twice']);
    expect(b[0].deviceId).toBe('r1');
    expect(b[0].field).toBe('roas.iface');
  });

  it('vlan-not-in-plan : VLAN supprimé mais encore sur un port d\'accès (Review Focus 4)', () => {
    const p = validProject();
    p.vlans = p.vlans.filter((v) => v.id !== 20);
    p.devices.forEach((d) => { if (d.kind === 'router') { d.roas!.vlanIds = [10]; } });
    sw1(p).trunks[0].allowedVlans = [10];
    sw1(p).vlanIds = [10];
    const a = validateProject(p);
    expect(codes(a)).toEqual(['vlan-not-in-plan']);
    expect(a[0].deviceId).toBe('sw1');
    expect(() => p.devices.forEach((d) => generateDevice(p, d))).not.toThrow();
  });

  it('vlan-not-in-plan : trunk, mgmt, ROAS et DHCP', () => {
    expect(codes(withDefect((p) => { sw1(p).trunks[0].allowedVlans.push(99); }))).toEqual(['vlan-not-in-plan']);
    expect(codes(withDefect((p) => { sw1(p).mgmt!.vlanId = 99; }))).toEqual(['vlan-not-in-plan']);
    expect(codes(withDefect((p) => { r1(p).roas!.vlanIds.push(99); }))).toEqual(['vlan-not-in-plan']);
    expect(codes(withDefect((p) => { r1(p).dhcp.push({ vlanId: 99, dns: '', domainName: '', excluded: [] }); }))).toEqual(['vlan-not-in-plan']);
  });

  it('vlan-not-on-switch : port d\'accès vers un VLAN absent de vlanIds', () => {
    const a = withDefect((p) => { sw1(p).vlanIds = [10]; });
    expect(codes(a)).toEqual(['vlan-not-on-switch', 'vlan-not-on-switch']);
    expect(a.map((x) => x.field)).toEqual(['access[1].vlanId', 'trunks[0].allowedVlans']);
  });

  it('vlan-not-on-switch : natif et VLAN autorisés du trunk présents au plan mais absents du switch', () => {
    const native = withDefect((p) => { sw1(p).trunks[0].nativeVlan = 20; sw1(p).vlanIds = [10]; sw1(p).access = [{ ports: 'Fa0/1-10', vlanId: 10 }]; r1(p).roas!.nativeVlan = 20; });
    expect(codes(native)).toEqual(['vlan-not-on-switch', 'vlan-not-on-switch']);
    expect(native.map((a) => a.field)).toEqual(['trunks[0].nativeVlan', 'trunks[0].allowedVlans']);
    const allowed = withDefect((p) => { sw1(p).vlanIds = [10]; sw1(p).access = [{ ports: 'Fa0/1-10', vlanId: 10 }]; });
    expect(codes(allowed)).toEqual(['vlan-not-on-switch']);
    expect(allowed[0].field).toBe('trunks[0].allowedVlans');
  });

  it('VLAN natif absent du plan : ni alerte, ni plantage du générateur', () => {
    const p = validProject();
    sw1(p).trunks[0].nativeVlan = 99;
    r1(p).roas!.nativeVlan = 99;
    expect(codes(validateProject(p))).toEqual([]);
    expect(() => p.devices.forEach((d) => generateDevice(p, d))).not.toThrow();
  });

  it('mgmt-gateway-outside : passerelle du switch hors du réseau de gestion', () => {
    const a = withDefect((p) => { sw1(p).mgmt!.defaultGateway = '192.168.50.1'; });
    expect(codes(a)).toEqual(['mgmt-gateway-outside']);
  });
});
