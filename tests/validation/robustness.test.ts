import { describe, expect, it, vi } from 'vitest';
import type { Project } from '../../src/model/types';
import { validateProject } from '../../src/validation';
import { r1, sw1, validProject } from './helpers';

describe('validateProject ne lève jamais', () => {
  it('projet vide ou presque vide', () => {
    const p = validProject();
    p.vlans = [];
    p.devices = [];
    expect(validateProject(p)).toEqual([]);
  });

  it('champs vides, modèle inconnu, plages absurdes, identifiants NaN', () => {
    const p = validProject();
    p.vlans = [{ id: NaN, name: '', network: '', gateway: '' }, { id: -1, name: '', network: '/', gateway: '.' }];
    sw1(p).model = 'inconnu';
    sw1(p).hostname = '';
    sw1(p).access = [{ ports: '', vlanId: NaN }, { ports: 'Fa0/1-99999', vlanId: 5 }, { ports: 'Fa0/1-', vlanId: 5 }];
    sw1(p).trunks = [{ iface: '', allowedVlans: [NaN], nativeVlan: NaN, link: { deviceId: '', iface: '' } }];
    sw1(p).mgmt = { vlanId: NaN, ip: '', defaultGateway: '' };
    r1(p).model = 'inconnu';
    r1(p).interfaces = [{ iface: '', ip: '', description: '', link: { deviceId: 'r1', iface: 'Gi0/0' } }];
    r1(p).roas = { iface: '', vlanIds: [NaN], nativeVlan: NaN, helperAddress: '', link: { deviceId: 'sw1', iface: '' } };
    r1(p).dhcp = [{ vlanId: NaN, dns: '', domainName: '', excluded: [{ from: '', to: '' }] }];
    r1(p).staticRoutes = [{ network: '', nextHop: '' }];
    expect(() => validateProject(p)).not.toThrow();
    expect(validateProject(p).map((a) => a.code)).not.toContain('validation-internal');
  });

  it('lien d\'un équipement vers lui-même et doublons d\'identifiants', () => {
    const p = validProject();
    sw1(p).trunks[0].link = { deviceId: 'sw1', iface: 'Gi0/1' };
    p.devices.push(structuredClone(sw1(p)));
    expect(() => validateProject(p)).not.toThrow();
    expect(validateProject(p).map((a) => a.code)).not.toContain('validation-internal');
  });

  it('un contrôle qui plante est signalé par validation-internal sans bloquer les autres', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = validProject();
    (sw1(p) as unknown as { access: unknown }).access = undefined;
    p.vlans[0].network = 'x';
    const a = validateProject(p as Project);
    expect(a.some((x) => x.code === 'validation-internal' && x.level === 'warning')).toBe(true);
    expect(a.some((x) => x.code === 'ip-invalid')).toBe(true);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
  it('très gros projet : pas de débordement de pile', () => {
    const p = validProject();
    p.devices = [];
    p.vlans = Array.from({ length: 200_000 }, () => ({ id: 0, name: '', network: '' }));
    const a = validateProject(p);
    expect(a.filter((x) => x.code === 'vlan-id-invalid')).toHaveLength(200_000);
    expect(a.map((x) => x.code)).not.toContain('validation-internal');
  });
});
