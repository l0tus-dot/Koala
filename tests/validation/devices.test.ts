import { describe, expect, it } from 'vitest';
import type { Alert } from '../../src/validation/types';
import { generateDevice } from '../../src/generators/cisco-ios';
import { newSwitchL3 } from '../../src/model/factories';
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
    // Les lignes en cause sont nommées comme à l'écran, jamais par leur chemin interne (« access[0].ports »).
    expect(a[0].message).toContain("(les ports d'accès « Gi0/1 » et l'interface trunk « Gi0/1 »)");
    expect(b[0].message).toContain("(l'interface « Gi0/0 » et l'interface ROAS « Gi0/0 »)");
    // Même ligne saisie deux fois : pas de « X et X ».
    const c = withDefect((p) => { r1(p).interfaces.push({ iface: 'Gi0/1', ip: '', description: '' }, { iface: 'Gi0/1', ip: '', description: '' }); })
      .filter((x) => x.code === 'iface-used-twice');
    expect(c[0].message).toMatch(/Gi0\/1 est utilisée plusieurs fois\.$/);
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

  it('mgmt-mask-mismatch : adresse dans le VLAN, mais avec un autre masque que le plan', () => {
    const a = withDefect((p) => { sw1(p).mgmt!.ip = '192.168.10.2/25'; });
    expect(codes(a)).toEqual(['mgmt-mask-mismatch']);
    expect(a[0]).toMatchObject({ level: 'warning', field: 'mgmt.ip', deviceId: 'sw1' });
    expect(a[0].message).toBe("SW1 : l'adresse d'administration 192.168.10.2/25 n'a pas le masque du VLAN 10 (192.168.10.0/24) : écris 192.168.10.2/24.");
  });

  it('mgmt-gateway-outside : donne la passerelle du VLAN, sauf si l’adresse est elle-même hors du VLAN', () => {
    const gateway = (ip: string) => withDefect((p) => { sw1(p).mgmt!.ip = ip; sw1(p).mgmt!.defaultGateway = '19.168.10.1'; })
      .find((x) => x.code === 'mgmt-gateway-outside')!.message;
    expect(gateway('192.168.10.2/24')).toMatch(/ La passerelle du VLAN 10 est 192\.168\.10\.1\.$/);
    expect(gateway('192.168.77.2/24')).not.toContain('La passerelle du VLAN');
  });

  /** Plan en /27 : VLAN 10 = 192.168.10.128/27, passerelle .158. */
  const mgmt27 = (ip: string, defaultGateway: string, plan: { network?: string; gateway?: string } = {}) => withDefect((p) => {
    Object.assign(p.vlans.find((v) => v.id === 10)!, { network: '192.168.10.128/27', gateway: '192.168.10.158', ...plan });
    Object.assign(sw1(p).mgmt!, { ip, defaultGateway });
  });
  const message = (a: Alert[], code: string) => a.find((x) => x.code === code)?.message;

  it('mgmt-mask-mismatch : ne conseille jamais une adresse que l’IOS refuserait', () => {
    for (const ip of ['192.168.10.128', '192.168.10.159']) {
      expect(message(mgmt27(`${ip}/24`, ''), 'mgmt-mask-mismatch')).toMatch(/\(192\.168\.10\.128\/27\) : avec \/27, cette adresse est réservée, choisis-en une autre du VLAN\.$/);
    }
    expect(message(mgmt27('192.168.10.130/24', '', { network: '192.168.10.130/31' }), 'mgmt-mask-mismatch')).toMatch(/\(192\.168\.10\.130\/31\)\.$/);
    expect(message(mgmt27('192.168.10.130/24', '', { network: ' 192.168.10.128/27 ' }), 'mgmt-mask-mismatch')).toContain('(192.168.10.128/27)');
  });

  it('mgmt-gateway-outside : passerelle déjà bonne, c’est le masque qui est désigné', () => {
    const a = mgmt27('192.168.10.130/29', '192.168.10.158').find((x) => x.code === 'mgmt-gateway-outside')!;
    expect(a).toMatchObject({ level: 'error', field: 'mgmt.ip' });
    expect(a.message).toBe("SW1 : la passerelle par défaut 192.168.10.158 est bien celle du VLAN 10, mais le masque /29 de l'adresse d'administration la met hors du réseau : il faut /27.");
  });

  it('mgmt-gateway-outside : passerelle du plan inutilisable, pas conseillée', () => {
    for (const gateway of ['192.168.10.128', '192.168.10.130']) {
      expect(message(mgmt27('192.168.10.130/27', '19.168.10.158', { gateway }), 'mgmt-gateway-outside')).toMatch(/l'adresse d'administration\.$/);
    }
  });

  it('switch de niveau 3, routage actif : masque signalé, pas la passerelle (ignorée)', () => {
    const a = withDefect((p) => {
      Object.assign(sw1(p), { model: '3560-24PS', l3: newSwitchL3() });
      Object.assign(sw1(p).mgmt!, { ip: '192.168.10.2/25', defaultGateway: '19.168.10.1' });
    });
    expect(codes(a)).toContain('mgmt-mask-mismatch');
    expect(codes(a)).not.toContain('mgmt-gateway-outside');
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
    // Les noms changés à l'écriture sont aussi signalés (vlan-name-changed, audit M2).
    const all = withDefect((p) => { p.vlans[0].name = 'Élèves'; p.vlans[1].name = 'Eleves'; });
    expect(codes(all)).toEqual(['vlan-name-changed', 'vlan-name-duplicate']);
    const a = all.filter((x) => x.code === 'vlan-name-duplicate');
    expect(a[0]).toMatchObject({ level: 'warning', field: 'vlans[1].name' });
    expect(a[0].deviceId).toBeUndefined();
    expect(a[0].message).toBe('Les VLAN 10 et 20 seront écrits avec le même nom (« Eleves ») : l\'IOS refuse deux VLAN du même nom sur un switch. Donne un nom différent à chacun.');
    const long = 'a'.repeat(32);
    expect(codes(withDefect((p) => { p.vlans[0].name = `${long}1`; p.vlans[1].name = `${long}2`; })))
      .toEqual(['vlan-name-changed', 'vlan-name-changed', 'vlan-name-duplicate']);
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

  it('nom que le switch donne de lui-même : « default » (VLAN 1), « VLAN0020 » (VLAN 20 sans nom)', () => {
    const a = withDefect((p) => { p.vlans[0].name = 'default'; });
    expect(codes(a)).toEqual(['vlan-name-duplicate']);
    expect(a[0]).toMatchObject({ level: 'warning', field: 'vlans[0].name' });
    expect(a[0].message).toBe('Les VLAN 1 et 10 auront le même nom (« default ») : l\'IOS refuse deux VLAN du même nom sur un switch, et donne lui-même ce nom au VLAN 1. Donne un autre nom au VLAN 10.');
    const b = withDefect((p) => { p.vlans[0].name = 'VLAN0020'; p.vlans[1].name = ''; });
    expect(codes(b)).toEqual(['vlan-name-duplicate']);
    expect(b[0]).toMatchObject({ field: 'vlans[0].name' });
    expect(b[0].message).toContain('donne lui-même ce nom au VLAN 20. Donne un autre nom au VLAN 10.');
    // Son propre nom d'office : pas un doublon.
    expect(codes(withDefect((p) => { p.vlans[0].name = 'VLAN0010'; }))).toEqual([]);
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

describe('noms, administration et VLAN hors plan (lot B)', () => {
  it('hostname-duplicate : noms écrits identiques, sans tenir compte des majuscules', () => {
    const a = withDefect((p) => { r1(p).hostname = 'sw1'; });
    expect(codes(a)).toEqual(['hostname-duplicate']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'r1', field: 'hostname' });
    expect(a[0].message).toBe('Plusieurs équipements portent le même nom « sw1 » : donne un nom différent à chacun pour les reconnaître.');
    expect(codes(withDefect((p) => { r1(p).hostname = ''; sw1(p).hostname = ''; }))).not.toContain('hostname-duplicate');
  });

  it('mgmt-no-ip : administration sans adresse', () => {
    const a = withDefect((p) => { sw1(p).mgmt!.ip = ' '; });
    expect(codes(a)).toEqual(['mgmt-no-ip']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'sw1', field: 'mgmt.ip' });
    expect(a[0].message).toBe("SW1 : l'administration n'a pas d'adresse : « interface vlan 10 » sera écrite sans adresse, et ne permettra pas d'administrer le switch à distance.");
    expect(codes(withDefect((p) => { sw1(p).mgmt!.ip = 'x'; }))).toEqual(['ip-invalid']);
  });

  it('VLAN du switch absent du plan : averti, sauf s’il est créé (natif, parking) ou déjà signalé', () => {
    const a = withDefect((p) => { sw1(p).vlanIds.push(50); });
    expect(codes(a)).toEqual(['vlan-not-in-plan']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'sw1', field: 'vlanIds' });
    expect(a[0].message).toBe('SW1 : la liste des VLANs contient le VLAN 50, absent du plan d\'adressage : il ne sera pas créé.');
    expect(codes(withDefect((p) => { sw1(p).vlanIds.push(50); sw1(p).access.push({ ports: 'Fa0/24', vlanId: 50 }); }))).toEqual(['vlan-not-in-plan']);
    expect(codes(withDefect((p) => { sw1(p).vlanIds.push(1, 999); sw1(p).parkUnused = { vlanId: 999, name: 'Parking' }; }))).toEqual([]);
    expect(codes(withDefect((p) => { sw1(p).vlanIds.push(99); sw1(p).trunks[0].nativeVlan = 99; r1(p).roas!.nativeVlan = 99; }))).toEqual([]);
  });

  it('mgmt-ip-outside-vlan : rien si l’adresse n’est pas écrite', () => {
    expect(codes(withDefect((p) => { sw1(p).mgmt!.ip = '192.168.77.0/24'; sw1(p).mgmt!.defaultGateway = ''; }))).toEqual(['ip-not-host']);
    const a = withDefect((p) => {
      Object.assign(sw1(p), { model: '3560-24PS', l3: { ...newSwitchL3(), svis: [{ vlanId: 10, helperAddress: '' }] } });
      sw1(p).mgmt!.ip = '192.168.77.2/24';
      r1(p).roas!.vlanIds = [20];
    });
    expect(codes(a)).toContain('l3-svi-mgmt');
    expect(codes(a)).not.toContain('mgmt-ip-outside-vlan');
  });

  it('vlan-not-on-switch : natif au plan créé par le parking, rien', () => {
    expect(codes(withDefect((p) => {
      p.vlans.push({ id: 999, name: 'Parking', network: '' });
      sw1(p).parkUnused = { vlanId: 999, name: 'Parking' };
      sw1(p).trunks[0].nativeVlan = 999;
      r1(p).roas!.nativeVlan = 999;
    }))).toEqual([]);
  });

  it('remarque d’ACL : « ? » et texte trop long signalés, pour une règle écrite', () => {
    const remark = (text: string, cidr = '192.168.10.0/24') => withDefect((p) => {
      sw1(p).acls = [{ id: 'a', type: 'standard', naming: 'numbered', number: 10, name: '', rules: [
        { action: 'permit', protocol: 'ip', src: { kind: 'net', cidr }, dst: { kind: 'any' }, port: null, remark: text }] }];
      sw1(p).vtyAcl = 'a';
    });
    const a = remark('Admin ?');
    expect(codes(a)).toEqual(['text-question-mark']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'sw1', field: 'acls[0].rules[0].remark' });
    expect(a[0].message).toBe('SW1 : dans la remarque de la règle 1 de l\'ACL 10, le « ? » sera retiré : collé dans l\'IOS, il afficherait l\'aide au lieu du texte.');
    expect(remark('a'.repeat(101)).map((x) => x.message)).toEqual(['SW1 : la remarque de la règle 1 de l\'ACL 10 est trop longue (101 caractères) ; seuls les 100 premiers seront écrits.']);
    expect(remark('a'.repeat(100))).toEqual([]);
    expect(codes(remark('Admin ?', 'x'))).not.toContain('text-question-mark');
  });
});

describe('administration et SSH injoignables', () => {
  it('SVI d’administration dans un VLAN sans port ni trunk (elle restera down)', () => {
    const p = validProject();
    p.vlans.push({ id: 99, name: 'Admin', network: '192.168.99.0/24', gateway: '192.168.99.1' });
    sw1(p).vlanIds.push(99);
    sw1(p).mgmt = { vlanId: 99, ip: '192.168.99.2/24', defaultGateway: '192.168.99.1' };
    expect(validateProject(p).filter((a) => a.deviceId === 'sw1').map((a) => [a.code, a.field])).toEqual([['mgmt-svi-down', 'mgmt.vlanId']]);
    // Seul trunk sans aucun VLAN coché : trunk-no-vlan le dit déjà, pas une seconde alerte pour la même cause.
    sw1(p).trunks[0].allowedVlans = [];
    expect(codes(validateProject(p))).toContain('trunk-no-vlan');
    expect(codes(validateProject(p))).not.toContain('mgmt-svi-down');
  });

  it('passerelle d’administration égale à l’adresse du switch lui-même', () => {
    const p = validProject();
    sw1(p).mgmt!.defaultGateway = '192.168.10.2';
    expect(validateProject(p).map((a) => [a.code, a.field])).toEqual([['mgmt-gateway-invalid', 'mgmt.defaultGateway']]);
  });

  it('SSH activé sur un 2960 sans adresse d’administration', () => {
    const p = validProject();
    delete sw1(p).mgmt;
    sw1(p).security.ssh = { ...sw1(p).security.ssh, enabled: true, userSecret: 'secret1' };
    expect(validateProject(p).filter((a) => a.code.startsWith('ssh')).map((a) => [a.code, a.field])).toEqual([['ssh-unreachable', 'mgmt.ip']]);
    // Administration présente mais adresse vide : mgmt-no-ip le dit déjà, pas une seconde alerte sur le même champ.
    sw1(p).mgmt = { vlanId: 10, ip: '', defaultGateway: '' };
    expect(codes(validateProject(p))).not.toContain('ssh-unreachable');
  });
});

describe('passerelle d’administration inutilisable', () => {
  it('adresse du réseau : erreur sur le champ de la passerelle ; adresse d’un autre hôte du réseau : rien', () => {
    const p = validProject();
    sw1(p).mgmt!.defaultGateway = '192.168.10.0';
    expect(validateProject(p).map((a) => [a.code, a.field])).toEqual([['mgmt-gateway-invalid', 'mgmt.defaultGateway']]);
    sw1(p).mgmt!.defaultGateway = '192.168.10.1';
    expect(codes(validateProject(p))).toEqual([]);
  });
});
