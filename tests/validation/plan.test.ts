import { describe, expect, it } from 'vitest';
import { validateProject } from '../../src/validation';
import type { Alert } from '../../src/validation';
import { codes, r1, sw1, validProject, withDefect } from './helpers';

describe('validateProject, projet valide', () => {
  it('ne renvoie aucune alerte', () => {
    expect(validateProject(validProject())).toEqual([]);
  });
});

describe('règles du plan', () => {
  it('ip-invalid : réseau de VLAN illisible', () => {
    const a = withDefect((p) => { p.vlans[0].network = '10.0.0.0/33'; });
    expect(codes(a)).toEqual(['ip-invalid']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'vlans[0].network' });
  });

  it('ip-invalid : passerelle de VLAN illisible', () => {
    const a = withDefect((p) => { p.vlans[1].gateway = '300.1.1.1'; });
    expect(codes(a)).toEqual(['ip-invalid']);
    expect(a[0].field).toBe('vlans[1].gateway');
  });

  it('vlan-id-invalid : hors plage et 1002 à 1005', () => {
    for (const id of [0, 4095, 1003, 2.5]) {
      const a = withDefect((p) => { p.vlans.push({ id, name: 'X', network: '172.16.0.0/24' }); });
      expect(codes(a)).toEqual(['vlan-id-invalid']);
    }
  });

  it('vlan-duplicate : deux VLAN avec le même id', () => {
    const a = withDefect((p) => { p.vlans.push({ id: 10, name: 'Bis', network: '172.16.0.0/24' }); });
    expect(codes(a)).toEqual(['vlan-duplicate']);
  });

  it('network-overlap : deux réseaux qui se chevauchent', () => {
    const a = withDefect((p) => { p.vlans.push({ id: 30, name: 'Large', network: '192.168.0.0/16' }); });
    expect(codes(a)).toEqual(['network-overlap', 'network-overlap']);
  });

  it('gateway-outside-network : passerelle hors du réseau', () => {
    const a = withDefect((p) => { p.vlans[1].gateway = '192.168.99.1'; });
    expect(codes(a)).toEqual(['gateway-outside-network']);
  });

  it('ip-duplicate : même adresse utilisée deux fois', () => {
    const a = withDefect((p) => { sw1(p).mgmt!.ip = '192.168.20.1/24'; sw1(p).mgmt!.defaultGateway = '192.168.20.1'; });
    // L'adresse est aussi hors du VLAN d'administration (10) : avertissement M5.
    expect(codes(a)).toEqual(['ip-duplicate', 'mgmt-ip-outside-vlan']);
    const dup = withDefect((p) => { r1(p).interfaces.push({ iface: 'Gi0/2', ip: '10.0.0.1/30', description: '' }); });
    // Même adresse sur deux interfaces : doublon, et réseaux qui se chevauchent (I2).
    expect(codes(dup)).toEqual(['ip-duplicate', 'iface-overlap']);
    expect(dup[0].deviceId).toBe('r1');
  });
});

describe('audit M1 et M2 : réseau et nom de VLAN corrigés à l’écriture', () => {
  it('network-misaligned : réseau du plan avec des bits d’hôte', () => {
    const a = withDefect((p) => { p.vlans[0].network = '192.168.10.7/24'; });
    expect(a.map((x) => [x.level, x.code, x.field])).toEqual([['warning', 'network-misaligned', 'vlans[0].network']]);
    expect(a[0].message).toContain('192.168.10.0/24');
  });

  it('vlan-name-changed : nom écrit différent du nom saisi', () => {
    for (const [name, written] of [['Élèves', 'Eleves'], ['Salle profs', 'Salle_profs'], ['x'.repeat(40), 'x'.repeat(32)]]) {
      const a = withDefect((p) => { p.vlans[0].name = name; });
      expect([name, a.map((x) => [x.level, x.code, x.field])]).toEqual([name, [['warning', 'vlan-name-changed', 'vlans[0].name']]]);
      expect(a[0].message).toContain(`« ${written} »`);
    }
    // Espaces autour : rien (ils sont ignorés) ; VLAN 1 : vlan1-rename suffit.
    expect(withDefect((p) => { p.vlans[0].name = ' Admin '; })).toEqual([]);
    expect(codes(withDefect((p) => { p.vlans.push({ id: 1, name: 'Défaut', network: '' }); }))).toEqual(['vlan1-rename']);
  });

  it('vlan-name-changed : seulement si un switch du projet crée ce VLAN', () => {
    const named = (a: Alert[]) => a.filter((x) => x.code === 'vlan-name-changed');
    expect(named(withDefect((p) => { p.vlans.push({ id: 30, name: 'Élèves', network: '' }); }))).toEqual([]);
    expect(named(withDefect((p) => { p.vlans[0].name = 'Élèves'; sw1(p).vlanIds = [20]; }))).toEqual([]);
    const a = named(withDefect((p) => { p.vlans.push({ id: 30, name: 'Élèves', network: '' }); sw1(p).vlanIds.push(30); }));
    expect(a.map((x) => x.field)).toEqual(['vlans[2].name']);
  });

  it('vlan-name-changed : nom qui ne garde aucun caractère accepté', () => {
    const a = withDefect((p) => { p.vlans[0].name = '???'; });
    expect(codes(a)).toEqual(['vlan-name-changed']);
    expect(a[0].message).toContain('sans nom');
  });

  it('vlan-name-changed : VLAN des ports inutilisés', () => {
    const a = withDefect((p) => { sw1(p).parkUnused = { vlanId: 999, name: 'Poubelle à ports' }; });
    expect(a.map((x) => [x.code, x.deviceId, x.field])).toEqual([['vlan-name-changed', 'sw1', 'parkUnused.name']]);
  });
});
