import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios';
import { validateProject } from '../../src/validation';
import { codes, r1, sw1, validProject, withDefect } from './helpers';

describe('règles des liens', () => {
  it('link-target-missing : équipement cible supprimé (Review Focus 4)', () => {
    const p = validProject();
    p.devices = p.devices.filter((d) => d.id !== 'r1');
    const a = validateProject(p);
    expect(codes(a)).toEqual(['link-target-missing']);
    expect(a[0].deviceId).toBe('sw1');
    expect(() => p.devices.forEach((d) => generateDevice(p, d))).not.toThrow();
  });

  it('link-target-missing : interface cible absente du modèle', () => {
    const a = withDefect((p) => { sw1(p).trunks[0].link = { deviceId: 'r1', iface: 'Gi0/9' }; });
    expect(codes(a)).toContain('link-target-missing');
  });

  it('link-not-reciprocal : B ne pointe pas vers A', () => {
    const a = withDefect((p) => { r1(p).roas!.link = undefined; });
    expect(codes(a)).toEqual(['link-not-reciprocal']);
    expect(a[0].level).toBe('warning');
    expect(a[0].deviceId).toBe('sw1');
  });

  it('link-native-mismatch : trunk et ROAS (ROAS sans natif = VLAN 1)', () => {
    const a = withDefect((p) => { sw1(p).trunks[0].nativeVlan = 10; });
    expect(codes(a)).toEqual(['link-native-mismatch']);
    const ok = withDefect((p) => { sw1(p).trunks[0].nativeVlan = 10; r1(p).roas!.nativeVlan = 10; });
    expect(codes(ok)).toEqual([]);
  });

  it('link-native-mismatch : trunk contre trunk, une seule alerte pour la paire', () => {
    const a = withDefect((p) => {
      const sw2 = structuredClone(sw1(p));
      sw2.id = 'sw2';
      sw2.hostname = 'SW2';
      sw2.mgmt = undefined;
      sw2.trunks = [{ iface: 'Gi0/1', allowedVlans: [10, 20], nativeVlan: 99, link: { deviceId: 'sw1', iface: 'Gi0/2' } }];
      sw1(p).trunks.push({ iface: 'Gi0/2', allowedVlans: [10, 20], nativeVlan: 1, link: { deviceId: 'sw2', iface: 'Gi0/1' } });
      p.devices.push(sw2);
    });
    expect(codes(a)).toContain('link-native-mismatch');
    expect(codes(a).filter((c) => c === 'link-native-mismatch')).toHaveLength(1);
  });

  it('link-allowed-mismatch : deux trunks avec des VLAN autorisés différents', () => {
    const a = withDefect((p) => {
      const sw2 = structuredClone(sw1(p));
      sw2.id = 'sw2';
      sw2.hostname = 'SW2';
      sw2.mgmt = undefined;
      sw2.trunks = [{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1, link: { deviceId: 'sw1', iface: 'Gi0/2' } }];
      sw2.vlanIds = [10];
      sw2.access = [];
      sw1(p).trunks.push({ iface: 'Gi0/2', allowedVlans: [10, 20], nativeVlan: 1, link: { deviceId: 'sw2', iface: 'Gi0/1' } });
      p.devices.push(sw2);
    });
    expect(codes(a)).toEqual(['link-allowed-mismatch']);
    expect(a[0].level).toBe('warning');
  });
});
