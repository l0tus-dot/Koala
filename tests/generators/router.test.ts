import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios/index';
import { defaultExclusions, generateRouter } from '../../src/generators/cisco-ios/router';
import { renderConfig } from '../../src/generators/render';
import { newProject, newRouter } from '../../src/model/factories';
import { r1, validProject } from '../validation/helpers';
import type { Block } from '../../src/generators/types';

function fixture() {
  const project = newProject('Lab', 'project');
  project.vlans = [
    { id: 10, name: 'Eleves', network: '192.168.10.0/24', gateway: '192.168.10.1' },
    { id: 20, name: 'Profs', network: '192.168.20.0/24', gateway: '192.168.20.254' },
    { id: 99, name: 'Natif', network: '' },
  ];
  const r = newRouter('2911');
  r.interfaces = [{ iface: 'Gi0/1', ip: '10.0.0.1/30', description: 'Vers R2' }];
  r.roas = { iface: 'Gi0/0', vlanIds: [10, 20], nativeVlan: 99, helperAddress: '' };
  r.staticRoutes = [{ network: '172.16.0.0/16', nextHop: '10.0.0.2' }];
  r.defaultRoute = '10.0.0.2';
  r.dhcp = [{ vlanId: 10, dns: '8.8.8.8', domainName: 'lab.local', excluded: defaultExclusions(project.vlans[0]) }];
  project.devices = [r];
  return { project, r };
}
const linesOf = (blocks: Block[], id: string) => blocks.find((b) => b.id === id)!.lines;

describe('generateRouter', () => {
  it('génère tous les blocs', () => {
    const { project, r } = fixture();
    const blocks = generateDevice(project, r);
    const lines = (id: string) => linesOf(blocks, id);
    expect(lines('interfaces')).toEqual(['interface GigabitEthernet0/1', ' description Vers R2', ' ip address 10.0.0.1 255.255.255.252', ' no shutdown', ' exit']);
    expect(lines('roas')).toEqual([
      'interface GigabitEthernet0/0', ' no shutdown', ' exit',
      'interface GigabitEthernet0/0.10', ' description VLAN 10', ' encapsulation dot1Q 10', ' ip address 192.168.10.1 255.255.255.0', ' exit',
      'interface GigabitEthernet0/0.20', ' description VLAN 20', ' encapsulation dot1Q 20', ' ip address 192.168.20.254 255.255.255.0', ' exit',
      'interface GigabitEthernet0/0.99', ' description VLAN 99 natif', ' encapsulation dot1Q 99 native', ' exit']);
    expect(lines('routes')).toEqual(['ip route 172.16.0.0 255.255.0.0 10.0.0.2', 'ip route 0.0.0.0 0.0.0.0 10.0.0.2']);
    expect(lines('dhcp')).toEqual([
      'ip dhcp excluded-address 192.168.10.1 192.168.10.10',
      'ip dhcp pool VLAN10', ' network 192.168.10.0 255.255.255.0', ' default-router 192.168.10.1', ' dns-server 8.8.8.8', ' domain-name lab.local', ' exit']);
    expect(blocks.map((b) => b.id)).toEqual(['base', 'security', 'interfaces', 'roas', 'dhcp', 'routes', 'acl', 'nat', 'vty', 'save']);
  });

  it('calcule les exclusions par défaut', () => {
    const { project } = fixture();
    expect(defaultExclusions(project.vlans[0])).toEqual([{ from: '192.168.10.1', to: '192.168.10.10' }]);
    expect(defaultExclusions(project.vlans[1])).toEqual([{ from: '192.168.20.1', to: '192.168.20.10' }, { from: '192.168.20.254', to: '192.168.20.254' }]);
    expect(defaultExclusions(project.vlans[2])).toEqual([]);
  });

  it('exclusions par défaut : au plus un quart des adresses utilisables, passerelle en plus', () => {
    const of = (network: string, gateway: string) => defaultExclusions({ id: 1, name: '', network, gateway }).map((e) => `${e.from}-${e.to}`);
    expect(of('10.0.0.0/30', '10.0.0.2')).toEqual(['10.0.0.2-10.0.0.2']);
    expect(of('10.0.0.0/30', '10.0.0.1')).toEqual(['10.0.0.1-10.0.0.1']);
    expect(of('10.0.0.0/29', '10.0.0.6')).toEqual(['10.0.0.1-10.0.0.1', '10.0.0.6-10.0.0.6']);
    expect(of('10.0.0.0/28', '10.0.0.1')).toEqual(['10.0.0.1-10.0.0.3']);
    expect(of('10.0.0.0/28', '10.0.0.4')).toEqual(['10.0.0.1-10.0.0.3', '10.0.0.4-10.0.0.4']);
    expect(of('10.0.0.0/27', '10.0.0.30')).toEqual(['10.0.0.1-10.0.0.7', '10.0.0.30-10.0.0.30']);
    expect(of('10.0.0.0/26', '10.0.0.62')).toEqual(['10.0.0.1-10.0.0.10', '10.0.0.62-10.0.0.62']);
    expect(of('10.0.0.0/30', '')).toEqual([]);
  });

  it('ajoute le helper-address sur chaque sous-interface', () => {
    const { project, r } = fixture();
    r.roas!.helperAddress = '192.168.1.5';
    const roas = linesOf(generateRouter(project, r), 'roas');
    expect(roas.filter((l) => l === ' ip helper-address 192.168.1.5')).toHaveLength(2);
  });

  it('ignore un pool DHCP sans passerelle, sans exception', () => {
    const { project, r } = fixture();
    r.dhcp = [{ vlanId: 99, dns: '', domainName: '', excluded: [] }];
    expect(linesOf(generateRouter(project, r), 'dhcp')).toEqual([]);
  });

  it('ignore un pool DHCP au réseau ou à la passerelle inutilisable', () => {
    const { project, r } = fixture();
    for (const [network, gateway] of [['192.168.10.0/24', '192.168.10.0'], ['192.168.10.0/24', '192.168.10.255'], ['192.168.10.0/31', '192.168.10.1'],
      ['192.168.10.1/32', '192.168.10.1'], ['127.0.0.0/8', '127.0.0.1'], ['0.0.0.0/8', '10.0.0.1'], ['224.0.0.0/24', '10.0.0.1']]) {
      Object.assign(project.vlans[0], { network, gateway });
      expect([network, gateway, linesOf(generateRouter(project, r), 'dhcp')]).toEqual([network, gateway, []]);
    }
  });

  it('émet une seule adresse quand from === to et omet dns/domaine vides', () => {
    const { project, r } = fixture();
    r.dhcp = [{ vlanId: 10, dns: '', domainName: '', excluded: [{ from: '192.168.10.5', to: '192.168.10.5' }] }];
    expect(linesOf(generateRouter(project, r), 'dhcp')).toEqual([
      'ip dhcp excluded-address 192.168.10.5',
      'ip dhcp pool VLAN10', ' network 192.168.10.0 255.255.255.0', ' default-router 192.168.10.1', ' exit']);
  });

  it('enchaîne plusieurs pools dans l’ordre', () => {
    const { project, r } = fixture();
    r.dhcp.push({ vlanId: 20, dns: '', domainName: '', excluded: defaultExclusions(project.vlans[1]) });
    const dhcp = linesOf(generateRouter(project, r), 'dhcp');
    expect(dhcp.filter((l) => l.startsWith('ip dhcp pool'))).toEqual(['ip dhcp pool VLAN10', 'ip dhcp pool VLAN20']);
    expect(dhcp.indexOf('ip dhcp excluded-address 192.168.20.1 192.168.20.10')).toBeGreaterThan(dhcp.indexOf('ip dhcp pool VLAN10'));
  });

  it('ignore les interfaces invalides ou hors modèle, sans exception', () => {
    const { project, r } = fixture();
    r.interfaces = [
      { iface: 'Gi0/0-1', ip: '', description: '' },
      { iface: 'Gi0/9', ip: '', description: '' },
      { iface: 'Gi0/2', ip: 'nimporte', description: 'a\r\nb' },
    ];
    r.roas = { iface: 'Gi0/9', vlanIds: [10], helperAddress: '' };
    const blocks = generateRouter(project, r);
    expect(linesOf(blocks, 'interfaces')).toEqual(['interface GigabitEthernet0/2', ' description a b', ' no shutdown', ' exit']);
    expect(linesOf(blocks, 'roas')).toEqual([]);
  });

  it('ignore les VLAN ROAS absents ou sans passerelle, et nomme les sous-interfaces d’un 4321', () => {
    const { project, r } = fixture();
    r.model = '4321';
    r.interfaces = [];
    r.roas = { iface: 'Gi0/0/0', vlanIds: [10, 20, 77], helperAddress: '' };
    project.vlans[1].gateway = undefined;
    const roas = linesOf(generateRouter(project, r), 'roas');
    expect(roas).toEqual([
      'interface GigabitEthernet0/0/0', ' no shutdown', ' exit',
      'interface GigabitEthernet0/0/0.10', ' description VLAN 10', ' encapsulation dot1Q 10', ' ip address 192.168.10.1 255.255.255.0', ' exit']);
  });

  it('natif avec passerelle : ip address ; natif absent du plan : sous-interface native sans IP', () => {
    const { project, r } = fixture();
    project.vlans[2] = { id: 99, name: 'Natif', network: '10.99.0.0/24', gateway: '10.99.0.1' };
    expect(linesOf(generateRouter(project, r), 'roas').slice(-5)).toEqual([
      'interface GigabitEthernet0/0.99', ' description VLAN 99 natif', ' encapsulation dot1Q 99 native', ' ip address 10.99.0.1 255.255.255.0', ' exit']);
    r.roas!.nativeVlan = 88;
    expect(linesOf(generateRouter(project, r), 'roas').slice(-4)).toEqual([
      'interface GigabitEthernet0/0.88', ' description VLAN 88 natif', ' encapsulation dot1Q 88 native', ' exit']);
  });

  it('description blanche : pas de ligne ; exclusion inversée ou invalide : ignorée', () => {
    const { project, r } = fixture();
    r.interfaces = [{ iface: 'Gi0/1', ip: '', description: '  \r\n ' }];
    expect(linesOf(generateRouter(project, r), 'interfaces')).toEqual(['interface GigabitEthernet0/1', ' no shutdown', ' exit']);
    r.dhcp[0].excluded = [{ from: '192.168.10.9', to: '192.168.10.2' }, { from: 'x', to: '192.168.10.2' }, { from: '192.168.10.3', to: '192.168.10.4' }];
    expect(linesOf(generateRouter(project, r), 'dhcp').filter((l) => l.startsWith('ip dhcp excluded'))).toEqual(['ip dhcp excluded-address 192.168.10.3 192.168.10.4']);
  });

  it('omet les routes invalides', () => {
    const { project, r } = fixture();
    r.staticRoutes = [{ network: 'x', nextHop: '10.0.0.2' }, { network: '10.1.0.0/16', nextHop: '' }];
    r.defaultRoute = '';
    expect(linesOf(generateRouter(project, r), 'routes')).toEqual([]);
  });
});

describe('adresses refusées par l’IOS (I2)', () => {
  it('omet l’adresse réseau, de diffusion, /31, /32 et /0 sur une interface', () => {
    for (const ip of ['10.0.0.0/30', '10.0.0.3/30', '10.0.0.1/31', '10.0.0.1/32', '10.0.0.1/0']) {
      const { project, r } = fixture();
      r.interfaces[0].ip = ip;
      expect(linesOf(generateRouter(project, r), 'interfaces')).toEqual(['interface GigabitEthernet0/1', ' description Vers R2', ' no shutdown', ' exit']);
    }
  });

  it('omet une sous-interface dont la passerelle est l’adresse réseau', () => {
    const { project, r } = fixture();
    project.vlans[0].gateway = '192.168.10.0';
    expect(linesOf(generateRouter(project, r), 'roas').join('\n')).not.toContain('GigabitEthernet0/0.10');
  });

  it('omet l’adresse qui chevauche une interface déjà configurée', () => {
    const { project, r } = fixture();
    r.interfaces.push({ iface: 'Gi0/2', ip: '10.0.0.2/30', description: '' });
    const lines = linesOf(generateRouter(project, r), 'interfaces');
    expect(lines.filter((l) => l.startsWith(' ip address'))).toEqual([' ip address 10.0.0.1 255.255.255.252']);
    r.interfaces = [{ iface: 'Gi0/1', ip: '192.168.20.5/24', description: '' }];
    expect(linesOf(generateRouter(project, r), 'roas').join('\n')).not.toContain('GigabitEthernet0/0.20');
  });
});

describe('description en ASCII sans « ? » (I4, M3)', () => {
  it('translittère la description et retire « ? »', () => {
    const { project, r } = fixture();
    r.interfaces[0].description = 'Vers l’étage ?';
    expect(linesOf(generateRouter(project, r), 'interfaces')).toContain(" description Vers l'etage");
  });
});

describe('interface saisie deux fois', () => {
  it('une interface saisie deux fois (« Gi0/1 », « gi0/1 ») n’est configurée qu’une fois', () => {
    const p = validProject();
    r1(p).interfaces.push({ iface: 'gi0/1', ip: '10.1.0.1/24', description: '' });
    const text = renderConfig(generateDevice(p, r1(p)), { comments: false });
    expect(text.match(/^interface GigabitEthernet0\/1$/gm)).toHaveLength(1);
  });
});
