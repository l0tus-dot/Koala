import { describe, expect, it } from 'vitest';
import { validateProject } from '../../src/validation';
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
