import { describe, expect, it } from 'vitest';
import { parseIp } from '../../src/addressing/ip';
import type { Acl, AclRule } from '../../src/model/types';
import { decide, type Packet, shadowedBy } from '../../src/validation/acl-match';
import { codes, r1, sw1, withDefect } from './helpers';

const net = (cidr: string) => ({ kind: 'net' as const, cidr });
const host = (ip: string) => ({ kind: 'host' as const, ip });
const rule = (o: Partial<AclRule> = {}): AclRule => ({ action: 'permit', protocol: 'ip', src: { kind: 'any' }, dst: { kind: 'any' }, port: null, remark: '', ...o });
const acl = (rules: AclRule[], type: Acl['type'] = 'extended'): Acl => ({ id: 'a', type, naming: 'numbered', number: type === 'standard' ? 10 : 110, name: '', rules });
const packet = (src: string, dst = '10.0.0.80', protocol: Packet['protocol'] = 'tcp', port: number | null = 80): Packet =>
  ({ src: parseIp(src)!, dst: parseIp(dst)!, protocol, port });
const at = (k: number) => ({ kind: 'rule', k });

describe('règle qui décide', () => {
  const lan = rule({ src: net('192.168.10.0/24') });
  const noWeb = rule({ action: 'deny', protocol: 'tcp', src: host('192.168.10.5'), dst: host('10.0.0.80'), port: 80 });

  it('la première qui correspond, dans l’ordre', () => {
    expect(decide(acl([lan, noWeb]), packet('192.168.10.5'))).toEqual(at(0));
    expect(decide(acl([noWeb, lan]), packet('192.168.10.5'))).toEqual(at(0));
    expect(decide(acl([noWeb, lan]), packet('192.168.10.6'))).toEqual(at(1));
  });

  it('protocole, port et destination comptent en étendue', () => {
    const a = acl([noWeb, lan]);
    expect(decide(a, packet('192.168.10.5', '10.0.0.80', 'tcp', 443))).toEqual(at(1));
    expect(decide(a, packet('192.168.10.5', '10.0.0.80', 'udp', 80))).toEqual(at(1));
    expect(decide(a, packet('192.168.10.5', '10.0.0.81'))).toEqual(at(1));
    expect(decide(a, packet('192.168.10.5', '10.0.0.80', 'icmp', null))).toEqual(at(1));
    expect(decide(acl([rule({ protocol: 'icmp' })]), packet('1.1.1.1'))).toEqual({ kind: 'end' });
  });

  it('standard : la source seule, le reste d’une ancienne étendue est ignoré', () => {
    expect(decide(acl([noWeb], 'standard'), packet('192.168.10.5', '8.8.8.8', 'udp', 53))).toEqual(at(0));
  });

  it('rien ne correspond : refus de la fin ; réseau mal aligné : le réseau corrigé compte', () => {
    expect(decide(acl([lan]), packet('192.168.20.5'))).toEqual({ kind: 'end' });
    expect(decide(acl([rule({ src: net('192.168.10.7/24') })]), packet('192.168.10.200'))).toEqual(at(0));
  });

  it('règle non écrite sautée ; aucune règle écrite : tout passe ; type illisible : refus de tout', () => {
    const bad = rule({ action: 'deny', src: net('n’importe quoi') });
    expect(decide(acl([bad, lan]), packet('192.168.10.5'))).toEqual(at(1));
    expect(decide(acl([bad]), packet('192.168.10.5'))).toEqual({ kind: 'empty' });
    expect(decide(acl([lan], ''), packet('192.168.10.5'))).toEqual({ kind: 'unreadable' });
  });
});

describe('règle masquée', () => {
  it('couverte entièrement par une seule règle précédente', () => {
    const lan = rule({ src: net('192.168.10.0/24') });
    const web = rule({ action: 'deny', protocol: 'tcp', src: host('192.168.10.5'), port: 80 });
    expect(shadowedBy(acl([lan, web]), 1)).toBe(0);
    expect(shadowedBy(acl([web, lan]), 1)).toBeNull();
    expect(shadowedBy(acl([rule({ protocol: 'tcp', port: 80 }), rule({ protocol: 'tcp' })]), 1)).toBeNull();
    expect(shadowedBy(acl([rule({ protocol: 'tcp' }), rule({ protocol: 'tcp', port: 80 })]), 1)).toBe(0);
    expect(shadowedBy(acl([rule({ protocol: 'udp' }), rule()]), 1)).toBeNull();
    expect(shadowedBy(acl([rule({ dst: host('10.0.0.1') }), rule()]), 1)).toBeNull();
    expect(shadowedBy(acl([rule({ dst: host('10.0.0.1') }), rule()], 'standard'), 1)).toBe(0);
  });

  it('une règle non écrite ne masque rien et n’est pas masquée', () => {
    const bad = rule({ src: net('') });
    expect(shadowedBy(acl([bad, rule()]), 1)).toBeNull();
    expect(shadowedBy(acl([rule(), bad]), 1)).toBeNull();
  });
});

describe('acl-rule-shadowed', () => {
  const on = (rules: AclRule[]) => withDefect((p) => {
    r1(p).acls = [acl(rules)];
    r1(p).aclBindings = [{ aclId: 'a', iface: 'Gi0/0.20', direction: 'in' }];
  }).filter((a) => a.code === 'acl-rule-shadowed');
  const lan = rule({ src: net('192.168.20.0/24') });

  it('action contraire : ne s’appliquera jamais ; même action : inutile', () => {
    const [a] = on([lan, rule({ action: 'deny', src: host('192.168.20.5') })]);
    expect(a).toMatchObject({ level: 'warning', deviceId: 'r1', field: 'acls[0].rules[1]' });
    expect(a.message).toBe("R1 : la règle 2 de l'ACL 110 (deny) ne s'appliquera jamais : la règle 1 (permit) décide avant elle. Remonte la règle 2 au-dessus de la règle 1.");
    expect(on([lan, rule({ src: host('192.168.20.5') })])[0].message).toBe("R1 : la règle 2 de l'ACL 110 est inutile : la règle 1, au-dessus, couvre déjà tout ce qu'elle vise.");
  });

  it('même trafic, actions contraires : l’ordre n’y change rien, une des deux est de trop', () => {
    const list = on([rule({ src: host('192.168.20.5') }), rule({ action: 'deny', src: host('192.168.20.5') })]);
    expect(list.map((a) => a.message)).toEqual(["R1 : la règle 2 de l'ACL 110 (deny) ne s'appliquera jamais : la règle 1 (permit) vise exactement le même trafic et décide avant elle. Supprime l'une des deux."]);
  });

  it('refus général à la fin, règles voisines : rien', () => {
    expect(on([lan, rule({ action: 'deny' })])).toEqual([]);
    expect(on([lan, rule({ src: net('192.168.10.0/24') })])).toEqual([]);
  });

  it('ACL étendue d’un 2960, non écrite : rien de plus', () => {
    const list = withDefect((p) => { sw1(p).acls = [acl([rule(), rule()])]; });
    expect(codes(list)).not.toContain('acl-rule-shadowed');
  });
});
