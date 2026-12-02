import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios';
import { validateProject } from '../../src/validation';
import { newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import { codes, r1, sw1, validProject, withDefect } from './helpers';

describe('règles des liens', () => {
  describe('link-mask-mismatch', () => {
    /** R1 Gi0/0 relié au port routé Gi0/1 de DSW1 (3560), lien décrit des deux côtés. */
    function lab(router: string, sw: string) {
      const p = newProject('Lab', 'project');
      const r = newRouter('2911');
      Object.assign(r, { id: 'r1', hostname: 'R1' });
      r.interfaces = [{ iface: 'Gi0/0', ip: router, description: '', link: { deviceId: 'dsw1', iface: 'Gi0/1' } }];
      const s = newSwitch('3560-24PS');
      Object.assign(s, { id: 'dsw1', hostname: 'DSW1' });
      const l3 = newSwitchL3();
      l3.routedPorts = [{ iface: 'Gi0/1', ip: sw, description: '', link: { deviceId: 'r1', iface: 'Gi0/0' } }];
      s.l3 = l3;
      p.devices = [r, s];
      return { p, r, l3 };
    }
    const masks = ({ p }: ReturnType<typeof lab>) => validateProject(p).filter((a) => a.code === 'link-mask-mismatch');
    const alert = {
      level: 'warning', code: 'link-mask-mismatch', deviceId: 'r1', field: 'interfaces[0].ip',
      message: "R1 Gi0/0 et DSW1 Gi0/1 : les masques diffèrent (10.0.0.1/30 et 10.0.0.2/29). Vérifie l'adresse et le masque des deux côtés.",
    };

    it('sans RIP, une seule alerte, quel que soit le côté qui décrit le lien', () => {
      expect(masks(lab('10.0.0.1/30', '10.0.0.2/29'))).toEqual([alert]);
      const fromSwitch = lab('10.0.0.1/30', '10.0.0.2/29');
      delete fromSwitch.r.interfaces[0].link;
      expect(masks(fromSwitch)).toEqual([alert]);
      const fromRouter = lab('10.0.0.1/30', '10.0.0.2/29');
      delete fromRouter.l3.routedPorts[0].link;
      expect(masks(fromRouter)).toEqual([alert]);
    });

    it('équipement placé en premier dans le projet : champ du port routé', () => {
      const l = lab('10.0.0.1/30', '10.0.0.2/29');
      l.p.devices.reverse();
      expect(masks(l).map((a) => [a.deviceId, a.field])).toEqual([['dsw1', 'l3.routedPorts[0].ip']]);
    });

    it('même masque, adresse vide ou illisible, lien vers un port sans adresse : rien', () => {
      expect(masks(lab('10.0.0.1/30', '10.0.0.2/30'))).toEqual([]);
      expect(masks(lab('10.0.0.1/30', '10.0.9.2/30'))).toEqual([]);
      expect(masks(lab('10.0.0.1/30', ''))).toEqual([]);
      expect(masks(lab('abc', '10.0.0.2/29'))).toEqual([]);
      const l = lab('10.0.0.1/30', '10.0.0.2/29');
      l.r.interfaces[0].link!.iface = 'Gi0/2';
      delete l.l3.routedPorts[0].link;
      expect(masks(l)).toEqual([]);
    });

    it('interface saisie deux fois, ou adresse non écrite (chevauchement) : déjà signalées, rien ici', () => {
      const twice = lab('10.0.0.1/29', '10.0.0.2/30');
      twice.r.interfaces.push({ iface: 'Gi0/0', ip: '10.0.9.1/30', description: '' });
      expect(masks(twice)).toEqual([]);
      expect(codes(validateProject(twice.p))).toContain('iface-used-twice');
      const twicePort = lab('10.0.0.1/29', '10.0.0.2/30');
      twicePort.l3.routedPorts.push({ iface: 'Gi0/1', ip: '10.0.9.1/30', description: '' });
      expect(masks(twicePort)).toEqual([]);
      expect(codes(validateProject(twicePort.p))).toContain('iface-used-twice');
      const overlap = lab('10.0.0.1/29', '10.0.0.2/30');
      overlap.r.interfaces.unshift({ iface: 'Gi0/1', ip: '10.0.0.9/24', description: '' });
      expect(masks(overlap)).toEqual([]);
      expect(codes(validateProject(overlap.p))).toContain('iface-overlap');
    });

    it('interface NAT outside : signalée aussi', () => {
      const l = lab('10.0.0.1/30', '10.0.0.2/29');
      l.r.interfaces[0].nat = 'outside';
      expect(masks(l)).toEqual([alert]);
    });
  });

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
    expect(codes(a)).toEqual(['link-target-missing', 'link-not-reciprocal']);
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
    expect(codes(a)).toEqual(['link-native-mismatch']);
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
