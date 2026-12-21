import { describe, expect, it } from 'vitest';
import { generateDevice, generateSwitch } from '../../src/generators/cisco-ios/index';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import type { Block } from '../../src/generators/types';

function fixture() {
  const project = newProject('Lab', 'project');
  project.vlans = [
    { id: 10, name: 'Élèves', network: '192.168.10.0/24', gateway: '192.168.10.1' },
    { id: 20, name: 'Salle profs', network: '192.168.20.0/24' },
    { id: 99, name: 'Natif', network: '' },
  ];
  const sw = newSwitch();
  sw.vlanIds = [10, 20, 99];
  sw.access = [{ ports: 'Fa0/1-10', vlanId: 10 }, { ports: 'Fa0/11-20', vlanId: 20 }];
  sw.trunks = [{ iface: 'Gi0/1', allowedVlans: [10, 20], nativeVlan: 99 }];
  sw.mgmt = { vlanId: 10, ip: '192.168.10.2/24', defaultGateway: '192.168.10.1' };
  sw.parkUnused = { vlanId: 999, name: 'Poubelle' };
  project.devices = [sw];
  return { project, sw };
}
const linesOf = (blocks: Block[], id: string) => blocks.find((b) => b.id === id)!.lines;

describe('generateSwitch', () => {
  it('génère tous les blocs', () => {
    const { project, sw } = fixture();
    const blocks = generateSwitch(project, sw);
    const lines = (id: string) => linesOf(blocks, id);
    expect(lines('vlans')).toEqual(['vlan 10', ' name Eleves', ' exit', 'vlan 20', ' name Salle_profs', ' exit', 'vlan 99', ' name Natif', ' exit']);
    expect(lines('access')).toEqual([
      'interface range FastEthernet0/1 - 10', ' switchport mode access', ' switchport access vlan 10', ' no shutdown', ' exit',
      'interface range FastEthernet0/11 - 20', ' switchport mode access', ' switchport access vlan 20', ' no shutdown', ' exit']);
    expect(lines('trunks')).toEqual(['interface GigabitEthernet0/1', ' switchport mode trunk', ' switchport trunk native vlan 99', ' switchport trunk allowed vlan 10,20,99', ' no shutdown', ' exit']);
    expect(lines('unused')).toEqual([
      'vlan 999', ' name Poubelle', ' exit',
      'interface range FastEthernet0/21 - 24', ' switchport mode access', ' switchport access vlan 999', ' shutdown', ' exit',
      'interface GigabitEthernet0/2', ' switchport mode access', ' switchport access vlan 999', ' shutdown', ' exit']);
    expect(lines('mgmt')).toEqual(['interface vlan 10', ' ip address 192.168.10.2 255.255.255.0', ' no shutdown', ' exit', 'ip default-gateway 192.168.10.1']);
    expect(blocks.map((b) => b.id)).toEqual(['base', 'security', 'vlans', 'access', 'trunks', 'unused', 'acl', 'mgmt', 'vty', 'save']);
  });

  it('robustesse : IP de gestion invalide, VLAN absent du plan, ports invalides', () => {
    const { project, sw } = fixture();
    sw.mgmt = { vlanId: 10, ip: '192.168.10', defaultGateway: '192.168.10.1' };
    sw.access.push({ ports: 'Fa0/21', vlanId: 42 }, { ports: 'nimportequoi', vlanId: 10 });
    sw.trunks.push({ iface: 'truc', allowedVlans: [10], nativeVlan: 1 });
    const blocks = generateSwitch(project, sw);
    expect(linesOf(blocks, 'mgmt').some((l) => l.includes('ip address'))).toBe(false);
    expect(linesOf(blocks, 'access')).toEqual(linesOf(generateSwitch(project, fixture().sw), 'access'));
    expect(linesOf(blocks, 'trunks')).toEqual(linesOf(generateSwitch(project, fixture().sw), 'trunks'));
    expect(linesOf(blocks, 'unused').join('\n')).toContain('FastEthernet0/22 - 24');
  });

  it('VLAN natif absent du plan : créé avec le nom NATIF', () => {
    const { project, sw } = fixture();
    sw.vlanIds = [10, 20];
    sw.trunks = [{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 500 }];
    const lines = linesOf(generateSwitch(project, sw), 'vlans');
    expect(lines.slice(-3)).toEqual(['vlan 500', ' name NATIF', ' exit']);
  });

  it('plusieurs VLAN natifs absents du plan : noms distincts ; le VLAN 1 ne compte pas', () => {
    const { project, sw } = fixture();
    sw.vlanIds = [10, 20];
    sw.trunks = [{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 500 }, { iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 98 }];
    expect(linesOf(generateSwitch(project, sw), 'vlans').slice(-6)).toEqual(['vlan 98', ' name NATIF98', ' exit', 'vlan 500', ' name NATIF500', ' exit']);
    sw.trunks[1].nativeVlan = 1;
    expect(linesOf(generateSwitch(project, sw), 'vlans').slice(-3)).toEqual(['vlan 500', ' name NATIF', ' exit']);
  });

  it('nom de VLAN vide : pas de ligne name ; modèle inconnu : pas de ports inutilisés', () => {
    const { project, sw } = fixture();
    project.vlans[0].name = '';
    sw.model = 'inconnu';
    const blocks = generateSwitch(project, sw);
    expect(linesOf(blocks, 'vlans').slice(0, 2)).toEqual(['vlan 10', ' exit']);
    expect(linesOf(blocks, 'unused')).toEqual([]);
  });
});

describe('generateDevice', () => {
  it('aiguille selon le type', () => {
    const { project, sw } = fixture();
    expect(generateDevice(project, sw)).toEqual(generateSwitch(project, sw));
    const r = newRouter();
    r.security.vtyPassword = 'v';
    expect(generateDevice(project, r).map((b) => b.id)).toEqual(['base', 'security', 'interfaces', 'roas', 'dhcp', 'routes', 'acl', 'nat', 'vty', 'save']);
  });
});

describe('ports affectés à un VLAN absent du plan', () => {
  it('ne sont pas parqués', () => {
    const { project, sw } = fixture();
    sw.access = [{ ports: 'Fa0/1-10', vlanId: 42 }];
    const blocks = generateSwitch(project, sw);
    expect(linesOf(blocks, 'access')).toEqual([]);
    expect(linesOf(blocks, 'unused')).toEqual([
      'vlan 999', ' name Poubelle', ' exit',
      'interface range FastEthernet0/11 - 24', ' switchport mode access', ' switchport access vlan 999', ' shutdown', ' exit',
      'interface GigabitEthernet0/2', ' switchport mode access', ' switchport access vlan 999', ' shutdown', ' exit']);
  });
});

describe('ports hors modèle, VLAN natif et VLAN poubelle', () => {
  it('entrées hors modèle ignorées, ports du modèle comptés comme utilisés', () => {
    const { project, sw } = fixture();
    sw.access = [{ ports: 'Fa0/20-30', vlanId: 10 }];
    sw.trunks = [{ iface: 'Gi0/5', allowedVlans: [10], nativeVlan: 99 }];
    const blocks = generateSwitch(project, sw);
    expect(linesOf(blocks, 'access')).toEqual([]);
    expect(linesOf(blocks, 'trunks')).toEqual([]);
    const unused = linesOf(blocks, 'unused').join('\n');
    expect(unused).toContain('interface range FastEthernet0/1 - 19');
    expect(unused).not.toMatch(/FastEthernet0\/2[0-4]/);
  });

  it('VLAN natif dans vlanIds mais pas dans le plan : créé une seule fois (NATIF)', () => {
    const { project, sw } = fixture();
    project.vlans = project.vlans.filter((v) => v.id !== 99);
    const lines = linesOf(generateSwitch(project, sw), 'vlans');
    expect(lines.filter((l) => l === 'vlan 99')).toHaveLength(1);
    expect(lines.slice(-3)).toEqual(['vlan 99', ' name NATIF', ' exit']);
  });

  it('VLAN poubelle déjà créé : pas de doublon, ports toujours affectés', () => {
    const { project, sw } = fixture();
    sw.parkUnused = { vlanId: 20, name: 'Poubelle' };
    const unused = linesOf(generateSwitch(project, sw), 'unused');
    expect(unused[0]).toBe('interface range FastEthernet0/21 - 24');
    expect(unused).toContain(' switchport access vlan 20');
    expect(unused).not.toContain('vlan 20');
  });
});

describe('adresse d’administration refusée par l’IOS (I2)', () => {
  it('omet l’adresse réseau ou /32 de l’interface VLAN', () => {
    for (const ip of ['192.168.10.0/24', '192.168.10.255/24', '192.168.10.2/32']) {
      const { project, sw } = fixture();
      sw.mgmt!.ip = ip;
      expect(linesOf(generateSwitch(project, sw), 'mgmt').some((l) => l.includes('ip address'))).toBe(false);
    }
  });
});

describe('VLAN étendus (M4)', () => {
  it('ajoute vtp mode transparent en tête du bloc vlans et l’explique', () => {
    const { project, sw } = fixture();
    project.vlans.push({ id: 1500, name: 'Etendu', network: '' });
    sw.vlanIds.push(1500);
    const vlans = generateSwitch(project, sw).find((b) => b.id === 'vlans')!;
    expect(vlans.lines[0]).toBe('vtp mode transparent');
    expect(vlans.lines.slice(-3)).toEqual(['vlan 1500', ' name Etendu', ' exit']);
    expect(vlans.explanation).toContain('VLAN étendus');
  });

  it('parking étendu seul : la ligne vtp précède quand même sa création', () => {
    const { project, sw } = fixture();
    sw.parkUnused = { vlanId: 4000, name: 'Parking' };
    const blocks = generateSwitch(project, sw);
    expect(linesOf(blocks, 'vlans')[0]).toBe('vtp mode transparent');
    expect(linesOf(blocks, 'unused')[0]).toBe('vlan 4000');
  });

  it('sans VLAN étendu : ni ligne vtp ni explication supplémentaire', () => {
    const { project, sw } = fixture();
    const vlans = generateSwitch(project, sw).find((b) => b.id === 'vlans')!;
    expect(vlans.lines).not.toContain('vtp mode transparent');
    expect(vlans.explanation).not.toContain('VLAN étendus');
  });
});

describe('VLAN 1 et VLAN d’administration (derniers ajustements)', () => {
  it('administration sur le VLAN 1 : interface vlan 1 ; port d’accès dans le VLAN 1 écrit', () => {
    const { project, sw } = fixture();
    sw.mgmt = { vlanId: 1, ip: '172.16.0.2/24', defaultGateway: '' };
    sw.access = [{ ports: 'Fa0/1-2', vlanId: 1 }];
    const blocks = generateSwitch(project, sw);
    expect(linesOf(blocks, 'mgmt')[0]).toBe('interface vlan 1');
    expect(linesOf(blocks, 'access')).toContain(' switchport access vlan 1');
    expect(linesOf(blocks, 'vlans')).not.toContain('vlan 1');
  });

  it('administration sur un VLAN réservé 1002 à 1005 : rien n’est écrit', () => {
    const { project, sw } = fixture();
    sw.mgmt = { vlanId: 1002, ip: '172.16.0.2/24', defaultGateway: '' };
    expect(linesOf(generateSwitch(project, sw), 'mgmt')).toEqual([]);
  });
});

describe('VLAN autorisés écrits en plages', () => {
  const trunk = (allowedVlans: number[], nativeVlan = 1) => {
    const { project, sw } = fixture();
    sw.trunks = [{ iface: 'Gi0/1', allowedVlans, nativeVlan }];
    return linesOf(generateSwitch(project, sw), 'trunks').filter((l) => l.includes('allowed'));
  };

  it('plages à partir de trois numéros qui se suivent', () => {
    expect(trunk([10, 11, 12, 20, 30, 31])).toEqual([' switchport trunk allowed vlan 1,10-12,20,30,31']);
  });

  it('aucun VLAN utilisable : « allowed vlan none », le trunk est fermé à tous les VLAN (R7)', () => {
    for (const [allowed, native] of [[[], NaN], [[NaN, 0, 5000], NaN], [[], 0]] as [number[], number][]) {
      const { project, sw } = fixture();
      sw.trunks = [{ iface: 'Gi0/1', allowedVlans: allowed, nativeVlan: native }];
      expect(linesOf(generateSwitch(project, sw), 'trunks')).toEqual(
        ['interface GigabitEthernet0/1', ' switchport mode trunk', ' switchport trunk allowed vlan none', ' no shutdown', ' exit']);
    }
    const { project, sw } = fixture();
    sw.model = '3560-24PS';
    sw.trunks = [{ iface: 'Gi0/1', allowedVlans: [], nativeVlan: NaN }];
    expect(linesOf(generateSwitch(project, sw), 'trunks')).toEqual(['interface GigabitEthernet0/1',
      ' switchport trunk encapsulation dot1q', ' switchport mode trunk', ' switchport trunk allowed vlan none', ' no shutdown', ' exit']);
  });

  it('3650 : ni commande ni explication d’encapsulation, que son IOS refuse', () => {
    const { project, sw } = fixture();
    sw.model = '3650-24PS';
    sw.trunks = [{ iface: 'Gi1/1/1', allowedVlans: [], nativeVlan: NaN }];
    const blocks = generateSwitch(project, sw);
    expect(linesOf(blocks, 'trunks')).toEqual(
      ['interface GigabitEthernet1/1/1', ' switchport mode trunk', ' switchport trunk allowed vlan none', ' no shutdown', ' exit']);
    expect(JSON.stringify(blocks.find((b) => b.id === 'trunks'))).not.toContain('encapsulation');
  });

  it('liste longue coupée en « allowed vlan add », sans perdre de VLAN', () => {
    const ids = Array.from({ length: 60 }, (_, i) => 1100 + 2 * i);
    const lines = trunk(ids);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines[0]).toMatch(/^ switchport trunk allowed vlan 1,1100,/);
    for (const l of lines.slice(1)) expect(l).toMatch(/^ switchport trunk allowed vlan add \d/);
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(120);
    expect(lines.flatMap((l) => l.replace(/^.* /, '').split(',').map(Number))).toEqual([1, ...ids]);
  });
});

describe('D3 : noms de ports saisis en minuscules ou avec des espaces', () => {
  it('ports d’accès et trunk écrits avec le nom canonique, ports inutilisés corrects', () => {
    const { project, sw } = fixture();
    sw.access = [{ ports: 'fa0/1 - 10', vlanId: 10 }, { ports: 'Fa0/11-20', vlanId: 20 }];
    sw.trunks = [{ iface: ' gi0/1 ', allowedVlans: [10, 20], nativeVlan: 99 }];
    const blocks = generateSwitch(project, sw);
    expect(linesOf(blocks, 'access')[0]).toBe('interface range FastEthernet0/1 - 10');
    expect(linesOf(blocks, 'trunks')[0]).toBe('interface GigabitEthernet0/1');
    expect(linesOf(blocks, 'unused').filter((l) => l.startsWith('interface'))).toEqual(['interface range FastEthernet0/21 - 24', 'interface GigabitEthernet0/2']);
  });
});
