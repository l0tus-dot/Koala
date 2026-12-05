import { describe, expect, it } from 'vitest';
import type { Acl, AclRule, RouterDevice, SwitchDevice } from '../../src/model/types';
import { validateProject } from '../../src/validation';
import { codes, r1, sw1, validProject, withDefect } from './helpers';

const rule = (o: Partial<AclRule> = {}): AclRule => ({
  action: 'permit', protocol: 'ip', src: { kind: 'any' }, dst: { kind: 'any' }, port: null, remark: '', ...o,
});
const acl = (o: Partial<Acl>): Acl => ({ id: 'a', type: 'standard', naming: 'numbered', number: 10, name: '', rules: [rule()], ...o });

/** Projet valide + une ACL standard 10 appliquée sur Gi0/1 en entrée et une ACL nommée ADMIN sur les VTY. 0 alerte. */
function withAcls(mutate: (r: RouterDevice, sw: SwitchDevice) => void = () => {}) {
  return withDefect((p) => {
    const r = r1(p);
    r.acls = [
      acl({ id: 'a', rules: [rule({ src: { kind: 'net', cidr: '192.168.10.0/24' } })] }),
      acl({ id: 'b', naming: 'named', name: 'ADMIN', rules: [rule({ src: { kind: 'host', ip: '192.168.10.5' } })] }),
    ];
    r.aclBindings = [{ aclId: 'a', iface: 'Gi0/1', direction: 'in' }];
    r.vtyAcl = 'b';
    mutate(r, sw1(p));
  });
}

describe('contrôles des ACL', () => {
  it('un projet avec ACL valides ne donne aucune alerte', () => {
    expect(withAcls()).toEqual([]);
  });

  it('un routeur sans ACL ne déclenche aucune règle ACL', () => {
    expect(codes(validateProject(validProject())).filter((c) => c.startsWith('acl-'))).toEqual([]);
  });

  it('acl-number-range : numéro hors plage (standard, étendue, vide)', () => {
    const a = withAcls((r) => { r.acls![0].number = 100; });
    expect(codes(a)).toEqual(['acl-number-range']);
    expect(a[0]).toMatchObject({ level: 'error', deviceId: 'r1', field: 'acls[0].number' });
    expect(a[0].message).toBe("R1 : le numéro de l'ACL 100 doit être un entier de 1 à 99 (ACL standard) ; l'ACL ne sera pas écrite.");
    const ext = withAcls((r) => { r.acls![0].type = 'extended'; r.acls![0].number = 50; });
    expect(codes(ext)).toEqual(['acl-number-range']);
    expect(ext[0].message).toContain('100 à 199');
    const nan = withAcls((r) => { r.acls![0].number = NaN; });
    expect(codes(nan)).toEqual(['acl-number-range']);
    expect(nan[0].message).toContain("l'ACL sans numéro");
  });

  it('acl-name-invalid : nom vide ou ne commençant pas par une lettre après nettoyage', () => {
    const a = withAcls((r) => { r.acls![1].name = '   '; });
    expect(codes(a)).toEqual(['acl-name-invalid']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'acls[1].name' });
    expect(codes(withAcls((r) => { r.acls![1].name = '1ADMIN'; }))).toEqual(['acl-name-invalid']);
    expect(codes(withAcls((r) => { r.acls![1].name = '_x'; }))).toEqual(['acl-name-invalid']);
  });

  it('acl-name-changed : nom modifié par le nettoyage (focus 4)', () => {
    const a = withAcls((r) => { r.acls![1].name = 'Admin SSH é'; });
    expect(codes(a)).toEqual(['acl-name-changed']);
    expect(a[0]).toMatchObject({ level: 'warning', field: 'acls[1].name' });
    expect(a[0].message).toBe("R1 : le nom « Admin SSH é » sera écrit « Admin_SSH_e » (espaces, accents et caractères spéciaux ne sont pas acceptés par l'IOS).");
  });

  it('acl-duplicate : même numéro, ou même nom quel que soit le type', () => {
    const num = withAcls((r) => { r.acls!.push(acl({ id: 'c', number: 10, rules: [rule()] })); r.aclBindings!.push({ aclId: 'c', iface: 'Gi0/0.10', direction: 'in' }); });
    expect(codes(num)).toEqual(['acl-duplicate']);
    expect(num[0]).toMatchObject({ level: 'error', field: 'acls[2]' });
    const named = withAcls((r) => {
      r.acls!.push(acl({ id: 'c', naming: 'named', type: 'extended', name: 'ADMIN' }));
      r.aclBindings!.push({ aclId: 'c', iface: 'Gi0/0.10', direction: 'in' });
    });
    expect(codes(named)).toEqual(['acl-duplicate']);
  });

  it('acl-nat-conflict : numéro égal à l\'ACL de NAT écrite (focus 5)', () => {
    const a = withAcls((r) => {
      r.nat = { pat: true, aclNumber: 10, sources: ['192.168.10.0/24', '192.168.20.0/24'], statics: [] };
      r.interfaces[0].nat = 'outside';
      r.roas!.natInside = true;
      r.defaultRoute = '10.0.0.2';
    });
    expect(codes(a)).toEqual(['acl-nat-conflict']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'acls[0].number' });
  });

  it('acl-nat-conflict : pas de conflit si le NAT n\'écrit pas son ACL', () => {
    const a = withAcls((r) => { r.nat = { pat: false, aclNumber: 10, sources: [], statics: [] }; });
    expect(codes(a)).not.toContain('acl-nat-conflict');
  });

  it('acl-empty : ACL appliquée sans règle écrite (interface, VTY, règle illisible)', () => {
    const a = withAcls((r) => { r.acls![0].rules = []; });
    expect(codes(a)).toEqual(['acl-empty']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'aclBindings[0]' });
    expect(a[0].message).toBe("R1 : l'ACL 10 est appliquée sur l'interface Gi0/1 en entrée mais n'a aucune règle écrite : aucun effet, tout passe.");
    const vty = withAcls((r) => { r.acls![1].rules = []; });
    expect(vty).toMatchObject([{ code: 'acl-empty', field: 'vtyAcl' }]);
    const dropped = withAcls((r) => { r.acls![0].rules = [rule({ src: { kind: 'host', ip: 'x' } })]; });
    expect(codes(dropped)).toEqual(['acl-empty', 'acl-addr-invalid']);
  });

  it('acl-no-permit : au moins une règle écrite et aucun permit', () => {
    const a = withAcls((r) => { r.acls![0].rules = [rule({ action: 'deny', src: { kind: 'net', cidr: '192.168.10.0/24' } })]; });
    expect(codes(a)).toEqual(['acl-no-permit']);
    expect(a[0]).toMatchObject({ level: 'warning', field: 'acls[0]' });
    expect(a[0].message).toContain('tout sera bloqué (deny implicite)');
    // un permit illisible n'est pas écrit : il ne compte pas
    const hidden = withAcls((r) => { r.acls![0].rules = [rule({ action: 'deny' }), rule({ src: { kind: 'host', ip: 'zz' } })]; });
    expect(codes(hidden)).toEqual(['acl-no-permit', 'acl-addr-invalid']);
  });

  it('acl-addr-invalid : host ou réseau illisible, destination seulement en étendue', () => {
    const a = withAcls((r) => { r.acls![0].rules = [rule({ src: { kind: 'host', ip: '300.1.1.1' } }), rule()]; });
    expect(codes(a)).toEqual(['acl-addr-invalid']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'acls[0].rules[0].src' });
    const net = withAcls((r) => { r.acls![0].rules = [rule({ src: { kind: 'net', cidr: 'abc' } }), rule()]; });
    expect(net[0].message).toContain('(attendu : 192.168.10.0/24)');
    const ext = withAcls((r) => { r.acls![0].type = 'extended'; r.acls![0].number = 110; r.acls![0].rules = [rule({ dst: { kind: 'host', ip: '' } })]; });
    expect(ext).toMatchObject([{ code: 'acl-empty' }, { code: 'acl-addr-invalid', field: 'acls[0].rules[0].dst' }]);
    const std = withAcls((r) => { r.acls![0].rules = [rule({ dst: { kind: 'host', ip: '' } })]; });
    expect(std).toEqual([]);
  });

  it('acl-addr-misaligned : réseau qui n\'est pas une adresse réseau', () => {
    const a = withAcls((r) => { r.acls![0].rules = [rule({ src: { kind: 'net', cidr: '192.168.10.5/24' } })]; });
    expect(codes(a)).toEqual(['acl-addr-misaligned']);
    expect(a[0]).toMatchObject({ level: 'warning', field: 'acls[0].rules[0].src' });
    expect(a[0].message).toBe("R1 : la source « 192.168.10.5/24 » de la règle 1 de l'ACL 10 n'est pas une adresse réseau ; écris 192.168.10.0/24. Koala écrit le réseau corrigé.");
  });

  it('acl-port-invalid : port avec ip/icmp ou hors plage, étendue seulement', () => {
    const ext = (o: Partial<AclRule>) => withAcls((r) => {
      r.acls![0].type = 'extended'; r.acls![0].number = 110; r.acls![0].rules = [rule(o), rule()];
    });
    const a = ext({ protocol: 'icmp', port: 80 });
    expect(codes(a)).toEqual(['acl-port-invalid']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'acls[0].rules[0].port' });
    expect(codes(ext({ protocol: 'tcp', port: 70000 }))).toEqual(['acl-port-invalid']);
    expect(codes(ext({ protocol: 'udp', port: 0 }))).toEqual(['acl-port-invalid']);
    expect(codes(ext({ protocol: 'tcp', port: 443 }))).toEqual([]);
    const std = withAcls((r) => { r.acls![0].rules = [rule({ protocol: 'icmp', port: 99999 })]; });
    expect(std).toEqual([]);
  });

  it('acl-binding-missing : application ou VTY vers une ACL supprimée (focus 1)', () => {
    const a = withAcls((r) => { r.acls!.splice(0, 1); });
    expect(codes(a)).toEqual(['acl-binding-missing']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'aclBindings[0].aclId' });
    const vty = withAcls((r) => { r.acls!.splice(1, 1); });
    expect(vty).toMatchObject([{ code: 'acl-binding-missing', field: 'vtyAcl' }]);
    const sw = withAcls((_, s) => { s.vtyAcl = 'inconnue'; });
    expect(sw).toMatchObject([{ code: 'acl-binding-missing', deviceId: 'sw1', field: 'vtyAcl' }]);
  });

  it('acl-binding-missing : ACL vide (fichier abîmé) ou VTY introuvable, textes justes (M3)', () => {
    const gone = withAcls((r) => { r.acls!.splice(0, 1); });
    expect(gone[0].message).toContain("désigne une ACL qui n'existe plus");
    const empty = withAcls((r) => { r.aclBindings![0].aclId = ''; }).filter((a) => a.code === 'acl-binding-missing');
    expect(empty).toMatchObject([{ field: 'aclBindings[0].aclId' }]);
    expect(empty[0].message).toContain('ne désigne aucune ACL');
    expect(empty[0].message).not.toContain("n'existe plus");
    const vty = withAcls((_, s) => { s.vtyAcl = 'inconnue'; });
    expect(vty[0].message).toContain('les lignes VTY désignent une ACL introuvable');
    expect(vty[0].message).not.toContain("n'existe plus");
  });

  it('acl-iface-unknown : interface absente, dont sous-interface ROAS décochée (focus 3)', () => {
    const a = withAcls((r) => { r.aclBindings![0].iface = 'Gi0/5'; });
    expect(codes(a)).toEqual(['acl-iface-unknown']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'aclBindings[0].iface' });
    const roas = withAcls((r) => { r.aclBindings![0].iface = 'Gi0/0.20'; });
    expect(codes(roas)).toEqual([]);
    const gone = withAcls((r) => { r.aclBindings![0].iface = 'Gi0/0.20'; r.roas!.vlanIds = [10]; });
    expect(codes(gone).filter((c) => c.startsWith('acl-'))).toEqual(['acl-iface-unknown']);
  });

  it('acl-binding-duplicate : deux ACL sur la même interface dans le même sens', () => {
    const a = withAcls((r) => { r.aclBindings!.push({ aclId: 'b', iface: 'Gi0/1', direction: 'in' }); });
    expect(codes(a)).toEqual(['acl-binding-duplicate']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'aclBindings[1]' });
    expect(codes(withAcls((r) => { r.aclBindings!.push({ aclId: 'b', iface: 'Gi0/1', direction: 'out' }); }))).toEqual([]);
  });

  it('acl-vty-extended : ACL étendue sur les VTY d\'un routeur', () => {
    const a = withAcls((r) => { r.acls![1].type = 'extended'; });
    expect(codes(a)).toEqual(['acl-vty-extended']);
    expect(a[0]).toMatchObject({ level: 'warning', field: 'vtyAcl' });
  });

  it('acl-vty-no-permit : VTY sans règle permit', () => {
    const a = withAcls((r) => { r.acls![1].rules = [rule({ action: 'deny', src: { kind: 'host', ip: '192.168.10.5' } })]; });
    expect(codes(a)).toEqual(['acl-vty-no-permit']);
    expect(a[0]).toMatchObject({ level: 'warning', field: 'vtyAcl' });
    expect(a[0].message).toContain('plus personne ne pourra se connecter à distance');
  });

  it('refus-seulement sur VTY et interface : acl-no-permit et acl-vty-no-permit', () => {
    const a = withAcls((r) => {
      r.acls![1].rules = [rule({ action: 'deny', src: { kind: 'host', ip: '192.168.10.5' } })];
      r.aclBindings!.push({ aclId: 'b', iface: 'Gi0/0.10', direction: 'in' });
    });
    expect(codes(a)).toEqual(['acl-no-permit', 'acl-vty-no-permit']);
  });

  it('acl-empty : ACL vide sur les VTY d un switch', () => {
    const a = withAcls((_, s) => { s.acls = [acl({ id: 's', rules: [] })]; s.vtyAcl = 's'; });
    expect(a).toMatchObject([{ code: 'acl-empty', deviceId: 'sw1', field: 'vtyAcl' }]);
  });

  it('acl-duplicate : deux ACL nommées du même type, première désignée par son nom', () => {
    const a = withAcls((r) => {
      r.acls!.push(acl({ id: 'c', naming: 'named', name: 'ADMIN', rules: [rule()] }));
      r.aclBindings!.push({ aclId: 'c', iface: 'Gi0/0.10', direction: 'in' });
    });
    expect(codes(a)).toEqual(['acl-duplicate']);
    expect(a[0].message).toBe("R1 : l'ACL « ADMIN » porte la même référence (ADMIN) que l'ACL « ADMIN » ; la seconde écraserait la première.");
  });

  it('acl-duplicate : même nom, types différents : l IOS refusera la seconde', () => {
    const a = withAcls((r) => {
      r.acls!.push(acl({ id: 'c', type: 'extended', naming: 'named', name: 'ADMIN', rules: [rule()] }));
      r.aclBindings!.push({ aclId: 'c', iface: 'Gi0/0.10', direction: 'in' });
    });
    expect(codes(a)).toEqual(['acl-duplicate']);
    expect(a[0].message).toBe("R1 : l'ACL « ADMIN » porte la même référence (ADMIN) que l'ACL « ADMIN » ; l'IOS refusera la seconde (même nom, type différent).");
  });

  it('acl-binding-duplicate : ignoré si une des ACL n est pas écrite', () => {
    const a = withAcls((r) => { r.acls![1].naming = 'numbered'; r.acls![1].number = 500; r.aclBindings!.push({ aclId: 'b', iface: 'Gi0/1', direction: 'in' }); r.vtyAcl = undefined; });
    expect(codes(a)).toEqual(['acl-number-range']);
  });

  it('acl-vty-extended : ignoré si l ACL étendue n est pas écrite', () => {
    const a = withAcls((r) => { r.acls![1].type = 'extended'; r.acls![1].naming = 'numbered'; r.acls![1].number = 5; });
    expect(codes(a)).toEqual(['acl-number-range']);
  });

  it('acl-switch-extended : ACL étendue sur un switch', () => {
    const a = withAcls((_, s) => { s.acls = [acl({ id: 's', type: 'extended', number: 110 })]; });
    expect(a).toMatchObject([{ level: 'error', code: 'acl-switch-extended', deviceId: 'sw1', field: 'acls[0].type' }]);
  });

  it('un switch avec ACL standard sur les VTY est valide', () => {
    const a = withAcls((_, s) => { s.acls = [acl({ id: 's', rules: [rule({ src: { kind: 'net', cidr: '192.168.10.0/24' } })] })]; s.vtyAcl = 's'; });
    expect(a).toEqual([]);
  });

  it('acl-unused : ACL définie mais appliquée nulle part', () => {
    const a = withAcls((r) => { r.acls!.push(acl({ id: 'c', number: 20 })); });
    expect(codes(a)).toEqual(['acl-unused']);
    expect(a[0]).toMatchObject({ level: 'warning', field: 'acls[2]' });
    expect(a[0].message).toBe("R1 : l'ACL 20 est définie mais appliquée nulle part ; elle n'a aucun effet.");
  });

  it('bascule standard vers étendue avec règles : numéro signalé, rien d\'autre (focus 2)', () => {
    const a = withAcls((r) => { r.acls![0].type = 'extended'; });
    expect(codes(a)).toEqual(['acl-number-range']);
  });
});

describe('règle « deny » illisible retirée', () => {
  const more = ' ; sans ce « deny », le filtrage devient plus permissif : ce qu\'il refusait peut passer.';

  it('adresse illisible : le message le dit, pas pour un « permit »', () => {
    const bad = { kind: 'net' as const, cidr: 'x' };
    expect(withAcls((r) => { r.acls![0].rules.unshift(rule({ action: 'deny', src: bad })); })[0].message)
      .toBe(`R1 : la règle 1 de l'ACL 10 a une source « x » illisible (attendu : 192.168.10.0/24) ; la règle ne sera pas écrite${more}`);
    expect(withAcls((r) => { r.acls![0].rules.unshift(rule({ src: bad })); })[0].message).toMatch(/la règle ne sera pas écrite\.$/);
  });

  it('port illisible', () => {
    const ext = (o: Partial<AclRule>) => withAcls((r) => {
      Object.assign(r.acls![0], { type: 'extended', number: 110 });
      r.acls![0].rules.unshift(rule({ protocol: 'tcp', port: 0, ...o }));
    })[0].message;
    expect(ext({ action: 'deny' }).endsWith(`la règle ne sera pas écrite${more}`)).toBe(true);
    expect(ext({})).toMatch(/la règle ne sera pas écrite\.$/);
  });
});

describe('acl-net-unknown', () => {
  const net = (cidr: string) => ({ kind: 'net' as const, cidr });

  it('réseau privé qui ne correspond plus à aucun réseau connu', () => {
    const a = withAcls((r) => { r.acls![0].rules[0].src = net('192.168.77.0/24'); });
    expect(codes(a)).toEqual(['acl-net-unknown']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'r1', field: 'acls[0].rules[0].src' });
    expect(a[0].message).toBe('R1 : la source 192.168.77.0/24 de la règle 1 de l\'ACL 10 ne correspond à aucun réseau connu du projet (plan, interfaces, routes statiques) ; vérifie qu\'elle est encore juste.');
  });

  it('réseau public, bloc privé entier, résumé, règle non écrite, équipement seul : rien', () => {
    for (const cidr of ['8.8.8.0/24', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '192.168.0.0/19']) {
      expect(codes(withAcls((r) => { r.acls![0].rules[0].src = net(cidr); }))).toEqual([]);
    }
    expect(codes(withAcls((r) => { r.acls![0].rules[0].dst = net('192.168.77.0/24'); }))).toEqual([]);
    expect(codes(withDefect((p) => {
      p.mode = 'single';
      r1(p).acls = [acl({ rules: [rule({ src: net('192.168.77.0/24') })] })];
      r1(p).vtyAcl = 'a';
    }))).toEqual([]);
  });
});
