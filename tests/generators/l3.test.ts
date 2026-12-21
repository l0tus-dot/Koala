import { describe, expect, it } from 'vitest';
import { aclTargets } from '../../src/generators/cisco-ios/acl';
import { generateRouter, generateSwitch } from '../../src/generators/cisco-ios/index';
import { l3Active, l3Subnets } from '../../src/generators/cisco-ios/l3';
import { EXPLANATIONS } from '../../src/generators/cisco-ios/explanations';
import { newAcl, newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { Block } from '../../src/generators/types';

function fixture() {
  const project = newProject('Lab', 'project');
  project.vlans = [
    { id: 10, name: 'Eleves', network: '192.168.10.0/24', gateway: '192.168.10.254' },
    { id: 20, name: 'Profs', network: '192.168.20.0/24', gateway: '192.168.20.254' },
    { id: 30, name: 'Sans_passerelle', network: '192.168.30.0/24' },
  ];
  const sw = newSwitch('3560-24PS');
  sw.hostname = 'DSW1';
  sw.vlanIds = [10, 20, 30];
  sw.access = [{ ports: 'Fa0/1-10', vlanId: 10 }];
  sw.trunks = [{ iface: 'Gi0/2', allowedVlans: [10, 20], nativeVlan: 1 }];
  sw.l3 = {
    ...newSwitchL3(),
    svis: [{ vlanId: 10, helperAddress: '' }, { vlanId: 20, helperAddress: '192.168.10.5' }],
    routedPorts: [{ iface: 'Gi0/1', ip: '10.0.0.2/30', description: 'Vers R1' }],
    defaultRoute: '10.0.0.1',
  };
  project.devices = [sw];
  return { project, sw };
}
const linesOf = (blocks: Block[], id: string) => blocks.find((b) => b.id === id)?.lines ?? [];

describe('génération du 3560', () => {
  it('blocs trunks, routing, routes et ordre des blocs', () => {
    const { project, sw } = fixture();
    const blocks = generateSwitch(project, sw);
    const lines = (id: string) => linesOf(blocks, id);
    expect(lines('trunks')).toEqual(['interface GigabitEthernet0/2', ' switchport trunk encapsulation dot1q', ' switchport mode trunk',
      ' switchport trunk native vlan 1', ' switchport trunk allowed vlan 1,10,20', ' no shutdown', ' exit']);
    expect(lines('routing')).toEqual([
      'ip routing',
      'interface vlan 10', ' description Passerelle VLAN 10', ' ip address 192.168.10.254 255.255.255.0', ' no shutdown', ' exit',
      'interface vlan 20', ' description Passerelle VLAN 20', ' ip address 192.168.20.254 255.255.255.0', ' ip helper-address 192.168.10.5', ' no shutdown', ' exit',
      'interface GigabitEthernet0/1', ' description Vers R1', ' no switchport', ' ip address 10.0.0.2 255.255.255.252', ' no shutdown', ' exit',
    ]);
    expect(lines('routes')).toEqual(['ip route 0.0.0.0 0.0.0.0 10.0.0.1']);
    expect(blocks.map((b) => b.id)).toEqual(['base', 'security', 'vlans', 'access', 'trunks', 'unused', 'acl', 'mgmt', 'routing', 'dhcp', 'routes', 'vty', 'save']);
    expect(lines('unused')).toEqual([]);
  });

  it('explication du bloc routing', () => {
    const text = EXPLANATIONS.routing.text;
    for (const part of ['ip routing', 'SVI', 'no switchport', 'ip default-gateway', 'route par défaut', 'NAT', 'routeur de bordure']) {
      expect(text).toContain(part);
    }
  });

  it('l3Active et ipRouting faux : ni ip routing ni routes, ip default-gateway réécrit', () => {
    const { project, sw } = fixture();
    sw.mgmt = { vlanId: 99, ip: '192.168.99.2/24', defaultGateway: '192.168.99.1' };
    expect(l3Active(sw)).toBe(true);
    expect(linesOf(generateSwitch(project, sw), 'mgmt')).toEqual(['interface vlan 99', ' ip address 192.168.99.2 255.255.255.0', ' no shutdown', ' exit']);
    sw.l3!.ipRouting = false;
    expect(l3Active(sw)).toBe(false);
    const blocks = generateSwitch(project, sw);
    expect(linesOf(blocks, 'routing')[0]).toBe('interface vlan 10');
    expect(linesOf(blocks, 'routing')).toContain(' no switchport');
    expect(linesOf(blocks, 'routes')).toEqual([]);
    expect(linesOf(blocks, 'mgmt')).toContain('ip default-gateway 192.168.99.1');
  });

  it('VLAN de gestion aussi SVI de routage : écrit une seule fois, en SVI de routage', () => {
    const { project, sw } = fixture();
    sw.mgmt = { vlanId: 10, ip: '192.168.10.2/24', defaultGateway: '192.168.10.254' };
    const blocks = generateSwitch(project, sw);
    expect(linesOf(blocks, 'mgmt')).toEqual([]);
    const all = blocks.flatMap((b) => b.lines);
    expect(all.filter((l) => l === 'interface vlan 10')).toHaveLength(1);
  });

  it('même switch passé en 2960 : aucune ligne L3, trunk sans encapsulation', () => {
    const { project, sw } = fixture();
    sw.model = '2960-24TT';
    sw.aclBindings = [];
    const blocks = generateSwitch(project, sw);
    expect(blocks.map((b) => b.id)).toEqual(['base', 'security', 'vlans', 'access', 'trunks', 'unused', 'acl', 'mgmt', 'vty', 'save']);
    const all = blocks.flatMap((b) => b.lines).join('\n');
    expect(all).not.toContain('ip routing');
    expect(all).not.toContain('encapsulation');
    expect(all).not.toContain('no switchport');
    expect(all).not.toContain('ip route');
    expect(aclTargets(project, sw)).toEqual([]);
    expect(l3Subnets(project, sw)).toEqual([]);
    expect(l3Active(sw)).toBe(false);
  });

  it('port routé aussi déclaré en access : écrit une seule fois, en routé', () => {
    const { project, sw } = fixture();
    sw.l3!.routedPorts.push({ iface: 'Fa0/5', ip: '10.0.1.1/30', description: '' });
    sw.trunks.push({ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1 });
    sw.parkUnused = { vlanId: 999, name: 'Poubelle' };
    const blocks = generateSwitch(project, sw);
    expect(linesOf(blocks, 'access')).toEqual([
      'interface range FastEthernet0/1 - 4', ' switchport mode access', ' switchport access vlan 10', ' no shutdown', ' exit',
      'interface range FastEthernet0/6 - 10', ' switchport mode access', ' switchport access vlan 10', ' no shutdown', ' exit']);
    expect(linesOf(blocks, 'trunks').filter((l) => l.startsWith('interface'))).toEqual(['interface GigabitEthernet0/2']);
    expect(linesOf(blocks, 'unused').filter((l) => l.startsWith('interface'))).toEqual(['interface range FastEthernet0/11 - 24']);
    const all = blocks.flatMap((b) => b.lines);
    expect(all.filter((l) => l.includes('FastEthernet0/5'))).toEqual(['interface FastEthernet0/5']);
    expect(all.filter((l) => l === 'interface GigabitEthernet0/1')).toHaveLength(1);
  });

  it('doublons (SVI, port routé) : chacun écrit une seule fois, le premier l\'emporte', () => {
    const { project, sw } = fixture();
    sw.l3!.svis.push({ vlanId: 10, helperAddress: '1.1.1.1' });
    sw.l3!.routedPorts.push({ iface: 'Gi0/1', ip: '10.9.9.1/30', description: 'Doublon' });
    const lines = linesOf(generateSwitch(project, sw), 'routing');
    expect(lines.filter((l) => l === 'interface vlan 10')).toHaveLength(1);
    expect(lines).not.toContain(' ip helper-address 1.1.1.1');
    expect(lines.filter((l) => l === 'interface GigabitEthernet0/1')).toHaveLength(1);
    expect(lines).not.toContain(' description Doublon');
  });

  it('SVI sur un VLAN sans passerelle ou non créé : non écrite', () => {
    const { project, sw } = fixture();
    sw.l3!.svis.push({ vlanId: 30, helperAddress: '' });
    sw.vlanIds = [10, 30];
    const lines = linesOf(generateSwitch(project, sw), 'routing');
    expect(lines).not.toContain('interface vlan 30');
    expect(lines).not.toContain('interface vlan 20');
    expect(lines).toContain('interface vlan 10');
  });

  it('pool DHCP : mêmes lignes qu\'un routeur', () => {
    const { project, sw } = fixture();
    const pool = { vlanId: 10, dns: '8.8.8.8', domainName: 'lab.local', excluded: [{ from: '192.168.10.1', to: '192.168.10.10' }] };
    sw.l3!.dhcp = [pool];
    const r = newRouter();
    r.dhcp = [pool];
    const expected = linesOf(generateRouter(project, r), 'dhcp');
    expect(expected.length).toBeGreaterThan(0);
    expect(linesOf(generateSwitch(project, sw), 'dhcp')).toEqual(expected);
  });

  it('ACL étendue 110 en in sur Vlan20 : ip access-group dans la SVI 20', () => {
    const { project, sw } = fixture();
    const acl = newAcl('extended', []);
    acl.number = 110;
    sw.acls = [acl];
    sw.aclBindings = [{ aclId: acl.id, iface: 'Vlan20', direction: 'in' }];
    const blocks = generateSwitch(project, sw);
    expect(linesOf(blocks, 'acl')).toEqual(['no access-list 110', 'access-list 110 permit ip any any']);
    const lines = linesOf(blocks, 'routing');
    const start = lines.indexOf('interface vlan 20');
    expect(lines.slice(start, start + 7)).toEqual(['interface vlan 20', ' description Passerelle VLAN 20',
      ' ip address 192.168.20.254 255.255.255.0', ' ip helper-address 192.168.10.5', ' ip access-group 110 in', ' no shutdown', ' exit']);
  });

  it('ACL sur un port routé, ignorée sur un 2960', () => {
    const { project, sw } = fixture();
    const acl = newAcl('standard', []);
    sw.acls = [acl];
    sw.aclBindings = [{ aclId: acl.id, iface: 'Gi0/1', direction: 'out' }];
    expect(linesOf(generateSwitch(project, sw), 'routing')).toContain(' ip access-group 10 out');
    sw.model = '2960-24TT';
    expect(generateSwitch(project, sw).flatMap((b) => b.lines)).not.toContain(' ip access-group 10 out');
  });

  it('aclTargets d\'un 3560 : ports routés valides puis SVI écrites', () => {
    const { project, sw } = fixture();
    sw.l3!.routedPorts.push({ iface: 'Gi9/9', ip: '', description: '' });
    expect(aclTargets(project, sw)).toEqual(['Gi0/1', 'Vlan10', 'Vlan20']);
  });

  it('l3Subnets : SVI puis ports routés ; routeur inchangé', () => {
    const { project, sw } = fixture();
    expect(l3Subnets(project, sw).map((s) => s.source)).toEqual([
      { kind: 'svi', vlanId: 10 }, { kind: 'svi', vlanId: 20 }, { kind: 'routed', index: 0 }]);
    const r = newRouter();
    r.interfaces = [{ iface: 'Gi0/0', ip: '10.0.0.1/30', description: '' }];
    expect(l3Subnets(project, r).map((s) => s.source)).toEqual([{ kind: 'iface', index: 0 }]);
  });

  it('explication du bloc acl d\'un 3560 : propre au switch L3, sans NAT', () => {
    const { project, sw } = fixture();
    const text = generateSwitch(project, sw).find((b) => b.id === 'acl')!.explanation;
    for (const part of ['première règle', 'deny implicite', 'près de la destination', 'près de la source', 'wildcard',
      'ip access-group', 'SVI', 'port routé', 'access-class', 'console']) {
      expect(text).toContain(part);
    }
    expect(text).not.toContain('NAT');
    expect(text).not.toContain('routeur');
    sw.model = '2960-24TT';
    expect(generateSwitch(project, sw).find((b) => b.id === 'acl')!.explanation).toContain('switch de niveau 2');
  });

  it('explication du bloc mgmt d\'un 3560 : ni « niveau 2 » ni passerelle si le routage est actif', () => {
    const { project, sw } = fixture();
    sw.mgmt = { vlanId: 99, ip: '192.168.99.2/24', defaultGateway: '192.168.99.1' };
    const mgmt = () => generateSwitch(project, sw).find((b) => b.id === 'mgmt')!.explanation;
    expect(mgmt()).not.toContain('niveau 2');
    expect(mgmt()).toContain('ip default-gateway');
    expect(mgmt()).toContain('routage');
    sw.l3!.ipRouting = false;
    expect(mgmt()).not.toContain('niveau 2');
    expect(mgmt()).not.toContain('pas besoin');
    sw.model = '2960-24TT';
    expect(mgmt()).toBe(EXPLANATIONS.mgmt.text);
  });

  it('SVI d\'administration en tête du contrôle de chevauchement : SVI de routage chevauchante non écrite', () => {
    const { project, sw } = fixture();
    sw.mgmt = { vlanId: 99, ip: '192.168.10.2/24', defaultGateway: '' };
    expect(l3Subnets(project, sw).map((s) => s.source)).toEqual([
      { kind: 'mgmt', vlanId: 99 }, { kind: 'svi', vlanId: 10 }, { kind: 'svi', vlanId: 20 }, { kind: 'routed', index: 0 }]);
    const blocks = generateSwitch(project, sw);
    expect(linesOf(blocks, 'mgmt')).toEqual(['interface vlan 99', ' ip address 192.168.10.2 255.255.255.0', ' no shutdown', ' exit']);
    expect(linesOf(blocks, 'routing')).not.toContain('interface vlan 10');
    expect(linesOf(blocks, 'routing')).toContain('interface vlan 20');
    expect(aclTargets(project, sw)).toEqual(['Gi0/1', 'Vlan20']);
  });

  it('SVI d\'administration sans chevauchement : sortie inchangée', () => {
    const { project, sw } = fixture();
    const before = linesOf(generateSwitch(project, sw), 'routing');
    sw.mgmt = { vlanId: 99, ip: '192.168.99.2/24', defaultGateway: '' };
    expect(linesOf(generateSwitch(project, sw), 'routing')).toEqual(before);
    sw.mgmt = { vlanId: 10, ip: '192.168.10.2/24', defaultGateway: '' };
    expect(l3Subnets(project, sw).map((s) => s.source.kind)).toEqual(['svi', 'svi', 'routed']);
    expect(linesOf(generateSwitch(project, sw), 'routing')).toEqual(before);
  });

  it('port routé seul (ni access ni trunk) : hors du bloc unused', () => {
    const { project, sw } = fixture();
    sw.parkUnused = { vlanId: 999, name: 'Poubelle' };
    sw.l3!.routedPorts.push({ iface: 'Fa0/24', ip: '10.0.2.1/30', description: '' });
    const unused = linesOf(generateSwitch(project, sw), 'unused').filter((l) => l.startsWith('interface'));
    expect(unused).toEqual(['interface range FastEthernet0/11 - 23']);
  });

  it('explications : « out » sort du switch ; routes d\'un équipement de niveau 3', () => {
    const { project, sw } = fixture();
    const blocks = generateSwitch(project, sw);
    expect(blocks.find((b) => b.id === 'acl')!.explanation).toContain('ce qui sort du switch par cette interface');
    const routes = blocks.find((b) => b.id === 'routes')!.explanation;
    expect(routes).toContain('Un équipement de niveau 3');
    expect(routes).not.toContain('Un routeur');
    expect(linesOf(generateRouter(project, newRouter()), 'routes')).toEqual([]);
    expect(generateRouter(project, newRouter()).find((b) => b.id === 'routes')!.explanation).toBe(EXPLANATIONS.routes.text);
  });

  it('explication acl : le trafic interne au VLAN n\'est pas filtré (3560 seulement)', () => {
    const { project, sw } = fixture();
    const note = '(le trafic qui reste dans le VLAN n\'est pas filtré : seul le trafic routé passe par la SVI)';
    expect(generateSwitch(project, sw).find((b) => b.id === 'acl')!.explanation).toContain(note);
    expect(EXPLANATIONS.acl.text).not.toContain(note);
  });

  it('explication routing : sans ip routing, les SVI ne sont pas présentées comme des passerelles', () => {
    const { project, sw } = fixture();
    const text = () => generateSwitch(project, sw).find((b) => b.id === 'routing')!.explanation;
    expect(text()).toBe(EXPLANATIONS.routing.text);
    sw.l3!.ipRouting = false;
    expect(text()).toContain('sans ip routing, les SVI ont une adresse mais les VLANs ne sont pas routés entre eux');
    expect(text()).not.toContain('devient la passerelle');
    expect(text()).not.toContain('transforme');
    expect(text()).toContain('no switchport');
  });

  it('3560 sans l3 : blocs L3 vides, trunk avec encapsulation', () => {
    const { project, sw } = fixture();
    delete sw.l3;
    const blocks = generateSwitch(project, sw);
    expect(linesOf(blocks, 'routing')).toEqual([]);
    expect(linesOf(blocks, 'routes')).toEqual([]);
    expect(linesOf(blocks, 'trunks')).toContain(' switchport trunk encapsulation dot1q');
  });
});
