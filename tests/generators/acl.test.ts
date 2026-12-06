import { describe, expect, it } from 'vitest';
import { aclRef, aclTargets, deviceAclLines } from '../../src/generators/cisco-ios/acl';
import { generateDevice } from '../../src/generators/cisco-ios/index';
import { EXPLANATIONS, SWITCH_ACL_TEXT, vtyExplanation } from '../../src/generators/cisco-ios/explanations';
import { natAclWritten } from '../../src/generators/cisco-ios/router';
import { renderConfig } from '../../src/generators/render';
import type { Block } from '../../src/generators/types';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import type { Acl, AclRule } from '../../src/model/types';

const rule = (o: Partial<AclRule>): AclRule => ({
  action: 'permit', protocol: 'ip', src: { kind: 'any' }, dst: { kind: 'any' }, port: null, remark: '', ...o,
});
const acl = (o: Partial<Acl>): Acl => ({ id: 'x', type: 'standard', naming: 'numbered', number: 10, name: '', rules: [], ...o });
/** Lignes du bloc acl d'un routeur portant ces ACL. */
const aclLines = (acls: Acl[]): string[] => deviceAclLines({ ...newRouter('2911'), acls });

function lab() {
  const project = newProject('Lab', 'project');
  project.vlans = [
    { id: 10, name: 'Profs', network: '192.168.10.0/24', gateway: '192.168.10.1' },
    { id: 20, name: 'Eleves', network: '192.168.20.0/24', gateway: '192.168.20.1' },
  ];
  const r = newRouter('2911');
  r.hostname = 'R1';
  r.save = true;
  r.security.vtyPassword = 'vty';
  r.interfaces = [{ iface: 'Gi0/1', ip: '203.0.113.2/30', description: '' }];
  r.roas = { iface: 'Gi0/0', vlanIds: [10, 20], helperAddress: '' };
  const a = acl({
    id: 'A', type: 'extended', number: 110,
    rules: [
      rule({ protocol: 'tcp', src: { kind: 'net', cidr: '192.168.20.0/24' }, port: 80, remark: 'Eleves vers web' }),
      rule({ protocol: 'tcp', src: { kind: 'net', cidr: '192.168.20.0/24' }, port: 443 }),
      rule({ action: 'deny', src: { kind: 'net', cidr: '192.168.20.0/24' }, dst: { kind: 'net', cidr: '192.168.10.0/24' } }),
      rule({}),
    ],
  });
  const b = acl({ id: 'B', naming: 'named', name: 'ADMIN SSH', rules: [rule({ src: { kind: 'net', cidr: '192.168.10.0/24' } })] });
  r.acls = [a, b];
  r.aclBindings = [{ aclId: 'A', iface: 'Gi0/0.20', direction: 'in' }];
  r.vtyAcl = 'B';
  project.devices = [r];
  return { project, r };
}
const get = (blocks: Block[], id: string) => blocks.find((b) => b.id === id)?.lines ?? [];

describe('génération des ACL', () => {
  it('écrit les définitions, l\'application ROAS et l\'access-class', () => {
    const { project, r } = lab();
    const blocks = generateDevice(project, r);
    expect(get(blocks, 'acl')).toEqual([
      'no access-list 110',
      'access-list 110 remark Eleves vers web',
      'access-list 110 permit tcp 192.168.20.0 0.0.0.255 any eq 80',
      'access-list 110 permit tcp 192.168.20.0 0.0.0.255 any eq 443',
      'access-list 110 deny ip 192.168.20.0 0.0.0.255 192.168.10.0 0.0.0.255',
      'access-list 110 permit ip any any',
      'no ip access-list standard ADMIN_SSH',
      'ip access-list standard ADMIN_SSH',
      ' permit 192.168.10.0 0.0.0.255',
      ' exit',
    ]);
    const roas = get(blocks, 'roas');
    const start = roas.indexOf('interface GigabitEthernet0/0.20');
    const end = roas.indexOf(' exit', start);
    expect(roas[end - 1]).toBe(' ip access-group 110 in');
    expect(roas.filter((l) => l.includes('access-group'))).toHaveLength(1);
    expect(get(blocks, 'vty')).toEqual(['line vty 0 4', ' password vty', ' login', ' access-class ADMIN_SSH in', ' exit']);
    expect(blocks.map((x) => x.id).slice(-5)).toEqual(['routes', 'acl', 'nat', 'vty', 'save']);
  });

  it('interface physique : après ip nat, avant no shutdown, dans l\'ordre des applications', () => {
    const { project, r } = lab();
    r.interfaces[0].nat = 'outside';
    r.aclBindings = [
      { aclId: 'A', iface: 'Gi0/1', direction: 'out' },
      { aclId: 'B', iface: 'Gi0/1', direction: 'in' },
    ];
    expect(get(generateDevice(project, r), 'interfaces')).toEqual([
      'interface GigabitEthernet0/1',
      ' ip address 203.0.113.2 255.255.255.252',
      ' ip nat outside',
      ' ip access-group 110 out',
      ' ip access-group ADMIN_SSH in',
      ' no shutdown',
      ' exit',
    ]);
  });

  it('host, net /32, adresse illisible', () => {
    expect(aclLines([acl({ rules: [
      rule({ src: { kind: 'host', ip: '192.168.10.5' } }),
      rule({ src: { kind: 'net', cidr: '192.168.10.7/32' } }),
      rule({ src: { kind: 'net', cidr: '192.168.10.9/24' } }),
      rule({ src: { kind: 'host', ip: 'abc' }, remark: 'perdue' }),
      rule({ src: { kind: 'net', cidr: '10.0.0.0' } }),
    ] })])).toEqual([
      'no access-list 10',
      'access-list 10 permit host 192.168.10.5',
      'access-list 10 permit host 192.168.10.7',
      'access-list 10 permit 192.168.10.0 0.0.0.255',
    ]);
  });

  it('standard : protocole, destination et port ignorés ; remarque vide ou sur plusieurs lignes', () => {
    expect(aclLines([acl({ rules: [
      rule({ action: 'deny', protocol: 'tcp', src: { kind: 'host', ip: '10.0.0.1' }, dst: { kind: 'host', ip: '10.0.0.2' }, port: 22, remark: '  ' }),
      rule({ protocol: 'icmp', port: 99999, remark: 'tout\nle reste' }),
    ] })])).toEqual([
      'no access-list 10',
      'access-list 10 deny host 10.0.0.1',
      'access-list 10 remark tout le reste',
      'access-list 10 permit any',
    ]);
  });

  it('étendue : port avec icmp ou ip, ou port invalide, fait omettre la règle', () => {
    expect(aclLines([acl({ type: 'extended', number: 120, rules: [
      rule({ protocol: 'icmp', port: 80 }),
      rule({ protocol: 'ip', port: 80 }),
      rule({ protocol: 'udp', port: 0 }),
      rule({ protocol: 'tcp', port: 70000 }),
      rule({ protocol: 'udp', port: 53, dst: { kind: 'host', ip: '8.8.8.8' } }),
      rule({ protocol: 'icmp', action: 'deny' }),
    ] })])).toEqual([
      'no access-list 120',
      'access-list 120 permit udp any host 8.8.8.8 eq 53',
      'access-list 120 deny icmp any any',
    ]);
  });

  it('nommée étendue avec remarque', () => {
    expect(aclLines([acl({ type: 'extended', naming: 'named', name: 'Accès Web', rules: [rule({ protocol: 'tcp', port: 443, remark: 'HTTPS' })] })])).toEqual([
      'no ip access-list extended Acces_Web',
      'ip access-list extended Acces_Web',
      ' remark HTTPS',
      ' permit tcp any any eq 443',
      ' exit',
    ]);
  });

  it('aclRef : plages et noms', () => {
    expect(aclRef(acl({ number: 99 }))).toBe('99');
    expect(aclRef(acl({ number: 100 }))).toBeNull();
    expect(aclRef(acl({ number: 0 }))).toBeNull();
    expect(aclRef(acl({ number: NaN }))).toBeNull();
    expect(aclRef(acl({ type: 'extended', number: 199 }))).toBe('199');
    expect(aclRef(acl({ type: 'extended', number: 99 }))).toBeNull();
    expect(aclRef(acl({ naming: 'named', name: 'Élèves ?' }))).toBe('Eleves_');
    expect(aclRef(acl({ naming: 'named', name: ' ?! ' }))).toBeNull();
    expect(aclRef(acl({ naming: 'named', name: '10ADMIN' }))).toBeNull();
    expect(aclRef(acl({ naming: 'named', name: '_ADMIN' }))).toBeNull();
  });

  it('remarque : ASCII, sans « ? », 100 caractères au plus', () => {
    const lines = aclLines([acl({ rules: [
      rule({ remark: '  Élèves ? vers « web »  ' }),
      rule({ remark: 'x'.repeat(150) }),
      rule({ remark: '???' }),
    ] })]);
    expect(lines).toEqual([
      'no access-list 10',
      'access-list 10 remark Eleves vers " web "',
      'access-list 10 permit any',
      `access-list 10 remark ${'x'.repeat(100)}`,
      'access-list 10 permit any',
      'access-list 10 permit any',
    ]);
  });

  it('ACL nommée dont le nom ne commence pas par une lettre : ni écrite, ni appliquée', () => {
    const { project, r } = lab();
    r.acls![1].name = '10ADMIN';
    r.aclBindings = [{ aclId: 'B', iface: 'Gi0/1', direction: 'in' }];
    const blocks = generateDevice(project, r);
    expect(get(blocks, 'acl').some((l) => l.includes('ADMIN'))).toBe(false);
    expect(blocks.flatMap((b) => b.lines).some((l) => l.includes('access-group') || l.includes('access-class'))).toBe(false);
  });

  it('une ACL 300 étendue n\'est pas écrite, ni son application', () => {
    const { project, r } = lab();
    r.acls![0].number = 300;
    const blocks = generateDevice(project, r);
    expect(get(blocks, 'acl').some((l) => l.includes('300'))).toBe(false);
    expect(get(blocks, 'roas').some((l) => l.includes('access-group'))).toBe(false);
  });

  it('application vers une ACL supprimée ou une interface inconnue : rien', () => {
    const { project, r } = lab();
    r.aclBindings = [
      { aclId: 'disparue', iface: 'Gi0/1', direction: 'in' },
      { aclId: 'A', iface: 'Gi0/0.30', direction: 'in' },
      { aclId: 'A', iface: 'Gi0/0', direction: 'in' },
      { aclId: 'A', iface: 'Gi9/9', direction: 'out' },
    ];
    r.vtyAcl = 'disparue';
    const blocks = generateDevice(project, r);
    expect(blocks.flatMap((b) => b.lines).some((l) => l.includes('access-group') || l.includes('access-class'))).toBe(false);
  });

  it('VLAN retiré du ROAS : plus d\'application sur sa sous-interface', () => {
    const { project, r } = lab();
    r.roas!.vlanIds = [10];
    expect(get(generateDevice(project, r), 'roas').some((l) => l.includes('access-group'))).toBe(false);
  });

  it('conflit avec l\'ACL de NAT active : l\'ACL numéro 1 du lot 2 est omise', () => {
    const { project, r } = lab();
    r.interfaces[0].nat = 'outside';
    r.nat = { pat: true, aclNumber: 1, sources: ['192.168.10.0/24'], statics: [] };
    r.acls = [acl({ id: 'N', number: 1, rules: [rule({})] }), acl({ id: 'M', number: 2, rules: [rule({})] })];
    r.aclBindings = [{ aclId: 'N', iface: 'Gi0/1', direction: 'in' }];
    r.vtyAcl = 'N';
    const blocks = generateDevice(project, r);
    expect(get(blocks, 'acl')).toEqual(['no access-list 2', 'access-list 2 permit any']);
    const all = blocks.flatMap((b) => b.lines);
    expect(all.filter((l) => l === 'no access-list 1')).toHaveLength(1);
    expect(all.some((l) => l.includes('access-group') || l.includes('access-class'))).toBe(false);
    // NAT sans source lisible : son ACL n'est pas écrite, celle du lot 2 l'est.
    expect(natAclWritten(r)).toBe(1);
    r.nat.sources = ['abc'];
    expect(natAclWritten(r)).toBeNull();
    const noSrc = generateDevice(project, r);
    expect(get(noSrc, 'acl')).toEqual(['no access-list 1', 'access-list 1 permit any', 'no access-list 2', 'access-list 2 permit any']);
    expect(get(noSrc, 'nat')).toEqual([]);
    expect(get(noSrc, 'interfaces')).toContain(' ip access-group 1 in');
    r.nat.sources = ['192.168.10.0/24'];
    // NAT désactivé : plus de conflit.
    r.nat.pat = false;
    expect(get(generateDevice(project, r), 'acl')[0]).toBe('no access-list 1');
  });

  it('VTY sans mot de passe ni SSH : bloc généré pour l\'access-class seule', () => {
    const { project, r } = lab();
    r.security.vtyPassword = '';
    const vty = generateDevice(project, r).find((b) => b.id === 'vty')!;
    expect(vty.lines).toEqual(['line vty 0 4', ' access-class ADMIN_SSH in', ' exit']);
    expect(vty.explanation).toBe(vtyExplanation(false, true, false));
    expect(vty.explanation).toContain('Password required, but none set');
    expect(vty.explanation).toContain('une fois les mots de passe activés (avec un mot de passe VTY) ou SSH configuré');
    r.security.ssh = { enabled: true, domainName: 'lab.local', username: 'admin', userSecret: 's', modulus: 2048 };
    const ssh = generateDevice(project, r).find((b) => b.id === 'vty')!;
    expect(ssh.lines).toEqual(['line vty 0 4', ' login local', ' transport input ssh', ' access-class ADMIN_SSH in', ' exit']);
    expect(ssh.explanation).toBe(vtyExplanation(true, true));
    expect(ssh.explanation).not.toContain('Password required');
  });

  it('switch 2960 : ACL standard et access-class ; étendue non écrite', () => {
    const project = newProject('Lab', 'project');
    const sw = newSwitch();
    sw.mgmt = { vlanId: 1, ip: '192.168.1.2/24', defaultGateway: '' };
    sw.acls = [
      acl({ id: 'S', number: 10, rules: [rule({ src: { kind: 'net', cidr: '192.168.10.0/24' } })] }),
      acl({ id: 'E', type: 'extended', number: 110, rules: [rule({})] }),
    ];
    sw.vtyAcl = 'S';
    project.devices = [sw];
    const blocks = generateDevice(project, sw);
    expect(get(blocks, 'acl')).toEqual(['no access-list 10', 'access-list 10 permit 192.168.10.0 0.0.0.255']);
    expect(get(blocks, 'vty')).toEqual(['line vty 0 15', ' access-class 10 in', ' exit']);
    expect(blocks.find((b) => b.id === 'acl')!.explanation).toBe(SWITCH_ACL_TEXT);
    expect(SWITCH_ACL_TEXT).toContain('access-class');
    expect(SWITCH_ACL_TEXT).toContain('deny implicite');
    const ids = blocks.map((b) => b.id);
    expect(ids.indexOf('acl')).toBe(ids.indexOf('unused') + 1);
    expect(ids.indexOf('mgmt')).toBe(ids.indexOf('acl') + 1);
    sw.vtyAcl = 'E';
    expect(get(generateDevice(project, sw), 'vty')).toEqual([]);
  });

  it('aclTargets : interfaces physiques valides puis sous-interfaces générées, native comprise', () => {
    const { project, r } = lab();
    r.interfaces.push({ iface: 'Gi9/9', ip: '', description: '' });
    expect(aclTargets(project, r)).toEqual(['Gi0/1', 'Gi0/0.10', 'Gi0/0.20']);
    r.roas!.nativeVlan = 99;
    expect(aclTargets(project, r)).toEqual(['Gi0/1', 'Gi0/0.10', 'Gi0/0.20', 'Gi0/0.99']);
    r.aclBindings = [{ aclId: 'A', iface: 'Gi0/0.99', direction: 'in' }];
    const roas = get(generateDevice(project, r), 'roas');
    expect(roas.slice(roas.indexOf('interface GigabitEthernet0/0.99'))).toEqual([
      'interface GigabitEthernet0/0.99', ' description VLAN 99 natif', ' encapsulation dot1Q 99 native', ' ip access-group 110 in', ' exit',
    ]);
  });

  it('explication du bloc acl du routeur', () => {
    const text = EXPLANATIONS.acl.text;
    expect(text).toContain('« permit any » (standard) ou « permit ip any any » (étendue)');
    expect(text).toContain('Colle la configuration par la console');
  });

  it('aucune ACL : pas de bloc acl rendu', () => {
    const { project, r } = lab();
    r.acls = undefined; r.aclBindings = undefined; r.vtyAcl = undefined;
    const out = renderConfig(generateDevice(project, r), { comments: true });
    expect(out).not.toContain('access-');
    expect(out).not.toContain('ACL');
  });
});
