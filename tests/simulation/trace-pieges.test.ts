import { describe, expect, it } from 'vitest';
import { newHost, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { Acl, AclRule, Host, NatConfig, Project, RouterDevice, SwitchDevice } from '../../src/model/types';
import { parseIp } from '../../src/addressing/ip';
import { trace } from '../../src/simulation/trace';
import type { Cable, End, Trace } from '../../src/simulation/types';

/* Ce qui trompe : chaque cas donnerait un faux « passe » ou un faux « bloqué » à un calcul trop simple. */

const vlans = [10, 20].map((id) => ({ id, name: `V${id}`, network: `10.0.${id}.0/24`, gateway: `10.0.${id}.1` }));
const sw = (d: Partial<SwitchDevice> = {}): SwitchDevice => ({
  ...newSwitch(), id: 'SW1', hostname: 'SW1', vlanIds: [10, 20],
  access: [{ ports: 'Fa0/1-5', vlanId: 10 }, { ports: 'Fa0/6-10', vlanId: 20 }],
  trunks: [{ iface: 'Gi0/1', allowedVlans: [10, 20], nativeVlan: 1 }], ...d,
});
const r1 = (d: Partial<RouterDevice> = {}): RouterDevice => ({
  ...newRouter(), id: 'R1', hostname: 'R1',
  roas: { iface: 'Gi0/0', vlanIds: [10, 20], helperAddress: '', natInside: true }, ...d,
});
const pc = (id: string, iface: string, ip: string, deviceId = 'SW1'): Host =>
  ({ ...newHost('pc'), id, name: id, link: { deviceId, iface }, dhcp: ip === '', ip });
const A = pc('A', 'Fa0/1', '10.0.10.5');
const B = pc('B', 'Fa0/6', '10.0.20.5');
const net = (devices: Project['devices'], hosts: Host[] = [A, B]): Project =>
  ({ app: 'koala', schemaVersion: 1, name: '', mode: 'project', vlans, devices, hosts });
const cable = (text: string): Cable => {
  const [a, b] = text.split(' = ').map((x) => { const [id, port] = x.split(' '); return { id, port }; });
  return { id: text, a, b };
};
const UP = 'SW1 Gi0/1 = R1 Gi0/0';
const at = (x: string): End => (x === 'Internet' ? { kind: 'internet' } : parseIp(x) !== null ? { kind: 'ip', ip: parseIp(x)! } : { kind: 'host', id: x });
const go = (p: Project, from: string, to: string, port: number | null = null, cables = [UP]): Trace =>
  trace(p, cables.map(cable), { from: at(from), to: at(to), protocol: port === null ? 'icmp' : 'tcp', port });
const short = (t: Trace) => (t.verdict === 'blocked' ? `${t.stop.kind} ${t.stop.way} ${t.stop.code}` : t.verdict === 'pass' && t.leaves ? 'sort' : t.verdict);

const any = { kind: 'any' } as const;
const rule = (r: Partial<AclRule>): AclRule => ({ action: 'permit', protocol: 'ip', src: any, dst: any, port: null, remark: '', ...r });
const acl = (id: string, rules: AclRule[], number = 110): Acl => ({ id, type: 'extended', naming: 'numbered', number, name: '', rules });
const pat: NatConfig = { pat: true, aclNumber: 1, sources: ['10.0.10.0/24'], statics: [] };
const outside = { iface: 'Gi0/1', ip: '203.0.113.2/30', description: '', nat: 'outside' as const };
const edge = (d: Partial<RouterDevice> = {}) => r1({ interfaces: [outside], defaultRoute: '203.0.113.1', nat: pat, ...d });

describe('sortie vers Internet : la réponse doit pouvoir revenir', () => {
  it('passe quand la source est traduite', () => expect(short(go(net([sw(), edge()]), 'A', 'Internet'))).toBe('sort'));
  it('source oubliée dans le NAT : bloqué au retour', () => expect(short(go(net([sw(), edge()]), 'B', 'Internet'))).toBe('nat back nat-missing'));
  it('une ACL en entrée côté Internet refuse les réponses', () => {
    const d = edge({ acls: [acl('x', [rule({ protocol: 'tcp', port: 443 })])], aclBindings: [{ aclId: 'x', iface: 'Gi0/1', direction: 'in' }] });
    expect(short(go(net([sw(), d]), 'A', 'Internet'))).toBe('rule back acl');
  });
  it('l\'ACL en sortie voit l\'adresse déjà traduite', () => {
    const d = (cidr: string) => edge({ acls: [acl('x', [rule({ src: { kind: 'net', cidr } })])], aclBindings: [{ aclId: 'x', iface: 'Gi0/1', direction: 'out' }] });
    expect(short(go(net([sw(), d('10.0.10.0/24')]), 'A', 'Internet'))).toBe('rule out acl');
    expect(short(go(net([sw(), d('203.0.113.2/32')]), 'A', 'Internet'))).toBe('sort');
  });
  it('sans interface NAT outside : impossible à dire', () => {
    const d = r1({ interfaces: [{ ...outside, nat: undefined }], defaultRoute: '203.0.113.1' });
    expect(short(go(net([sw(), d]), 'A', 'Internet'))).toBe('unknown');
  });
  it('sans route par défaut : bloqué', () => expect(short(go(net([sw(), edge({ defaultRoute: '' })]), 'A', 'Internet'))).toBe('fault out no-route'));
});

describe('depuis Internet', () => {
  const statics: NatConfig['statics'] = [{ protocol: 'tcp', localIp: '10.0.10.5', localPort: 80, publicIp: '203.0.113.6', publicPort: 8080 }];
  const p = net([sw(), edge({ nat: { ...pat, statics } })]);
  it('le NAT statique ouvre ce port, et lui seul', () => {
    expect(short(go(p, 'Internet', '203.0.113.6', 8080))).toBe('sort');
    expect(short(go(p, 'Internet', '203.0.113.6', 80))).toBe('nat out nat-port');
    expect(short(go(p, 'Internet', '203.0.113.6'))).toBe('unknown');
  });
  it('une adresse privée n\'est pas joignable', () => expect(short(go(p, 'Internet', 'A'))).toBe('nat out private'));
  it('l\'adresse publique ne marche pas depuis l\'intérieur', () => expect(short(go(p, 'B', '203.0.113.6', 8080))).toBe('nat out nat-hairpin'));
});

describe('adresse de la machine', () => {
  const D = pc('A', 'Fa0/1', '');
  const pool = { vlanId: 10, dns: '', domainName: '', excluded: [] };
  it('DHCP : passe avec un pool, bloqué sans', () => {
    expect(short(go(net([sw(), r1({ dhcp: [pool] })], [D, B]), 'A', 'B'))).toBe('pass');
    expect(short(go(net([sw(), r1()], [D, B]), 'A', 'B'))).toBe('fault out dhcp-none');
  });
  it('DHCP : une ACL qui refuse la demande prive la machine d\'adresse', () => {
    const d = r1({ dhcp: [pool], acls: [acl('x', [rule({ src: { kind: 'net', cidr: '10.0.10.0/24' } })])], aclBindings: [{ aclId: 'x', iface: 'Gi0/0.10', direction: 'in' }] });
    const t = go(net([sw(), d], [D, B]), 'A', 'B');
    expect(short(t)).toBe('rule out acl');
    expect(t.verdict === 'blocked' && t.stop.text).toContain('n\'obtient pas d\'adresse');
  });
  it('DHCP : pool sur un équipement que la demande n\'atteint pas', () => {
    const far: RouterDevice = { ...newRouter(), id: 'R2', hostname: 'R2', dhcp: [pool] };
    expect(short(go(net([sw(), r1(), far], [D, B]), 'A', 'B'))).toBe('fault out dhcp-none');
  });
  it('DHCP : le verdict change selon l\'adresse reçue', () => {
    const d = r1({ dhcp: [pool], acls: [acl('x', [rule({ action: 'deny', src: { kind: 'net', cidr: '10.0.10.128/25' } }), rule({})])], aclBindings: [{ aclId: 'x', iface: 'Gi0/0.10', direction: 'in' }] });
    expect(short(go(net([sw(), d], [D, B]), 'A', 'B'))).toBe('unknown');
  });
  it('adresse fixe hors du réseau, ou déjà prise', () => {
    expect(short(go(net([sw(), r1()], [pc('A', 'Fa0/1', '10.0.20.7'), B]), 'A', 'B'))).toBe('fault out host-ip-outside');
    expect(short(go(net([sw(), r1()], [pc('A', 'Fa0/1', '10.0.10.1'), B]), 'A', 'B'))).toBe('fault out host-ip-taken');
  });
});

describe('panne ou protection', () => {
  const l3 = (ipRouting: boolean): SwitchDevice => sw({
    model: '3560-24PS', trunks: [], l3: { ...newSwitchL3(), ipRouting, svis: [10, 20].map((vlanId) => ({ vlanId, helperAddress: '' })) },
  });
  it('« ip routing » oublié est une panne, pas une isolation', () => {
    expect(short(go(net([l3(true)]), 'A', 'B', null, []))).toBe('pass');
    expect(short(go(net([l3(false)]), 'A', 'B', null, []))).toMatch(/^fault out/);
  });
  it('aucun équipement qui route : isolation', () => expect(short(go(net([sw()]), 'A', 'B', null, []))).toBe('isolation out no-router'));
  it('trunk sans le VLAN : panne, à l\'endroit qui manque', () => {
    const t = go(net([sw({ trunks: [{ iface: 'Gi0/1', allowedVlans: [20], nativeVlan: 1 }] }), r1()]), 'A', 'B');
    expect(short(t)).toBe('fault out trunk-vlan');
    expect(t.verdict === 'blocked' && t.stop.at).toBe('SW1');
  });
  it('câble coupé : la passerelle n\'est plus joignable', () => expect(short(go(net([sw(), r1()]), 'A', 'B', null, []))).toMatch(/^fault out/));
  it('VLAN natif différent : impossible à dire', () => {
    const p = net([sw({ trunks: [{ iface: 'Gi0/1', allowedVlans: [10, 20], nativeVlan: 10 }] }), r1()]);
    expect(short(go(p, 'A', 'B'))).toBe('unknown');
  });
  it('deux ACL de même numéro : la dernière écrite remplace l\'autre', () => {
    const d = r1({ acls: [acl('large', [rule({})]), acl('stricte', [rule({ protocol: 'tcp', port: 80 })])], aclBindings: [{ aclId: 'large', iface: 'Gi0/0.10', direction: 'in' }] });
    expect(short(go(net([sw(), d]), 'A', 'B'))).toBe('rule out acl');
  });
});

describe('réponse', () => {
  it('« eq 80 » en entrée du serveur ne laisse pas repartir ses réponses', () => {
    const d = r1({ acls: [acl('x', [rule({ protocol: 'tcp', port: 80 })])], aclBindings: [{ aclId: 'x', iface: 'Gi0/0.20', direction: 'in' }] });
    expect(short(go(net([sw(), d]), 'A', 'B', 80))).toBe('rule back acl');
  });
  it('un équipement ne filtre pas en sortie sa propre réponse', () => {
    const d = r1({ acls: [acl('x', [rule({ action: 'deny' })])], aclBindings: [{ aclId: 'x', iface: 'Gi0/0.10', direction: 'out' }] });
    expect(short(go(net([sw(), d]), 'A', '10.0.10.1'))).toBe('pass');
    expect(short(go(net([sw(), d]), 'A', 'B'))).toBe('rule back acl');
  });
  it('SSH vers un équipement : Koala ne se prononce pas', () => expect(short(go(net([sw(), r1()]), 'A', '10.0.10.1', 22))).toBe('unknown'));
});

describe('plusieurs routeurs', () => {
  const lan = (id: string, vlan: number, port: string): SwitchDevice => sw({ id, hostname: id, access: [{ ports: 'Fa0/1-10', vlanId: vlan }], trunks: [], vlanIds: [vlan], ...(port && {}) });
  const site = (id: string, gw: string, wan: string, route: string): RouterDevice => ({
    ...newRouter(), id, hostname: id, staticRoutes: route ? [{ network: route.split(' ')[0], nextHop: route.split(' ')[1] }] : [],
    interfaces: [{ iface: 'Gi0/0', ip: gw, description: '' }, { iface: 'Gi0/1', ip: wan, description: '' }],
  });
  const both = (route: string) => net([lan('S1', 10, ''), lan('S2', 20, ''), site('R1', '10.0.10.1/24', '10.9.0.1/30', '10.0.20.0/24 10.9.0.2'), site('R2', '10.0.20.1/24', '10.9.0.2/30', route)],
    [pc('A', 'Fa0/1', '10.0.10.5', 'S1'), pc('B', 'Fa0/1', '10.0.20.5', 'S2')]);
  const cables = ['S1 Fa0/2 = R1 Gi0/0', 'S2 Fa0/2 = R2 Gi0/0', 'R1 Gi0/1 = R2 Gi0/1'];
  it('route de retour oubliée : la demande arrive, pas la réponse', () => {
    expect(short(go(both('10.0.10.0/24 10.9.0.1'), 'A', 'B', null, cables))).toBe('pass');
    const t = go(both(''), 'A', 'B', null, cables);
    expect(short(t)).toBe('fault back no-route');
    expect(t.verdict === 'blocked' && t.stop.at).toBe('R2');
  });
  it('routes qui se renvoient le paquet : boucle, sans tourner sans fin', () => {
    const p = both('0.0.0.0/0 10.9.0.1');
    (p.devices[2] as RouterDevice).staticRoutes = [{ network: '10.5.0.0/16', nextHop: '10.9.0.2' }];
    expect(short(go(p, 'A', '10.5.0.1', null, cables))).toBe('fault out loop');
  });
  it('prochain saut égal à sa propre adresse : la route n\'est pas écrite', () => {
    const p = both('10.0.10.0/24 10.9.0.2');
    expect(short(go(p, 'A', 'B', null, cables))).toBe('fault back no-route');
  });
});

describe('constats de la relecture', () => {
  const wan = (id: string, ip: string, d: Partial<RouterDevice> = {}): RouterDevice =>
    ({ ...newRouter(), id, hostname: id, interfaces: [{ iface: 'Gi0/0', ip, description: '' }], ...d });
  const hub = sw({ id: 'WAN', hostname: 'WAN', access: [{ ports: 'Fa0/1-10', vlanId: 10 }], trunks: [], vlanIds: [10] });

  it('chemins à égalité qui se renvoient le paquet : une réponse, sans figer l\'application', () => {
    const routes = (...hops: string[]) => hops.map((nextHop) => ({ network: '10.77.0.0/16', nextHop }));
    const p = net([hub, wan('X', '10.0.10.1/24', { staticRoutes: routes('10.0.10.2', '10.0.10.3') }), wan('Y', '10.0.10.2/24', { staticRoutes: routes('10.0.10.1', '10.0.10.3') }),
      wan('Z', '10.0.10.3/24', { staticRoutes: routes('10.0.10.1', '10.0.10.2') })], [pc('A', 'Fa0/9', '10.0.10.5', 'WAN')]);
    expect(short(go(p, 'A', '10.77.0.1', null, ['WAN Fa0/1 = X Gi0/0', 'WAN Fa0/2 = Y Gi0/0', 'WAN Fa0/3 = Z Gi0/0']))).toMatch(/^unknown$|loop$/);
  }, 5000);

  const isp = wan('FAI', '203.0.113.1/29');
  const drawn = [UP, 'R1 Gi0/1 = FAI Gi0/0'];
  const wide = (d: Partial<RouterDevice>) => edge({ interfaces: [{ ...outside, ip: '203.0.113.2/29' }], ...d });
  it('route par défaut vers une adresse que personne ne porte, FAI dessiné : bloqué', () => {
    expect(short(go(net([sw(), wide({ defaultRoute: '203.0.113.6' }), isp]), 'A', 'Internet', null, drawn))).toBe('fault out nobody');
    expect(short(go(net([sw(), wide({}), isp]), 'A', '203.0.113.5', null, drawn))).toBe('fault out nobody');
  });

  it('serveur publié par un port, visé par son adresse privée depuis l\'extérieur : jamais « passe »', () => {
    const statics: NatConfig['statics'] = [{ protocol: 'tcp', localIp: '10.0.10.5', localPort: 80, publicIp: '203.0.113.5', publicPort: 80 }];
    const far = wan('FAI', '203.0.113.1/29', { interfaces: [{ iface: 'Gi0/0', ip: '203.0.113.1/29', description: '' }, { iface: 'Gi0/1', ip: '198.18.0.1/24', description: '' }],
      staticRoutes: [{ network: '10.0.10.0/24', nextHop: '203.0.113.2' }] });
    const p = net([sw(), wide({ nat: { ...pat, pat: false, statics } }), far], [A, pc('C', 'Gi0/1', '198.18.0.5', 'FAI')]);
    expect(short(go(p, 'C', 'A', 80, drawn))).toBe('unknown');
  });

  it('DHCP relayé par un trunk au natif différent : impossible à dire', () => {
    const pool = { vlanId: 10, dns: '', domainName: '', excluded: [] };
    const relay = r1({ roas: { iface: 'Gi0/0', vlanIds: [10, 20], helperAddress: '10.9.0.2' }, interfaces: [{ iface: 'Gi0/1', ip: '10.9.0.1/30', description: '' }] });
    const server = wan('R2', '10.9.0.2/30', { dhcp: [pool], staticRoutes: [{ network: '10.0.10.0/24', nextHop: '10.9.0.1' }] });
    const p = (nativeVlan: number) => net([sw({ trunks: [{ iface: 'Gi0/1', allowedVlans: [10, 20], nativeVlan }] }), relay, server], [pc('A', 'Fa0/1', ''), B]);
    const cables = [UP, 'R1 Gi0/1 = R2 Gi0/0'];
    expect(short(go(p(1), 'A', 'B', null, cables))).toBe('pass');
    expect(short(go(p(10), 'A', 'B', null, cables))).toBe('unknown');
  });

  it('réponse à Internet partie par le mauvais côté : une panne, pas une protection', () => {
    const statics: NatConfig['statics'] = [{ protocol: 'tcp', localIp: '10.0.10.5', localPort: 80, publicIp: '203.0.113.6', publicPort: 80 }];
    const d = edge({ interfaces: [outside, { iface: 'Gi0/2', ip: '10.8.0.1/30', description: '' }], defaultRoute: '10.8.0.2', nat: { ...pat, statics } });
    expect(short(go(net([sw(), d]), 'Internet', '203.0.113.6', 80))).toMatch(/^fault back/);
  });

  it('« Internet » est nommé, jamais son adresse d\'essai', () => {
    expect(JSON.stringify(go(net([sw(), edge({ defaultRoute: '' })]), 'A', 'Internet'))).not.toContain('198.51.100');
    expect(JSON.stringify(go(net([sw(), edge()]), 'A', 'Internet'))).not.toContain('198.51.100');
  });

  it('adresses très découpées et chemins qui bouclent : moins de deux secondes', () => {
    const pool = (vlanId: number) => ({ vlanId, dns: '', domainName: '', excluded: [] });
    const cuts = [10, 20].flatMap((v) => Array.from({ length: 9 }, (_, i) => rule({ src: { kind: 'host', ip: `10.0.${v}.${20 + i * 2}` } })));
    const back = (...hops: string[]) => hops.map((nextHop) => ({ network: '10.0.20.0/24', nextHop }));
    const lab = sw({ access: [{ ports: 'Fa0/1-5', vlanId: 10 }, { ports: 'Fa0/6-10', vlanId: 20 }], trunks: [] });
    const p = net([lab, wan('X', '10.0.10.1/24', { dhcp: [pool(10)], staticRoutes: back('10.0.10.2', '10.0.10.3') }), wan('Y', '10.0.10.2/24', { staticRoutes: back('10.0.10.1', '10.0.10.3') }),
      wan('Z', '10.0.10.3/24', { staticRoutes: back('10.0.10.1', '10.0.10.2') }), wan('S', '10.0.20.1/24', { dhcp: [pool(20)], acls: [acl('x', [...cuts, rule({})])] })],
      [pc('A', 'Fa0/1', ''), pc('B', 'Fa0/6', '')]);
    const start = performance.now();
    expect(short(go(p, 'A', 'B', 80, ['SW1 Fa0/2 = X Gi0/0', 'SW1 Fa0/3 = Y Gi0/0', 'SW1 Fa0/4 = Z Gi0/0', 'SW1 Fa0/7 = S Gi0/0']))).toMatch(/^unknown$|loop$/);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('seconde relecture', () => {
  const wan = { iface: 'Gi0/2', ip: '198.18.0.2/30', description: '' };
  const route = (nextHop: string) => ({ network: '0.0.0.0/0', nextHop });

  it('deux routes par défaut, une seule côté Internet : impossible à dire, quel que soit leur ordre', () => {
    for (const hops of [['203.0.113.1', '198.18.0.1'], ['198.18.0.1', '203.0.113.1']]) {
      const d = edge({ interfaces: [outside, wan], defaultRoute: '', staticRoutes: hops.map(route) });
      expect(short(go(net([sw(), d]), 'A', 'Internet'))).toBe('unknown');
    }
  });

  it('deux interfaces outside : le PAT n\'en sert qu\'une, jamais « passe » par l\'autre', () => {
    const d = edge({ interfaces: [outside, { ...wan, nat: 'outside' as const }], defaultRoute: '198.18.0.1' });
    expect(short(go(net([sw(), d]), 'A', 'Internet'))).toBe('unknown');
  });

  it('switch non configuré face à un trunk : sa SVI de gestion n\'est pas donnée éteinte', () => {
    const b = sw({ id: 'SW2', hostname: 'SW2', access: [], trunks: [], mgmt: { vlanId: 10, ip: '10.0.10.3/24', defaultGateway: '10.0.10.1' } });
    expect(short(go(net([sw(), b]), 'A', '10.0.10.3', null, ['SW1 Gi0/1 = SW2 Gi0/1']))).not.toMatch(/^fault/);
  });
});

describe('trois revues : machine trouvée sur le chemin, plage DHCP et routes', () => {
  const C = (ip: string) => pc('C', 'Fa0/2', ip);
  const published = edge({ interfaces: [{ ...outside, ip: '203.0.113.2/29' }],
    nat: { ...pat, statics: [{ protocol: 'ip', localIp: '10.0.10.5', publicIp: '203.0.113.3', localPort: null, publicPort: null }] } });

  it('une machine porte l\'adresse de la passerelle ou du prochain saut : elle ne répond pas pour la destination', () => {
    expect(short(go(net([sw(), edge()], [A, C('10.0.10.1')]), 'A', 'Internet'))).toBe('unknown');
    const d = r1({ staticRoutes: [{ network: '172.16.0.0/16', nextHop: '10.0.20.5' }] });
    expect(short(go(net([sw(), d]), 'A', '172.16.0.9'))).toBe('unknown');
    expect(short(go(net([sw(), edge()], [A, C('10.0.10.1')]), 'A', '10.0.10.1'))).toBe('fault out host-ip-taken');
  });

  it('passerelle prise par deux machines, dont une ailleurs : celle du réseau local compte', () => {
    const X = C('10.0.10.1');
    const Y = pc('Y', 'Fa0/7', '10.0.10.1');
    for (const hosts of [[A, B, X, Y], [A, B, Y, X]]) expect(short(go(net([sw(), edge()], hosts), 'A', 'B'))).toBe('unknown');
  });

  it('adresse en double derrière un NAT statique : même réponse qu\'en direct', () => {
    expect(short(go(net([sw(), published], [A]), 'Internet', '203.0.113.3'))).toBe('sort');
    expect(short(go(net([sw(), published], [A, C('10.0.10.5')]), 'Internet', '203.0.113.3'))).toBe('fault out host-ip-taken');
  });

  it('machine sans réseau visée par son adresse : une raison, pas une erreur', () => {
    const s1 = sw({ access: [{ ports: 'Fa0/1-5', vlanId: 10 }, { ports: 'Fa0/6-10', vlanId: 30 }] });
    const d = r1({ interfaces: [{ iface: 'Gi0/1', ip: '192.168.5.1/24', description: '' }] });
    const p = net([s1, d], [A, pc('X', 'Fa0/7', '192.168.5.7')]);
    expect(short(go(p, 'A', '192.168.5.7', null, [UP, 'SW1 Fa0/6 = R1 Gi0/1']))).toBe('fault out host-no-network');
  });

  // Packet Tracer n'installe pas cette route (essai du 26/12/2026) ; l'explication ne doit pas accuser la route par défaut, qui est sûre.
  it('prochain saut joint seulement par la route par défaut : impossible à dire, avec la vraie raison', () => {
    const d = r1({ interfaces: [outside], defaultRoute: '203.0.113.1', staticRoutes: [{ network: '192.0.2.0/24', nextHop: '198.51.100.1' }] });
    const t = go(net([sw(), d]), 'A', '192.0.2.1');
    expect(t.verdict === 'unknown' && t.why).toContain('un prochain saut joint seulement par la route par défaut');
  });

  it('route de retour trop étroite pour la plage DHCP : impossible à dire', () => {
    const link = (ip: string) => ({ iface: 'Gi0/1', ip, description: '' });
    const near = r1({ interfaces: [link('10.9.0.1/30')], staticRoutes: [{ network: '10.8.0.0/24', nextHop: '10.9.0.2' }], dhcp: [{ vlanId: 10, dns: '', domainName: '', excluded: [] }] });
    const far = (network: string): RouterDevice => ({ ...newRouter(), id: 'R2', hostname: 'R2',
      interfaces: [link('10.9.0.2/30'), { iface: 'Gi0/0', ip: '10.8.0.1/24', description: '' }], staticRoutes: [{ network, nextHop: '10.9.0.1' }] });
    const ask = (network: string) => short(go(net([sw(), near, far(network)], [pc('A', 'Fa0/1', ''), pc('S', 'Gi0/0', '10.8.0.5', 'R2')]), 'A', 'S', null, [UP, 'R1 Gi0/1 = R2 Gi0/1']));
    expect(ask('10.0.10.0/24')).toBe('pass');
    expect(ask('10.0.10.0/25')).toBe('unknown');
  });
});
