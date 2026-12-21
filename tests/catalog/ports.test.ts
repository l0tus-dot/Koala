import { describe, expect, it } from 'vitest';
import { expandPortSpec, fullIfaceName, groupContiguous, modelPorts, rangeCommand } from '../../src/catalog/ports';
import { MODELS, getModel, isLayer3, isUplink, portExample } from '../../src/catalog/models';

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

describe('expandPortSpec (compléments)', () => {
  it('gère trois niveaux avec plage', () => {
    expect(expandPortSpec('Gi0/0/0-1')).toEqual(['Gi0/0/0', 'Gi0/0/1']);
  });
  it('refuse plus de 1000 ports', () => {
    expect(expandPortSpec('Fa0/1-1001')).toBeNull();
    expect(expandPortSpec('Fa0/1-1000')).toHaveLength(1000);
  });
});

describe('fullIfaceName', () => {
  it('est idempotent', () => {
    expect(fullIfaceName('FastEthernet0/1')).toBe('FastEthernet0/1');
    expect(fullIfaceName('GigabitEthernet0/0/0')).toBe('GigabitEthernet0/0/0');
  });
  it('étend les préfixes courts', () => {
    expect(fullIfaceName('Fa0/1')).toBe('FastEthernet0/1');
    expect(fullIfaceName('Gi0/0/0')).toBe('GigabitEthernet0/0/0');
  });
});

describe('rangeCommand', () => {
  it('trois niveaux', () => {
    expect(rangeCommand('Gi0/0/0-1')).toBe('interface range GigabitEthernet0/0/0 - 1');
  });
  it('plage inversée : repli sans plage', () => {
    expect(rangeCommand('Fa0/10-2')).toBe('interface Fa0/10-2');
  });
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

describe('groupContiguous (compléments)', () => {
  it('coupe aux trous', () => {
    expect(groupContiguous(['Fa0/1', 'Fa0/2', 'Fa0/4'])).toEqual(['Fa0/1-2', 'Fa0/4']);
  });
  it('port seul', () => {
    expect(groupContiguous(['Fa0/5'])).toEqual(['Fa0/5']);
  });
  it('trois niveaux', () => {
    expect(groupContiguous(['Gi0/0/0', 'Gi0/0/1'])).toEqual(['Gi0/0/0-1']);
  });
  it('laisse passer ce qui est illisible', () => {
    expect(groupContiguous(['Fa0/1', 'Foo', 'Fa0/2'])).toEqual(['Fa0/1', 'Foo', 'Fa0/2']);
  });
});

describe('catalogue', () => {
  it('interfaces et vty des routeurs', () => {
    expect(getModel('1941')).toMatchObject({ interfaces: ['Gi0/0', 'Gi0/1'], vtyRange: '0 4' });
    expect(getModel('2911')).toMatchObject({ interfaces: ['Gi0/0', 'Gi0/1', 'Gi0/2'], vtyRange: '0 4' });
    expect(getModel('4321')).toMatchObject({ interfaces: ['Gi0/0/0', 'Gi0/0/1'], vtyRange: '0 4' });
    expect(getModel('2960-24TT')?.vtyRange).toBe('0 15');
  });
  it('contient les 7 modèles', () => {
    expect(MODELS.map((m) => m.key)).toEqual(['2960-24TT', '3560-24PS', '3650-24PS', '1941', '2911', '4321', '4331']);
    expect(getModel('2960-24TT')?.interfaces).toHaveLength(26);
    expect(getModel('nope')).toBeUndefined();
  });
});

describe('modelPorts', () => {
  it('développe les ports présents dans le modèle', () => {
    expect(modelPorts('2960-24TT', 'Fa0/1-3')).toEqual(['Fa0/1', 'Fa0/2', 'Fa0/3']);
  });
  it('refuse les ports absents du modèle ou illisibles', () => {
    expect(modelPorts('2960-24TT', 'Fa0/20-30')).toBeNull();
    expect(modelPorts('2911', 'Gi0/3')).toBeNull();
    expect(modelPorts('2911', 'x')).toBeNull();
  });
  it('modèle inconnu : seule la syntaxe est vérifiée', () => {
    expect(modelPorts('inconnu', 'Gi9/9')).toEqual(['Gi9/9']);
    expect(modelPorts('inconnu', 'zz')).toBeNull();
  });
});

describe('switch de niveau 3', () => {
  it('le 3560 est au catalogue avec 26 interfaces', () => {
    const m = getModel('3560-24PS');
    expect(m).toMatchObject({ kind: 'switch', layer: 3, vtyRange: '0 15' });
    expect(m?.interfaces).toHaveLength(26);
    expect(m?.interfaces[0]).toBe('Fa0/1');
    expect(m?.interfaces[25]).toBe('Gi0/2');
  });
  it('isLayer3', () => {
    expect(isLayer3('3560-24PS')).toBe(true);
    expect(isLayer3('2960-24TT')).toBe(false);
    expect(isLayer3('2911')).toBe(false);
    expect(isLayer3('inconnu')).toBe(false);
  });
  it('les autres modèles sont de niveau 2', () => {
    for (const m of MODELS.filter((x) => !['3560-24PS', '3650-24PS'].includes(x.key))) expect(m.layer).toBe(2);
  });
});

describe('3650 et 4331 (noms relevés dans Packet Tracer 9.0.1)', () => {
  it('3650 : 24 ports de façade et 4 ports de liaison, tous Gigabit', () => {
    const m = getModel('3650-24PS')!;
    expect(m).toMatchObject({ kind: 'switch', layer: 3, vtyRange: '0 15' });
    expect(m.interfaces).toHaveLength(28);
    expect([m.interfaces[0], m.interfaces[23], m.interfaces[24], m.interfaces[27]]).toEqual(['Gi1/0/1', 'Gi1/0/24', 'Gi1/1/1', 'Gi1/1/4']);
  });
  it('4331 : trois ports', () => {
    expect(getModel('4331')).toMatchObject({ kind: 'router', interfaces: ['Gi0/0/0', 'Gi0/0/1', 'Gi0/0/2'], vtyRange: '0 4' });
  });
  it('ports de liaison : ceux que le catalogue déclare, et eux seuls', () => {
    const uplinks = (key: string) => getModel(key)!.interfaces.filter((x) => isUplink(key, x));
    expect(uplinks('2960-24TT')).toEqual(['Gi0/1', 'Gi0/2']);
    expect(uplinks('3560-24PS')).toEqual(['Gi0/1', 'Gi0/2']);
    expect(uplinks('3650-24PS')).toEqual(['Gi1/1/1', 'Gi1/1/2', 'Gi1/1/3', 'Gi1/1/4']);
    expect(uplinks('2911')).toEqual([]);
    expect(isUplink('inconnu', 'Gi0/1')).toBe(false);
  });
  it('exemple de saisie : des ports que le modèle possède', () => {
    expect(portExample('2960-24TT')).toEqual(['Fa0/1-10', 'Fa0/5']);
    expect(portExample('3650-24PS')).toEqual(['Gi1/0/1-10', 'Gi1/0/5']);
    expect(portExample('inconnu')).toEqual(['Fa0/1-10', 'Fa0/5']);
  });
});

it('rangeCommand : plage normalisée (zéros en tête, plage d’un seul port)', () => {
  expect(rangeCommand('Fa0/01-1')).toBe('interface FastEthernet0/1');
  expect(rangeCommand('Fa0/01')).toBe('interface FastEthernet0/1');
  expect(rangeCommand('Fa0/01-010')).toBe('interface range FastEthernet0/1 - 10');
});

it('D3 : casse et espaces normalisés (« fa0/1-10 », « Fa0/1 - 10 », « GI 0/1 »)', () => {
  for (const spec of ['fa0/1-10', 'Fa0/1 - 10', ' FA0/1 -10 ', 'fA 0/1-10']) {
    expect([spec, expandPortSpec(spec)?.length, rangeCommand(spec)]).toEqual([spec, 10, 'interface range FastEthernet0/1 - 10']);
  }
  expect(expandPortSpec('GI 0/1')).toEqual(['Gi0/1']);
  expect(modelPorts('2960-24TT', ' gi0/2 ')).toEqual(['Gi0/2']);
  expect(expandPortSpec('Fa0/1 0')).toBeNull();
});
