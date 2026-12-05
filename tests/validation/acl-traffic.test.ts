import { describe, expect, it } from 'vitest';
import { EXPLANATIONS, L3_SWITCH_ACL_TEXT } from '../../src/generators/cisco-ios/explanations';
import { newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { Acl, AclRule, Project, RouterDevice } from '../../src/model/types';
import { validateProject } from '../../src/validation';
import { codes, r1, withDefect } from './helpers';

const rule = (o: Partial<AclRule> = {}): AclRule => ({
  action: 'permit', protocol: 'ip', src: { kind: 'any' }, dst: { kind: 'any' }, port: null, remark: '', ...o,
});
const acl = (type: Acl['type'], rules: AclRule[], id = 'a', number = type === 'extended' ? 110 : 10): Acl =>
  ({ id, type, naming: 'numbered', number, name: '', rules });
const net = (cidr: string) => ({ kind: 'net' as const, cidr });

/** ACL en entrée sur Gi0/0.10, où R1 sert le DHCP du VLAN 10. */
const dhcp = (a: Acl, mutate: (r: RouterDevice, p: Project) => void = () => {}) => withDefect((p) => {
  r1(p).acls = [a];
  r1(p).aclBindings = [{ aclId: 'a', iface: 'Gi0/0.10', direction: 'in' }];
  mutate(r1(p), p);
});
const web = [rule({ protocol: 'tcp', src: net('192.168.10.0/24'), port: 80 })];

describe('acl-blocks-dhcp', () => {
  it('ACL étendue ou standard qui rejette la demande (0.0.0.0)', () => {
    const a = dhcp(acl('extended', web));
    expect(codes(a)).toEqual(['acl-blocks-dhcp']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'r1', field: 'aclBindings[0]' });
    expect(a[0].message).toBe("R1 : l'ACL 110, en entrée sur Gi0/0.10, rejette les demandes DHCP des postes (de 0.0.0.0 vers 255.255.255.255, port UDP 67) : ils ne recevront pas d'adresse. Ajoute en tête « permit udp any any eq 67 ».");
    const b = dhcp(acl('standard', [rule({ src: net('192.168.10.0/24') })]));
    expect(codes(b)).toEqual(['acl-blocks-dhcp']);
    expect(b[0].message).toContain('Ajoute en tête « permit host 0.0.0.0 ».');
    expect(codes(dhcp(acl('extended', [rule({ action: 'deny', protocol: 'udp', port: 67 }), rule()])))).toEqual(['acl-blocks-dhcp']);
  });

  it('demande autorisée : rien', () => {
    expect(dhcp(acl('extended', [rule({ protocol: 'udp', port: 67 }), ...web]))).toEqual([]);
    expect(dhcp(acl('extended', [rule({ action: 'deny', src: net('192.168.10.0/24'), dst: net('192.168.20.0/24') }), rule()]))).toEqual([]);
    expect(dhcp(acl('standard', [rule({ src: { kind: 'host', ip: '0.0.0.0' } })]))).toEqual([]);
  });

  it('en sortie, interface non servie, ACL sans permit (acl-no-permit) : rien de plus', () => {
    expect(dhcp(acl('extended', web), (r) => { r.aclBindings![0].direction = 'out'; })).toEqual([]);
    expect(dhcp(acl('extended', web), (r) => { r.aclBindings![0].iface = 'Gi0/0.20'; })).toEqual([]);
    expect(codes(dhcp(acl('extended', [rule({ action: 'deny' })])))).toEqual(['acl-no-permit']);
  });

  it('relais DHCP du ROAS, et d’une SVI de routage', () => {
    expect(codes(dhcp(acl('extended', web), (r) => {
      r.aclBindings![0].iface = 'Gi0/0.20';
      r.roas!.helperAddress = '10.0.0.2';
    }))).toEqual(['acl-blocks-dhcp']);
    const p = newProject('Lab', 'project');
    p.vlans = [{ id: 10, name: 'A', network: '192.168.10.0/24', gateway: '192.168.10.254' }];
    const sw = newSwitch('3560-24PS');
    Object.assign(sw.security, { enableSecret: 'a1', consolePassword: 'b1', vtyPassword: 'c1' });
    sw.vlanIds = [10];
    sw.l3 = { ...newSwitchL3(), svis: [{ vlanId: 10, helperAddress: '10.9.9.9' }] };
    sw.acls = [acl('extended', web)];
    sw.aclBindings = [{ aclId: 'a', iface: 'Vlan10', direction: 'in' }];
    p.devices = [sw];
    expect(codes(validateProject(p))).toContain('acl-blocks-dhcp');
    sw.l3.svis[0].helperAddress = '';
    expect(codes(validateProject(p))).not.toContain('acl-blocks-dhcp');
  });
});

describe('acl-blocks-rip', () => {
  function lab(mutate: (r: RouterDevice, r2: RouterDevice) => void) {
    const p = newProject('Lab', 'project');
    const [a, b] = ['r1', 'r2'].map((id, i) => {
      const r = newRouter('2911');
      Object.assign(r, { id, hostname: id.toUpperCase() });
      Object.assign(r.security, { enableSecret: 'a1', consolePassword: 'b1', vtyPassword: 'c1' });
      r.interfaces = [{ iface: 'Gi0/0', ip: `10.0.0.${i + 1}/29`, description: '', link: { deviceId: i ? 'r1' : 'r2', iface: 'Gi0/0' } }];
      r.rip = { excluded: [], passive: [], defaultOriginate: false };
      p.devices.push(r);
      return r;
    });
    a.aclBindings = [{ aclId: 'a', iface: 'Gi0/0', direction: 'in' }];
    mutate(a, b);
    return validateProject(p);
  }

  it('mises à jour du voisin rejetées', () => {
    const a = lab((r) => { r.acls = [acl('extended', [rule({ protocol: 'tcp' })])]; });
    expect(codes(a)).toEqual(['acl-blocks-rip']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'r1', field: 'aclBindings[0]' });
    expect(a[0].message).toBe("R1 : l'ACL 110, en entrée sur Gi0/0, rejette les mises à jour RIP reçues (vers 224.0.0.9, port UDP 520) : leurs routes ne seront pas apprises par cette interface. Ajoute en tête « permit udp any any eq 520 », ou rends l'interface passive s'il n'y a pas de routeur de ce côté.");
    expect(lab((r) => { r.acls = [acl('standard', [rule({ src: { kind: 'host', ip: '10.0.0.3' } })])]; })[0].message)
      .toContain("Ajoute en tête une règle « permit » pour l'adresse du voisin");
  });

  it('voisin autorisé, par son adresse ou par le port 520 : rien', () => {
    expect(lab((r) => { r.acls = [acl('standard', [rule({ src: { kind: 'host', ip: '10.0.0.2' } })])]; })).toEqual([]);
    expect(lab((r) => { r.acls = [acl('extended', [rule({ protocol: 'udp', dst: { kind: 'host', ip: '224.0.0.9' }, port: 520 })])]; })).toEqual([]);
  });

  it('interface passive ou sans RIP : rien', () => {
    const tcp = [acl('extended', [rule({ protocol: 'tcp' })])];
    expect(codes(lab((r) => { r.acls = tcp; r.rip!.passive = [{ iface: 'Gi0/0', passive: true }]; }))).not.toContain('acl-blocks-rip');
    expect(codes(lab((r) => { r.acls = tcp; delete r.rip; }))).not.toContain('acl-blocks-rip');
  });

  it('sans voisin connu : rien si une adresse du réseau peut passer', () => {
    const alone = (a: Acl) => codes(lab((r, r2) => { r.acls = [a]; r2.interfaces = []; delete r2.rip; delete r.interfaces[0].link; }));
    expect(alone(acl('standard', [rule({ src: { kind: 'host', ip: '10.0.0.3' } })]))).toEqual([]);
    expect(alone(acl('standard', [rule({ src: net('192.168.1.0/24') })]))).toContain('acl-blocks-rip');
  });

  it('un deny partiel n’alerte pas : le reste du réseau ou le voisin passe (R13)', () => {
    const partial = acl('standard', [rule({ action: 'deny', src: net('10.0.0.0/30') }), rule()]);
    const alone = (a: Acl) => codes(lab((r, r2) => { r.acls = [a]; r2.interfaces = []; delete r2.rip; delete r.interfaces[0].link; }));
    expect(alone(partial)).toEqual([]);
    const other = acl('standard', [rule({ action: 'deny', src: { kind: 'host', ip: '10.0.0.3' } }), rule()]);
    expect(lab((r) => { r.acls = [other]; })).toEqual([]);
    // Le même deny couvrant le voisin connu (10.0.0.2) alerte.
    expect(codes(lab((r) => { r.acls = [partial]; }))).toEqual(['acl-blocks-rip']);
  });
});

it('l’explication du bloc ACL cite DHCP et RIP', () => {
  for (const text of [EXPLANATIONS.acl.text, L3_SWITCH_ACL_TEXT]) {
    expect(text).toContain('les demandes DHCP des postes');
    expect(text).toContain('les mises à jour RIP');
  }
});
