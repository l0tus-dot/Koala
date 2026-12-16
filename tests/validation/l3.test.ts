import { describe, expect, it } from 'vitest';
import { newAcl, newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { Project, RouterDevice, SwitchDevice } from '../../src/model/types';
import { validateProject } from '../../src/validation';
import { codes, sw1, validProject } from './helpers';

/** Projet valide : 3560 « DSW1 » (SVI 10 et 20, port routé vers R1, pool DHCP, ACL étendue sur Vlan20) et routeur R1. */
function l3Project(): Project {
  const p = newProject('Lab', 'project');
  p.vlans = [
    { id: 10, name: 'Eleves', network: '192.168.10.0/24', gateway: '192.168.10.254' },
    { id: 20, name: 'Profs', network: '192.168.20.0/24', gateway: '192.168.20.254' },
    { id: 99, name: 'Admin', network: '192.168.99.0/24' },
  ];
  const sw = newSwitch('3560-24PS');
  sw.id = 'dsw1';
  sw.hostname = 'DSW1';
  sw.vlanIds = [10, 20, 99];
  sw.access = [{ ports: 'Fa0/1-10', vlanId: 10 }, { ports: 'Fa0/11-20', vlanId: 20 }, { ports: 'Fa0/24', vlanId: 99 }];
  sw.mgmt = { vlanId: 99, ip: '192.168.99.2/24', defaultGateway: '' };
  const acl = newAcl('extended', []);
  acl.id = 'acl1';
  sw.acls = [acl];
  sw.aclBindings = [{ aclId: 'acl1', iface: 'Vlan20', direction: 'in' }];
  sw.l3 = {
    ...newSwitchL3(),
    svis: [{ vlanId: 10, helperAddress: '' }, { vlanId: 20, helperAddress: '' }],
    routedPorts: [{ iface: 'Gi0/1', ip: '10.0.0.2/30', description: 'Vers R1', link: { deviceId: 'r1', iface: 'Gi0/0' } }],
    defaultRoute: '10.0.0.1',
    dhcp: [{
      vlanId: 10, dns: '8.8.8.8', domainName: 'lab.local',
      excluded: [{ from: '192.168.10.1', to: '192.168.10.10' }, { from: '192.168.10.254', to: '192.168.10.254' }],
    }],
  };
  const r = newRouter();
  r.id = 'r1';
  r.hostname = 'R1';
  r.interfaces = [{ iface: 'Gi0/0', ip: '10.0.0.1/30', description: 'Vers DSW1', link: { deviceId: 'dsw1', iface: 'Gi0/1' } }];
  r.staticRoutes = [{ network: '192.168.10.0/24', nextHop: '10.0.0.2' }, { network: '192.168.20.0/24', nextHop: '10.0.0.2' }];
  for (const d of [sw, r]) {
    d.security.enableSecret = 'enable1';
    d.security.consolePassword = 'console1';
    d.security.vtyPassword = 'vty1';
  }
  p.devices = [sw, r];
  return p;
}

const dsw = (p: Project): SwitchDevice => p.devices[0] as SwitchDevice;
const l3 = (p: Project) => dsw(p).l3!;
function check(mutate: (p: Project) => void) {
  const p = l3Project();
  mutate(p);
  return validateProject(p);
}
function router2(p: Project, vlanIds: number[]): RouterDevice {
  const r2 = newRouter();
  r2.id = 'r2';
  r2.hostname = 'R2';
  r2.security.enableSecret = 'a';
  r2.security.consolePassword = 'b';
  r2.security.vtyPassword = 'c';
  r2.roas = { iface: 'Gi0/0', vlanIds, helperAddress: '' };
  p.devices.push(r2);
  return r2;
}

describe('contrôles du 3560', () => {
  it('le projet de niveau 3 complet est valide (ACL étendue appliquée : pas d\'acl-switch-extended)', () => {
    expect(validateProject(l3Project())).toEqual([]);
  });

  it('l3-ignored : modèle changé en 2960 avec des SVI de routage (focus 1)', () => {
    const p = l3Project();
    p.devices = [dsw(p)];
    p.vlans = p.vlans.map((v) => ({ id: v.id, name: v.name, network: v.network }));
    dsw(p).model = '2960-24TT';
    dsw(p).acls = [];
    dsw(p).aclBindings = [];
    const a = validateProject(p);
    expect(a).toMatchObject([{ level: 'warning', code: 'l3-ignored', deviceId: 'dsw1', field: 'l3' }]);
    expect(a).toHaveLength(1);
    expect(a[0].message).toContain('routes, RIP, DHCP');
  });

  it('l3-ignored : l\'ACL étendue et ses applications sont aussi signalées sur un 2960', () => {
    const a = check((p) => { dsw(p).model = '2960-24TT'; });
    expect(codes(a)).toEqual(['l3-ignored', 'gateway-unserved', 'gateway-unserved', 'link-not-reciprocal',
      'acl-switch-extended', 'acl-bindings-ignored']);
  });

  it('l3-svi-not-created : SVI sur un VLAN absent du switch', () => {
    const a = check((p) => { l3(p).svis.push({ vlanId: 40, helperAddress: '' }); });
    expect(a).toMatchObject([{ level: 'error', code: 'l3-svi-not-created', deviceId: 'dsw1', field: 'l3.svis[2].vlanId' }]);
    expect(a).toHaveLength(1);
  });

  it('l3-svi-no-gateway : SVI sur un VLAN sans passerelle au plan (focus 5)', () => {
    const a = check((p) => {
      p.vlans.push({ id: 30, name: 'Invites', network: '192.168.30.0/24' });
      dsw(p).vlanIds.push(30);
      l3(p).svis.push({ vlanId: 30, helperAddress: '' });
    });
    expect(a).toMatchObject([{ level: 'error', code: 'l3-svi-no-gateway', deviceId: 'dsw1', field: 'l3.svis[2].vlanId' }]);
    expect(a).toHaveLength(1);
  });

  it('l3-svi-no-gateway : VLAN créé sur le switch mais absent du plan', () => {
    const a = check((p) => { dsw(p).vlanIds.push(40); l3(p).svis.push({ vlanId: 40, helperAddress: '' }); });
    expect(a).toMatchObject([{ level: 'error', code: 'l3-svi-no-gateway', field: 'l3.svis[2].vlanId' }]);
    expect(a).toHaveLength(1);
    expect(a[0].message).toContain("absent du plan d'adressage");
  });

  it('l3-svi-mgmt : l\'adresse d\'administration non écrite n\'a pas à être exclue du pool', () => {
    const a = check((p) => { dsw(p).mgmt = { vlanId: 10, ip: '192.168.10.20/24', defaultGateway: '' }; });
    expect(codes(a)).toEqual(['l3-svi-mgmt']);
  });

  it('l3-svi-mgmt : l\'adresse d\'administration non écrite n\'est ni un doublon, ni refusée, ni comparée à sa passerelle', () => {
    for (const ip of ['192.168.10.254/24', '192.168.10.0/24', '10.0.0.1/30']) {
      const a = check((p) => { dsw(p).mgmt = { vlanId: 10, ip, defaultGateway: '' }; });
      expect(codes(a)).not.toContain('ip-duplicate');
      expect(codes(a)).not.toContain('ip-not-host');
      expect(codes(a)).toContain('l3-svi-mgmt');
    }
    const gw = check((p) => {
      l3(p).ipRouting = false;
      l3(p).defaultRoute = '';
      dsw(p).mgmt = { vlanId: 10, ip: '192.168.10.2/24', defaultGateway: '10.9.9.9' };
    });
    expect(codes(gw)).toEqual(['l3-svi-mgmt', 'l3-routing-off-svis']);
    // Une SVI d\'administration écrite reste contrôlée.
    const written = check((p) => { dsw(p).mgmt = { vlanId: 99, ip: '192.168.99.0/24', defaultGateway: '' }; });
    expect(codes(written)).toContain('ip-not-host');
  });

  it('liens : un trunk écarté au profit d\'un port routé n\'est pas une extrémité trunk', () => {
    const build = (routed: boolean) => check((p) => {
      p.devices.pop();
      const sw2 = structuredClone(dsw(p));
      Object.assign(sw2, { id: 'sw2', hostname: 'SW2', model: '2960-24TT', acls: [], aclBindings: [], mgmt: undefined, l3: undefined });
      // VLAN 30 en plus : les natifs différents seuls ne font plus signaler link-allowed-mismatch (link-native-mismatch suffit).
      sw2.trunks = [{ iface: 'Gi0/1', allowedVlans: [20, 30], nativeVlan: 20, link: { deviceId: 'dsw1', iface: 'Gi0/2' } }];
      dsw(p).trunks = [{ iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 10, link: { deviceId: 'sw2', iface: 'Gi0/1' } }];
      l3(p).routedPorts = routed ? [{ iface: 'Gi0/2', ip: '10.0.0.2/30', description: '' }] : [];
      p.devices.push(sw2);
    });
    expect(codes(build(false))).toEqual(expect.arrayContaining(['link-native-mismatch', 'link-allowed-mismatch']));
    const a = codes(build(true));
    expect(a).toContain('l3-port-conflict');
    expect(a).not.toContain('link-native-mismatch');
    expect(a).not.toContain('link-allowed-mismatch');
  });

  it('l3-svi-mgmt : VLAN d\'administration aussi SVI de routage', () => {
    const a = check((p) => { dsw(p).mgmt = { vlanId: 10, ip: '192.168.10.2/24', defaultGateway: '' }; });
    expect(a).toMatchObject([{ level: 'error', code: 'l3-svi-mgmt', deviceId: 'dsw1', field: 'mgmt.vlanId' }]);
    expect(a).toHaveLength(1);
    expect(a[0].message).toContain("192.168.10.2 n'est pas écrite");
    expect(a[0].message).toContain('192.168.10.254');
  });

  it('VLAN d\'administration = SVI de routage elle-même non écrite (chevauchement) : les deux absences sont signalées', () => {
    const a = check((p) => {
      p.vlans[1].network = '192.168.10.0/23';
      p.vlans[1].gateway = '192.168.11.254';
      dsw(p).mgmt = { vlanId: 20, ip: '192.168.11.2/23', defaultGateway: '' };
      p.devices[1] = { ...(p.devices[1] as RouterDevice), staticRoutes: [] };
    });
    expect(codes(a)).toEqual(['network-overlap', 'l3-svi-mgmt', 'iface-overlap', 'acl-iface-unknown']);
    expect(a[1].message).toContain("n'est pas écrite non plus");
    expect(a[2].field).toBe('l3.svis[1].vlanId');
    expect(a[2].message).toContain('la SVI de routage ne sera pas écrite');
  });

  it('l3-svi-duplicate : deux SVI sur le même VLAN', () => {
    const a = check((p) => { l3(p).svis.push({ vlanId: 10, helperAddress: '' }); });
    expect(a).toMatchObject([{ level: 'error', code: 'l3-svi-duplicate', deviceId: 'dsw1', field: 'l3.svis[2].vlanId' }]);
    expect(a).toHaveLength(1);
  });

  it('l3-port-conflict : port routé aussi en access ou en trunk (focus 3)', () => {
    const a = check((p) => { l3(p).routedPorts.push({ iface: 'Fa0/5', ip: '10.0.1.1/30', description: '' }); });
    expect(a).toMatchObject([{ level: 'error', code: 'l3-port-conflict', deviceId: 'dsw1', field: 'l3.routedPorts[1].iface' }]);
    expect(a).toHaveLength(1);
    const t = check((p) => { dsw(p).trunks = [{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1 }]; });
    expect(t).toMatchObject([{ code: 'l3-port-conflict', field: 'l3.routedPorts[0].iface' }]);
    expect(t).toHaveLength(1);
  });

  it('l3-port-unknown : port routé inexistant sur le modèle', () => {
    const a = check((p) => { l3(p).routedPorts.push({ iface: 'Gi0/9', ip: '10.0.1.1/30', description: '' }); });
    expect(a).toMatchObject([{ level: 'error', code: 'l3-port-unknown', deviceId: 'dsw1', field: 'l3.routedPorts[1].iface' }]);
    expect(a).toHaveLength(1);
  });

  it('iface-used-twice : deux ports routés sur la même interface', () => {
    const a = check((p) => { l3(p).routedPorts.push({ iface: 'Gi0/1', ip: '10.0.1.1/30', description: '' }); });
    expect(a).toMatchObject([{ level: 'error', code: 'iface-used-twice', deviceId: 'dsw1', field: 'l3.routedPorts[1].iface' }]);
    expect(a).toHaveLength(1);
  });

  it('l3-routing-off : ip routing décoché avec une route par défaut (focus 4)', () => {
    const a = check((p) => { l3(p).ipRouting = false; l3(p).svis = []; dsw(p).aclBindings = []; dsw(p).acls = []; });
    expect(codes(a)).toEqual(['l3-routing-off', 'l3-routing-off-svis', 'gateway-unserved', 'gateway-unserved']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'l3.ipRouting' });
    expect(a[0].message).toContain("sans routage IP ces routes n'auraient aucun effet ; Koala ne les écrit pas");
  });

  it('l3-routing-off-svis : ip routing décoché avec des SVI de routage', () => {
    const a = check((p) => { l3(p).ipRouting = false; l3(p).defaultRoute = ''; });
    expect(a).toMatchObject([{ level: 'warning', code: 'l3-routing-off-svis', deviceId: 'dsw1', field: 'l3.ipRouting' }]);
    expect(a).toHaveLength(1);
    expect(a[0].message).toContain('les SVI de routage écrites et les ports routés écrits ont une adresse');
    expect(a[0].message).toContain('ne seront pas routés entre eux');
  });

  it('ip routing décoché : la passerelle d\'administration redevient utile (pas de l3-mgmt-gateway-ignored)', () => {
    const a = check((p) => {
      l3(p).ipRouting = false;
      l3(p).defaultRoute = '';
      dsw(p).mgmt!.defaultGateway = '192.168.99.1';
    });
    expect(codes(a)).toEqual(['l3-routing-off-svis']);
  });

  it('l3-mgmt-gateway-ignored : passerelle d\'administration avec le routage actif', () => {
    const a = check((p) => { dsw(p).mgmt!.defaultGateway = '192.168.99.1'; });
    expect(a).toMatchObject([{ level: 'warning', code: 'l3-mgmt-gateway-ignored', deviceId: 'dsw1', field: 'mgmt.defaultGateway' }]);
    expect(a).toHaveLength(1);
    expect(a[0].message).toContain("ignorée : le routage IP est actif, c'est la route par défaut qui compte");
    expect(a[0].message).not.toContain('aucune route par défaut');
    const none = check((p) => { dsw(p).mgmt!.defaultGateway = '10.9.9.9'; l3(p).defaultRoute = ''; });
    expect(codes(none)).toEqual(['l3-mgmt-gateway-ignored']);
    expect(none[0].message).toContain('aucune route par défaut valide');
    const bad = check((p) => { dsw(p).mgmt!.defaultGateway = '192.168.99.1'; l3(p).defaultRoute = 'zz'; });
    expect(codes(bad)).toEqual(['ip-invalid', 'l3-mgmt-gateway-ignored']);
    expect(bad[1].message).toContain('aucune route par défaut valide');
    const written = check((p) => {
      dsw(p).mgmt!.defaultGateway = '192.168.99.1';
      l3(p).defaultRoute = '';
      l3(p).staticRoutes = [{ network: '0.0.0.0/0', nextHop: '10.0.0.1' }];
    });
    expect(codes(written)).toEqual(['l3-mgmt-gateway-ignored']);
    expect(written[0].message).not.toContain('aucune route par défaut');
    // RIP actif : la route par défaut peut venir d'un voisin.
    const rip = check((p) => {
      dsw(p).mgmt!.defaultGateway = '192.168.99.1';
      l3(p).defaultRoute = '';
      l3(p).rip = { excluded: [], passive: [], defaultOriginate: false };
    }).filter((a) => a.code === 'l3-mgmt-gateway-ignored');
    expect(rip).toHaveLength(1);
    expect(rip[0].message).not.toContain('aucune route par défaut');
  });

  it('gateway-served-twice : VLAN desservi par une SVI du 3560 et par un ROAS (focus 2)', () => {
    const a = check((p) => { router2(p, [20]); });
    expect(a).toMatchObject([{ level: 'error', code: 'gateway-served-twice', field: 'vlans[1].gateway' }]);
    expect(a).toHaveLength(1);
    expect(a[0].message).toContain('R2, DSW1');
  });

  it('gateway-served-twice : une SVI compte même sans routage IP', () => {
    const a = check((p) => { router2(p, [20]); l3(p).ipRouting = false; l3(p).defaultRoute = ''; });
    expect(codes(a)).toEqual(['l3-routing-off-svis', 'gateway-served-twice']);
    expect(a[1].field).toBe('vlans[1].gateway');
  });

  it('gateway-served-twice : un port routé qui porte la passerelle d\'un VLAN le dessert', () => {
    const a = check((p) => {
      p.vlans.push({ id: 30, name: 'Serveurs', network: '192.168.30.0/24', gateway: '192.168.30.254' });
      l3(p).routedPorts.push({ iface: 'Gi0/2', ip: '192.168.30.254/24', description: '' });
      router2(p, [30]);
    });
    expect(a).toMatchObject([{ code: 'gateway-served-twice', field: 'vlans[3].gateway' }]);
    expect(a).toHaveLength(1);
    expect(a[0].message).toContain('R2, DSW1');
  });

  it('gateway-unserved : un port routé qui porte la passerelle d\'un VLAN suffit', () => {
    const a = check((p) => {
      p.vlans.push({ id: 30, name: 'Serveurs', network: '192.168.30.0/24', gateway: '192.168.30.254' });
      l3(p).routedPorts.push({ iface: 'Gi0/2', ip: '192.168.30.254/24', description: '' });
    });
    expect(a).toEqual([]);
  });

  it('l3-routing-off-svis : ports routés seuls, sans SVI', () => {
    const a = check((p) => {
      p.vlans = p.vlans.map((v) => ({ id: v.id, name: v.name, network: v.network }));
      l3(p).svis = [];
      l3(p).dhcp = [];
      l3(p).ipRouting = false;
      l3(p).defaultRoute = '';
      dsw(p).acls = [];
      dsw(p).aclBindings = [];
    });
    expect(codes(a)).toEqual(['l3-routing-off-svis']);
  });

  it('l3-routing-off-svis : un port routé sans adresse lisible ne compte pas', () => {
    const off = (p: Project) => { l3(p).ipRouting = false; l3(p).defaultRoute = ''; };
    const svisOnly = check((p) => { off(p); l3(p).routedPorts[0].ip = ''; });
    expect(svisOnly.find((x) => x.code === 'l3-routing-off-svis')!.message).toContain('les SVI de routage écrites');
    expect(svisOnly.find((x) => x.code === 'l3-routing-off-svis')!.message).not.toContain('ports routés');
    for (const ip of ['', 'zz']) {
      const none = check((p) => { off(p); l3(p).svis = []; dsw(p).acls = []; dsw(p).aclBindings = []; l3(p).routedPorts[0].ip = ip; });
      expect(codes(none)).not.toContain('l3-routing-off-svis');
    }
    const portsOnly = check((p) => { off(p); l3(p).svis = []; dsw(p).acls = []; dsw(p).aclBindings = []; });
    expect(portsOnly.find((x) => x.code === 'l3-routing-off-svis')!.message).toContain('les ports routés écrits');
  });

  it('l3-helper-routing-off : relais DHCP sur une SVI sans routage IP', () => {
    const a = check((p) => { l3(p).ipRouting = false; l3(p).defaultRoute = ''; l3(p).svis[1].helperAddress = '192.168.10.5'; });
    expect(codes(a)).toEqual(['l3-routing-off-svis', 'l3-helper-routing-off']);
    expect(a[1]).toMatchObject({ level: 'warning', deviceId: 'dsw1', field: 'l3.svis[1].helperAddress' });
    expect(a[1].message).toContain('le relais DHCP demande le routage IP');
  });

  it('gateway-unserved : un 3560 routant sans routeur signale le VLAN non desservi', () => {
    const a = check((p) => {
      p.devices = [dsw(p)];
      l3(p).routedPorts = [];
      l3(p).defaultRoute = '';
      p.vlans.push({ id: 30, name: 'Invites', network: '192.168.30.0/24', gateway: '192.168.30.254' });
    });
    expect(a).toMatchObject([{ level: 'warning', code: 'gateway-unserved', field: 'vlans[3].gateway' }]);
    expect(a).toHaveLength(1);
    expect(a[0].message).toContain('SVI de routage');
  });

  it('iface-overlap : port routé dans le réseau d\'une SVI', () => {
    const a = check((p) => { l3(p).routedPorts[0].ip = '192.168.10.1/30'; });
    expect(a).toMatchObject([{ level: 'error', code: 'iface-overlap', deviceId: 'dsw1', field: 'l3.routedPorts[0].ip' }]);
    expect(a).toHaveLength(1);
    expect(a[0].message).toContain('le port routé Gi0/1');
  });

  it('iface-overlap : SVI de routage dans le réseau de la SVI d\'administration', () => {
    const a = check((p) => { dsw(p).mgmt!.ip = '192.168.20.5/24'; });
    expect(codes(a)).toEqual(['mgmt-ip-outside-vlan', 'iface-overlap', 'acl-iface-unknown']);
    expect(a[1].field).toBe('l3.svis[1].vlanId');
    expect(a[1].message).toContain("la SVI d'administration (VLAN 99)");
    expect(a[1].message).toContain('la SVI de routage ne sera pas écrite');
  });

  it('ip-not-host : adresse de diffusion sur un port routé', () => {
    const a = check((p) => { l3(p).routedPorts[0].ip = '10.0.0.3/30'; });
    expect(a).toMatchObject([{ level: 'error', code: 'ip-not-host', deviceId: 'dsw1', field: 'l3.routedPorts[0].ip' }]);
    expect(a).toHaveLength(1);
  });

  it('ip-invalid : port routé, helper, routes et pool du 3560', () => {
    const a = check((p) => {
      l3(p).routedPorts[0].ip = 'abc';
      l3(p).svis[0].helperAddress = 'x';
      l3(p).staticRoutes = [{ network: 'n', nextHop: 'h' }];
      l3(p).defaultRoute = 'zz';
      l3(p).dhcp[0].dns = 'q';
    });
    expect(a.map((x) => [x.code, x.field])).toEqual([
      ['ip-invalid', 'l3.svis[0].helperAddress'],
      ['ip-invalid', 'l3.routedPorts[0].ip'],
      ['ip-invalid', 'l3.staticRoutes[0].network'],
      ['ip-invalid', 'l3.staticRoutes[0].nextHop'],
      ['ip-invalid', 'l3.defaultRoute'],
      ['ip-invalid', 'l3.dhcp[0].dns'],
    ]);
  });

  it('vlan-id-invalid : SVI et pool du 3560', () => {
    const a = check((p) => { l3(p).svis[1].vlanId = Number.NaN; });
    expect(a.map((x) => [x.code, x.field])).toEqual([['vlan-id-invalid', 'l3.svis[1].vlanId'], ['gateway-unserved', 'vlans[1].gateway'], ['acl-iface-unknown', 'aclBindings[0].iface']]);
  });

  it('text-question-mark : description d\'un port routé', () => {
    const a = check((p) => { l3(p).routedPorts[0].description = 'Vers R1 ?'; });
    expect(a).toMatchObject([{ level: 'warning', code: 'text-question-mark', field: 'l3.routedPorts[0].description' }]);
    expect(a).toHaveLength(1);
  });

  it('dhcp-* : les pools du 3560 sont contrôlés', () => {
    const a = check((p) => {
      l3(p).dhcp[0].excluded = [{ from: '192.168.10.1', to: '192.168.10.10' }];
      l3(p).dhcp.push({ vlanId: 40, dns: '', domainName: '', excluded: [] });
    });
    expect(a.map((x) => [x.code, x.field])).toEqual([
      ['vlan-not-in-plan', 'l3.dhcp[1].vlanId'],
      ['dhcp-fixed-not-excluded', 'l3.dhcp[0].excluded'],
    ]);
    expect(a[1].message).toContain('DSW1 : la passerelle 192.168.10.254');
  });

  it('dhcp-* : pas de contrôle des pools d\'un l3 ignoré (2960)', () => {
    const a = check((p) => { dsw(p).model = '2960-24TT'; dsw(p).acls = []; dsw(p).aclBindings = []; l3(p).dhcp[0].vlanId = 40; });
    expect(codes(a)).not.toContain('vlan-not-in-plan');
  });

  it('acl : binding sur une SVI non écrite et ACL d\'un port routé', () => {
    const a = check((p) => { dsw(p).aclBindings!.push({ aclId: 'acl1', iface: 'Gi0/1', direction: 'out' }, { aclId: 'acl1', iface: 'Vlan30', direction: 'in' }); });
    expect(a).toMatchObject([{ code: 'acl-iface-unknown', field: 'aclBindings[2].iface' }]);
    expect(a).toHaveLength(1);
    expect(a[0].message).toContain('SVI de routage');
  });

  it('acl-bindings-ignored : applications d\'ACL sur un 2960', () => {
    const p = validProject();
    const acl = newAcl('standard', []);
    acl.id = 'a1';
    sw1(p).acls = [acl];
    sw1(p).vtyAcl = 'a1';
    sw1(p).aclBindings = [{ aclId: 'a1', iface: 'Gi0/1', direction: 'in' }];
    const a = validateProject(p);
    expect(a).toMatchObject([{ level: 'warning', code: 'acl-bindings-ignored', deviceId: 'sw1', field: 'aclBindings' }]);
    expect(a).toHaveLength(1);
  });

  it('acl-vty-extended : ACL étendue sur les VTY d\'un 3560', () => {
    const a = check((p) => { dsw(p).vtyAcl = 'acl1'; });
    expect(codes(a)).toEqual(['acl-vty-extended']);
  });
});

describe('contrôles du 3560 : adresses en double', () => {
  it('ip-duplicate : port routé avec l\'adresse d\'une interface du routeur', () => {
    const a = check((p) => { l3(p).routedPorts[0].ip = '10.0.0.1/30'; });
    expect(a).toMatchObject([{ level: 'error', code: 'ip-duplicate', deviceId: 'dsw1', field: 'l3.routedPorts[0].ip' }]);
    expect(a).toHaveLength(1);
  });
});

describe('audit M3 : SVI de routage qui restera down', () => {
  it('l3-svi-down : ni port d’accès dans le VLAN, ni trunk qui l’autorise', () => {
    const a = check((p) => { dsw(p).access = [{ ports: 'Fa0/1-10', vlanId: 10 }]; });
    expect(a.map((x) => [x.level, x.code, x.deviceId, x.field])).toEqual([['warning', 'l3-svi-down', 'dsw1', 'l3.svis[1].vlanId']]);
    expect(a[0].message).toContain('VLAN 20');
  });

  it('un trunk qui autorise le VLAN suffit, natif compris ; un port d’accès d’un autre VLAN non', () => {
    expect(check((p) => {
      dsw(p).access = [{ ports: 'Fa0/1-10', vlanId: 10 }];
      dsw(p).trunks = [{ iface: 'Gi0/2', allowedVlans: [20], nativeVlan: 1 }];
    })).toEqual([]);
    expect(check((p) => {
      dsw(p).access = [{ ports: 'Fa0/1-10', vlanId: 10 }];
      dsw(p).trunks = [{ iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 20 }];
    }).map((x) => x.code)).toEqual([]);
  });
});
