import { describe, expect, it } from 'vitest';
import { expandPortSpec, fullIfaceName, groupContiguous, rangeCommand } from '../../src/catalog/ports';
import { MODELS, getModel } from '../../src/catalog/models';

describe('expandPortSpec', () => {
  it('développe une plage', () => {
    expect(expandPortSpec('Fa0/1-3')).toEqual(['Fa0/1', 'Fa0/2', 'Fa0/3']);
  });
  it('accepte un port seul à trois niveaux', () => {
    expect(expandPortSpec('Gi0/0/1')).toEqual(['Gi0/0/1']);
  });
  it('renvoie null si fin < début ou type inconnu', () => {
    expect(expandPortSpec('Fa0/10-2')).toBeNull();
    expect(expandPortSpec('Xx0/1')).toBeNull();
  });
});

describe('fullIfaceName', () => {
  it('étend les préfixes courts', () => {
    expect(fullIfaceName('Fa0/1')).toBe('FastEthernet0/1');
    expect(fullIfaceName('Gi0/0/0')).toBe('GigabitEthernet0/0/0');
  });
});

describe('rangeCommand', () => {
  it('génère interface range pour une plage', () => {
    expect(rangeCommand('Fa0/1-10')).toBe('interface range FastEthernet0/1 - 10');
  });
  it('génère interface pour un port seul', () => {
    expect(rangeCommand('Fa0/5')).toBe('interface FastEthernet0/5');
  });
});

describe('groupContiguous', () => {
  it('regroupe les ports contigus', () => {
    const ifaces = [...Array.from({ length: 14 }, (_, i) => `Fa0/${i + 11}`), 'Gi0/2'];
    expect(groupContiguous(ifaces)).toEqual(['Fa0/11-24', 'Gi0/2']);
  });
});

describe('catalogue', () => {
  it('contient les 4 modèles', () => {
    expect(MODELS.map((m) => m.key)).toEqual(['2960-24TT', '1941', '2911', '4321']);
    expect(getModel('2960-24TT')?.interfaces).toHaveLength(26);
    expect(getModel('nope')).toBeUndefined();
  });
});
