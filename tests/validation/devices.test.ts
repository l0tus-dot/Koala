import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios';
import { validateProject } from '../../src/validation';
import { codes, r1, sw1, validProject, withDefect } from './helpers';

describe('règles des équipements', () => {
  it('ip-invalid : adresse de gestion « 192.168.1 » (Review Focus 1)', () => {
    const a = withDefect((p) => { sw1(p).mgmt!.ip = '192.168.1'; });
    expect(codes(a)).toEqual(['ip-invalid']);
    expect(a[0]).toMatchObject({ field: 'mgmt.ip', deviceId: 'sw1', level: 'error' });
    expect(a[0].message).toContain('SW1');
    expect(a[0].message).toContain('192.168.1');
  });

  it.each([
    ['mgmt.defaultGateway', (p: ReturnType<typeof validProject>) => { sw1(p).mgmt!.defaultGateway = 'abc'; }],
    ['interfaces[0].ip', (p: ReturnType<typeof validProject>) => { r1(p).interfaces[0].ip = '10.0.0.1'; }],
    ['roas.helperAddress', (p: ReturnType<typeof validProject>) => { r1(p).roas!.helperAddress = '1.2.3'; }],
    ['staticRoutes[0].network', (p: ReturnType<typeof validProject>) => { r1(p).staticRoutes = [{ network: '10.0.0.0', nextHop: '10.0.0.2' }]; }],
    ['staticRoutes[0].nextHop', (p: ReturnType<typeof validProject>) => { r1(p).staticRoutes = [{ network: '10.1.0.0/24', nextHop: 'x' }]; }],
    ['defaultRoute', (p: ReturnType<typeof validProject>) => { r1(p).defaultRoute = '10.0.0.999'; }],
    ['dhcp[0].dns', (p: ReturnType<typeof validProject>) => { r1(p).dhcp[0].dns = 'dns'; }],
    ['dhcp[0].excluded[1].from', (p: ReturnType<typeof validProject>) => {
      r1(p).dhcp[0].excluded.push({ from: '192.168.10.x', to: '192.168.10.30' });
    }],
  ])('ip-invalid : champ %s', (field, mutate) => {
    const a = withDefect(mutate);
    expect(codes(a)).toEqual(['ip-invalid']);
    expect(a[0].field).toBe(field);
  });

  it('hostname-invalid : espace, accent ou souligné corrigés (avertissement), vide (avertissement)', () => {
    for (const [hostname, written] of [['Salle 1', 'Salle-1'], ['Élève', 'Eleve'], ['SW_1', 'SW-1'], ['', '']]) {
      const a = withDefect((p) => { sw1(p).hostname = hostname; });
      expect(codes(a)).toEqual(['hostname-invalid']);
      expect(a[0].level).toBe('warning');
      if (written) expect(a[0].message).toContain(`« ${written} »`);
    }
    expect(withDefect((p) => { sw1(p).hostname = '  SW1 '; })).toEqual([]);
  });

  it('hostname-invalid : erreur si le nom ne commence pas par une lettre (M2)', () => {
    for (const hostname of ['1SW', '-a', '???']) {
      const a = withDefect((p) => { sw1(p).hostname = hostname; });
      expect(codes(a)).toEqual(['hostname-invalid']);
      expect(a[0]).toMatchObject({ level: 'error', field: 'hostname' });
      expect(a[0].message).toContain('commence par une lettre');
    }
  });

  it('iface-unknown : accès, trunk, interface routeur et ROAS hors modèle', () => {
    expect(codes(withDefect((p) => { sw1(p).access.push({ ports: 'Fa0/30', vlanId: 10 }); }))).toEqual(['iface-unknown']);
    expect(codes(withDefect((p) => { sw1(p).access.push({ ports: 'n importe quoi', vlanId: 10 }); }))).toEqual(['iface-unknown']);
    expect(codes(withDefect((p) => { sw1(p).trunks.push({ iface: 'Gi0/9', allowedVlans: [10], nativeVlan: 1 }); }))).toEqual(['iface-unknown']);
    expect(codes(withDefect((p) => { r1(p).interfaces.push({ iface: 'Gi0/9', ip: '', description: '' }); }))).toEqual(['iface-unknown']);
    expect(codes(withDefect((p) => { r1(p).roas!.iface = 'Gi0/9'; }))).toEqual(['iface-unknown', 'gateway-unserved', 'gateway-unserved', 'link-not-reciprocal']);
  });

  it('iface-used-twice : port d\'accès et trunk, ou ROAS et IP sur la même interface', () => {
    const a = withDefect((p) => { sw1(p).access.push({ ports: 'Gi0/1', vlanId: 10 }); });
    expect(codes(a)).toEqual(['iface-used-twice']);
    expect(a[0].field).toBe('trunks[0].iface');
    const b = withDefect((p) => { r1(p).interfaces.push({ iface: 'Gi0/0', ip: '10.9.0.1/30', description: '' }); });
    expect(codes(b)).toEqual(['iface-used-twice']);
    expect(b[0].deviceId).toBe('r1');
    expect(b[0].field).toBe('roas.iface');
  });

  it('vlan-not-in-plan : VLAN supprimé mais encore sur un port d\'accès (Review Focus 4)', () => {
    const p = validProject();
    p.vlans = p.vlans.filter((v) => v.id !== 20);
    p.devices.forEach((d) => { if (d.kind === 'router') { d.roas!.vlanIds = [10]; } });
    sw1(p).trunks[0].allowedVlans = [10];
    sw1(p).vlanIds = [10];
    const a = validateProject(p);
    expect(codes(a)).toEqual(['vlan-not-in-plan']);
    expect(a[0].deviceId).toBe('sw1');
    expect(() => p.devices.forEach((d) => generateDevice(p, d))).not.toThrow();
  });

  it('vlan-not-in-plan : trunk, mgmt, ROAS et DHCP', () => {
    expect(codes(withDefect((p) => { sw1(p).trunks[0].allowedVlans.push(99); }))).toEqual(['vlan-not-in-plan']);
    expect(codes(withDefect((p) => { sw1(p).mgmt!.vlanId = 99; }))).toEqual(['vlan-not-in-plan']);
    expect(codes(withDefect((p) => { r1(p).roas!.vlanIds.push(99); }))).toEqual(['vlan-not-in-plan']);
    expect(codes(withDefect((p) => { r1(p).dhcp.push({ vlanId: 99, dns: '', domainName: '', excluded: [] }); }))).toEqual(['vlan-not-in-plan']);
  });

  it('vlan-not-on-switch : port d\'accès vers un VLAN absent de vlanIds', () => {
    const a = withDefect((p) => { sw1(p).vlanIds = [10]; });
    expect(codes(a)).toEqual(['vlan-not-on-switch', 'vlan-not-on-switch']);
    expect(a.map((x) => x.field)).toEqual(['access[1].vlanId', 'trunks[0].allowedVlans']);
  });

  it('vlan-not-on-switch : natif et VLAN autorisés du trunk présents au plan mais absents du switch', () => {
    const native = withDefect((p) => { sw1(p).trunks[0].nativeVlan = 20; sw1(p).vlanIds = [10]; sw1(p).access = [{ ports: 'Fa0/1-10', vlanId: 10 }]; r1(p).roas!.nativeVlan = 20; });
    expect(codes(native)).toEqual(['vlan-not-on-switch', 'vlan-not-on-switch']);
    expect(native.map((a) => a.field)).toEqual(['trunks[0].nativeVlan', 'trunks[0].allowedVlans']);
    const allowed = withDefect((p) => { sw1(p).vlanIds = [10]; sw1(p).access = [{ ports: 'Fa0/1-10', vlanId: 10 }]; });
    expect(codes(allowed)).toEqual(['vlan-not-on-switch']);
    expect(allowed[0].field).toBe('trunks[0].allowedVlans');
  });

  it('VLAN natif absent du plan : ni alerte, ni plantage du générateur', () => {
    const p = validProject();
    sw1(p).trunks[0].nativeVlan = 99;
    r1(p).roas!.nativeVlan = 99;
    expect(codes(validateProject(p))).toEqual([]);
    expect(() => p.devices.forEach((d) => generateDevice(p, d))).not.toThrow();
  });

  it('mgmt-gateway-outside : passerelle du switch hors du réseau de gestion', () => {
    const a = withDefect((p) => { sw1(p).mgmt!.defaultGateway = '192.168.50.1'; });
    expect(codes(a)).toEqual(['mgmt-gateway-outside']);
  });
});

describe('VLAN d’administration (M5)', () => {
  it('vlan-not-on-switch : VLAN d’administration au plan mais absent du switch', () => {
    const a = withDefect((p) => { sw1(p).mgmt!.vlanId = 20; sw1(p).mgmt!.ip = '192.168.20.2/24'; sw1(p).mgmt!.defaultGateway = '192.168.20.1'; sw1(p).vlanIds = [10]; sw1(p).access.pop(); sw1(p).trunks[0].allowedVlans = [10]; r1(p).roas!.vlanIds = [10, 20]; });
    expect(a.filter((x) => x.code === 'vlan-not-on-switch').map((x) => x.field)).toEqual(['mgmt.vlanId']);
  });

  it('VLAN 1 d’administration : toujours présent', () => {
    const a = withDefect((p) => {
      p.vlans.push({ id: 1, name: '', network: '192.168.1.0/24' });
      sw1(p).mgmt = { vlanId: 1, ip: '192.168.1.2/24', defaultGateway: '192.168.1.1' };
    });
    expect(codes(a)).toEqual([]);
  });

  it('mgmt-ip-outside-vlan : adresse hors du réseau du VLAN d’administration', () => {
    const a = withDefect((p) => { sw1(p).mgmt!.ip = '192.168.20.2/24'; sw1(p).mgmt!.defaultGateway = '192.168.20.1'; });
    expect(codes(a)).toEqual(['mgmt-ip-outside-vlan']);
    expect(a[0]).toMatchObject({ level: 'warning', field: 'mgmt.ip', deviceId: 'sw1' });
    expect(a[0].message).toContain('VLAN 10');
  });
});

describe('VLAN étendus (M4)', () => {
  it('vlan-extended : avertit qu’un VLAN 1006 à 4094 passe le switch en VTP transparent', () => {
    const a = withDefect((p) => { sw1(p).parkUnused = { vlanId: 2000, name: 'Parking' }; });
    expect(codes(a)).toEqual(['vlan-extended']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'sw1' });
    expect(a[0].message).toContain('2000');
    expect(a[0].message).toContain('vtp mode transparent');
  });
});

describe('VLAN 1 toujours valide (derniers ajustements)', () => {
  it('administration et trunk sur le VLAN 1 absent du plan : pas de vlan-not-in-plan', () => {
    const a = withDefect((p) => {
      sw1(p).mgmt = { vlanId: 1, ip: '172.16.0.2/24', defaultGateway: '172.16.0.1' };
      sw1(p).trunks[0].allowedVlans.push(1);
      sw1(p).access[0].vlanId = 1;
    });
    expect(codes(a)).toEqual([]);
  });

  it('VLAN d’administration 1002 à 1005 refusé', () => {
    const a = withDefect((p) => { sw1(p).mgmt!.vlanId = 1003; });
    const hit = a.filter((x) => x.code === 'vlan-id-invalid');
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatchObject({ field: 'mgmt.vlanId' });
    expect(hit[0].message).toContain('hors 1002 à 1005');
  });
});

describe('vlan-name-duplicate', () => {
  it('noms écrits identiques après nettoyage et coupe, une seule alerte', () => {
    const a = withDefect((p) => { p.vlans[0].name = 'Élèves'; p.vlans[1].name = 'Eleves'; });
    expect(codes(a)).toEqual(['vlan-name-duplicate']);
    expect(a[0]).toMatchObject({ level: 'warning', field: 'vlans[1].name' });
    expect(a[0].deviceId).toBeUndefined();
    expect(a[0].message).toBe('Les VLAN 10 et 20 seront écrits avec le même nom (« Eleves ») : l\'IOS refuse deux VLAN du même nom sur un switch. Donne un nom différent à chacun.');
    const long = 'a'.repeat(32);
    expect(codes(withDefect((p) => { p.vlans[0].name = `${long}1`; p.vlans[1].name = `${long}2`; }))).toEqual(['vlan-name-duplicate']);
  });

  it('parking et natif hors plan compris, sur le switch', () => {
    const a = withDefect((p) => { sw1(p).parkUnused = { vlanId: 999, name: 'Admin' }; });
    expect(codes(a)).toEqual(['vlan-name-duplicate']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'sw1', field: 'parkUnused.name' });
    expect(a[0].message).toBe('SW1 : les VLAN 10 et 999 seront écrits avec le même nom (« Admin ») : l\'IOS refuse deux VLAN du même nom sur un switch. Donne un nom différent à chacun.');
    const b = withDefect((p) => {
      p.vlans[0].name = 'NATIF';
      sw1(p).trunks[0].nativeVlan = 99;
      r1(p).roas!.nativeVlan = 99;
    });
    expect(codes(b)).toEqual(['vlan-name-duplicate']);
    expect(b[0]).toMatchObject({ deviceId: 'sw1', field: 'trunks' });
  });

  it('noms vides, VLAN jamais ensemble sur un switch, VLAN 1 : rien', () => {
    expect(codes(withDefect((p) => { p.vlans[0].name = ''; p.vlans[1].name = ''; }))).toEqual([]);
    expect(codes(withDefect((p) => { p.vlans.push({ id: 30, name: 'Admin', network: '' }); }))).toEqual([]);
    expect(codes(withDefect((p) => { p.vlans[0].name = 'x'; p.vlans.push({ id: 1, name: 'x', network: '' }); sw1(p).vlanIds.push(1); }))).toEqual(['vlan1-rename']);
  });
});

describe('park-vlan-used', () => {
  const park = (mutate: (p: ReturnType<typeof validProject>) => void, vlanId = 999) => withDefect((p) => {
    sw1(p).parkUnused = { vlanId, name: 'Parking' };
    mutate(p);
  });

  it('VLAN des ports inutilisés déjà utilisé (accès, administration, réseau du plan) : une alerte', () => {
    const a = park(() => {}, 10);
    expect(codes(a)).toEqual(['park-vlan-used']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'sw1', field: 'parkUnused.vlanId' });
    expect(a[0].message).toBe('SW1 : le VLAN 10 des ports inutilisés sert aussi (ports d\'accès, administration, réseau au plan) : choisis un VLAN réservé aux ports inutilisés, par exemple 999.');
    expect(codes(park((p) => { p.vlans.push({ id: 30, name: 'P', network: '192.168.30.0/24' }); }, 30))).toEqual(['park-vlan-used']);
    expect(park((p) => { sw1(p).mgmt!.vlanId = 1; sw1(p).mgmt!.ip = '192.168.99.2/24'; sw1(p).mgmt!.defaultGateway = ''; }, 1).map((x) => x.message))
      .toEqual(['SW1 : le VLAN 1 des ports inutilisés sert aussi (administration) : choisis un VLAN réservé aux ports inutilisés, par exemple 999.']);
  });

  it('VLAN dédié, aussi au plan sans réseau ou natif d’un trunk : rien', () => {
    expect(park(() => {})).toEqual([]);
    expect(park((p) => { p.vlans.push({ id: 999, name: 'Parking', network: '' }); sw1(p).vlanIds.push(999); })).toEqual([]);
    expect(park((p) => { sw1(p).trunks[0].nativeVlan = 999; r1(p).roas!.nativeVlan = 999; })).toEqual([]);
  });
});
