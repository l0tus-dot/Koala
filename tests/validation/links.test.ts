import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios';
import { writtenAllowed } from '../../src/generators/cisco-ios/switch';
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

  it('link-not-reciprocal : un port d’accès n’a pas de champ pour décrire le lien, il n’est pas signalé', () => {
    const access = withDefect((p) => {
      delete r1(p).roas!.link;
      delete sw1(p).trunks[0].link;
      r1(p).interfaces[0].link = { deviceId: 'sw1', iface: 'Fa0/1' };
    });
    expect(codes(access)).toEqual([]);
    const trunk = withDefect((p) => { delete sw1(p).trunks[0].link; r1(p).roas!.link = { deviceId: 'sw1', iface: 'Fa0/1' }; });
    expect(codes(trunk)).toContain('link-not-reciprocal');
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
  describe('trunk-no-vlan', () => {
    it('aucun VLAN coché : seul le natif passerait, sans autre alerte pour le même trunk', () => {
      const a = withDefect((p) => { sw1(p).trunks[0].allowedVlans = []; });
      expect(codes(a)).toEqual(['trunk-no-vlan']);
      expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'sw1', field: 'trunks[0].allowedVlans' });
      expect(a[0].message).toBe('SW1 : aucun VLAN n\'est coché sur le trunk Gi0/1 : seul son VLAN natif (1) passera. Coche les VLANs à transporter.');
    });

    it('trunk non écrit (interface inconnue) : rien', () => {
      expect(codes(withDefect((p) => { sw1(p).trunks.push({ iface: 'Gi0/9', allowedVlans: [], nativeVlan: 1 }); }))).toEqual(['iface-unknown']);
    });
  });

  describe('link-roas-vlan-missing', () => {
    it('VLAN du ROAS absent du trunk relié', () => {
      const a = withDefect((p) => { sw1(p).trunks[0].allowedVlans = [10]; });
      expect(codes(a)).toEqual(['link-roas-vlan-missing']);
      expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'sw1', field: 'trunks[0].allowedVlans' });
      expect(a[0].message).toBe('SW1 Gi0/1 et R1 Gi0/0 : le routeur dessert le VLAN 20 (ROAS), mais le trunk ne l\'autorise pas : ses postes ne joindront pas leur passerelle.');
      expect(codes(withDefect((p) => { sw1(p).trunks[0].allowedVlans = [10]; p.devices.reverse(); }))).toEqual(['link-roas-vlan-missing']);
    });

    it('natif du trunk ou VLAN absent du plan : déjà signalés, rien', () => {
      expect(codes(withDefect((p) => {
        Object.assign(sw1(p).trunks[0], { allowedVlans: [10], nativeVlan: 20 });
        r1(p).roas!.nativeVlan = 20;
      }))).toEqual([]);
      expect(codes(withDefect((p) => { r1(p).roas!.vlanIds.push(50); }))).toEqual(['vlan-not-in-plan']);
    });
  });

  describe('link-trunk-routed', () => {
    it('trunk relié à une interface simple de routeur, une seule alerte quel que soit le côté', () => {
      const make = (both: boolean) => withDefect((p) => {
        sw1(p).trunks.push({ iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 1, link: { deviceId: 'r1', iface: 'Gi0/1' } });
        if (both) r1(p).interfaces[0].link = { deviceId: 'sw1', iface: 'Gi0/2' };
      });
      const a = make(true);
      expect(codes(a)).toEqual(['link-trunk-routed']);
      expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'sw1', field: 'trunks[1].link' });
      expect(a[0].message).toBe('SW1 Gi0/2 est un trunk, mais R1 Gi0/1 est une interface simple de routeur : seul le VLAN natif, non étiqueté, y passera. Utilise un port d\'accès, ou le router-on-a-stick.');
      expect(codes(make(false))).toEqual(['link-not-reciprocal', 'link-trunk-routed']);
    });

    it('trunk relié à un port routé', () => {
      const a = withDefect((p) => {
        const d = newSwitch('3560-24PS');
        Object.assign(d, { id: 'd1', hostname: 'DSW1', security: structuredClone(sw1(p).security) });
        d.l3 = newSwitchL3();
        d.l3.routedPorts = [{ iface: 'Gi0/1', ip: '10.0.9.1/30', description: '', link: { deviceId: 'sw1', iface: 'Gi0/2' } }];
        p.devices.push(d);
        sw1(p).trunks.push({ iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 1, link: { deviceId: 'd1', iface: 'Gi0/1' } });
      });
      expect(codes(a)).toEqual(['link-trunk-routed']);
      expect(a[0].message).toBe('SW1 Gi0/2 est un trunk, mais DSW1 Gi0/1 est un port routé : seul le VLAN natif, non étiqueté, y passera. Utilise un port d\'accès, ou un trunk des deux côtés.');
    });
  });
  it('VLAN autorisé illisible : seul vlan-id-invalid le dit', () => {
    const a = withDefect((p) => {
      const sw2 = structuredClone(sw1(p));
      sw2.id = 'sw2';
      sw2.hostname = 'SW2';
      sw2.mgmt = undefined;
      sw2.trunks = [{ iface: 'Gi0/1', allowedVlans: [NaN, 10], nativeVlan: 1, link: { deviceId: 'sw1', iface: 'Gi0/2' } }];
      sw2.access = [];
      sw1(p).trunks.push({ iface: 'Gi0/2', allowedVlans: [10, 20], nativeVlan: 1, link: { deviceId: 'sw2', iface: 'Gi0/1' } });
      sw1(p).trunks[0].allowedVlans = [NaN];
      p.devices.push(sw2);
    });
    expect(codes(a)).toEqual(['vlan-id-invalid', 'vlan-id-invalid']);
  });
});

describe('audit : liens', () => {
  /** SW1 Gi0/2 relié à SW2 Gi0/1 ; trunks réglés par l'appelant. */
  const twoTrunks = (a: { allowed: number[]; native: number }, b: { allowed: number[]; native: number }) => withDefect((p) => {
    p.vlans.push({ id: 99, name: 'Natif', network: '' });
    const sw2 = structuredClone(sw1(p));
    Object.assign(sw2, { id: 'sw2', hostname: 'SW2', mgmt: undefined, access: [], vlanIds: [10, 20, 99] });
    sw2.trunks = [{ iface: 'Gi0/1', allowedVlans: b.allowed, nativeVlan: b.native, link: { deviceId: 'sw1', iface: 'Gi0/2' } }];
    sw1(p).vlanIds.push(99);
    sw1(p).trunks.push({ iface: 'Gi0/2', allowedVlans: a.allowed, nativeVlan: a.native, link: { deviceId: 'sw2', iface: 'Gi0/1' } });
    p.devices.push(sw2);
  });

  it('B1 : link-allowed-mismatch compare les listes écrites, VLAN natif compris', () => {
    expect(codes(twoTrunks({ allowed: [10, 20], native: 99 }, { allowed: [10, 20, 99], native: 99 }))).toEqual([]);
    expect(codes(twoTrunks({ allowed: [10, 20], native: 1 }, { allowed: [1, 10, 20], native: 1 }))).toEqual([]);
    expect(codes(twoTrunks({ allowed: [10], native: 99 }, { allowed: [10, 20], native: 99 }))).toEqual(['link-allowed-mismatch']);
  });

  it('D3 : trunk saisi « gi0/1 » : reconnu comme l’extrémité du lien décrit « Gi0/1 »', () => {
    const a = withDefect((p) => { sw1(p).trunks[0].iface = ' gi0/1 '; sw1(p).trunks[0].nativeVlan = 10; });
    expect(codes(a)).toEqual(['link-native-mismatch']);
  });

  it('writtenAllowed : VLAN autorisés écrits (natif ajouté, triés, sans doublon ni numéro inutilisable)', () => {
    expect(writtenAllowed({ iface: 'Gi0/1', allowedVlans: [20, 10, 20, NaN], nativeVlan: 99 })).toEqual([10, 20, 99]);
    expect(writtenAllowed({ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1003 })).toEqual([10]);
  });

  /** R1 Gi0/0 relié au port routé Gi0/1 de DSW1 (3560). */
  function routed(router: string, sw: string) {
    const p = newProject('Lab', 'project');
    const r = newRouter('2911');
    Object.assign(r, { id: 'r1', hostname: 'R1' });
    r.interfaces = [{ iface: 'Gi0/0', ip: router, description: '', link: { deviceId: 'dsw1', iface: 'Gi0/1' } }];
    const s = newSwitch('3560-24PS');
    Object.assign(s, { id: 'dsw1', hostname: 'DSW1' });
    s.l3 = { ...newSwitchL3(), routedPorts: [{ iface: 'Gi0/1', ip: sw, description: '', link: { deviceId: 'r1', iface: 'Gi0/0' } }] };
    p.devices = [r, s];
    return validateProject(p).filter((a) => a.code.startsWith('link-'));
  }

  it('I1 : link-network-mismatch, même masque mais pas le même réseau', () => {
    expect(routed('10.0.0.1/30', '10.0.1.2/30')).toEqual([{
      level: 'warning', code: 'link-network-mismatch', deviceId: 'r1', field: 'interfaces[0].ip',
      message: "R1 Gi0/0 et DSW1 Gi0/1 : les deux bouts ne sont pas dans le même réseau (10.0.0.1/30 et 10.0.1.2/30) : ils ne pourront pas se joindre. Vérifie les adresses des deux côtés.",
    }]);
    expect(routed('10.0.0.1/30', '10.0.0.2/30')).toEqual([]);
    // Masques différents : link-mask-mismatch seulement.
    expect(routed('10.0.0.1/30', '10.0.1.2/29').map((a) => a.code)).toEqual(['link-mask-mismatch']);
  });
});

describe('VLAN isolé et lien écrit autrement', () => {
  it('VLAN 20 isolé de sa passerelle par un trunk intermédiaire qui ne le transporte pas', () => {
    const p = validProject();
    const sw0 = newSwitch();
    Object.assign(sw0, { id: 'sw0', hostname: 'SW0', vlanIds: [10, 20] });
    sw0.access = [{ ports: 'Fa0/1-10', vlanId: 10 }, { ports: 'Fa0/11-20', vlanId: 20 }];
    sw0.trunks = [{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1, link: { deviceId: 'sw1', iface: 'Gi0/2' } }];
    sw0.security = { ...sw1(p).security };
    sw1(p).trunks.push({ iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 1, link: { deviceId: 'sw0', iface: 'Gi0/1' } });
    p.devices.push(sw0);
    expect(validateProject(p).map((x) => [x.code, x.deviceId, x.field])).toEqual([['link-vlan-isolated', 'sw0', 'access[1].vlanId']]);
    // Coché sur les deux trunks intermédiaires : plus rien.
    sw0.trunks[0].allowedVlans = [10, 20];
    sw1(p).trunks[1].allowedVlans = [10, 20];
    expect(codes(validateProject(p))).toEqual([]);
    // Coché d'un seul côté : seule l'incohérence du lien est signalée, pas deux fois la même cause.
    sw1(p).trunks[1].allowedVlans = [10];
    expect(codes(validateProject(p))).not.toContain('link-vlan-isolated');
    // Trunk intermédiaire sans aucun VLAN coché : trunk-no-vlan suffit.
    sw0.trunks[0].allowedVlans = [];
    sw1(p).trunks[1].allowedVlans = [];
    expect(codes(validateProject(p))).toContain('trunk-no-vlan');
    expect(codes(validateProject(p))).not.toContain('link-vlan-isolated');
  });

  it('lien ROAS décrit avec une autre casse (« gi0/1 ») : l’alerte désigne un vrai trunk', () => {
    const p = validProject();
    r1(p).roas!.link = { deviceId: 'sw1', iface: 'gi0/1' };
    sw1(p).trunks[0].allowedVlans = [10];
    p.devices.reverse(); // routeur d'abord : c'est son côté du lien qui est lu
    const alert = validateProject(p).find((a) => a.code === 'link-roas-vlan-missing');
    expect(alert?.field).toBe('trunks[0].allowedVlans');
  });
});
