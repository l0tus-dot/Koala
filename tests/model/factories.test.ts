import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Acl } from '../../src/model/types';
import { firstFreeAclNumber, newAcl, newAclRule, newId, newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';

describe('factories', () => {
  it('newProject', () => {
    const p = newProject('TP', 'single');
    expect(p).toMatchObject({ app: 'koala', schemaVersion: 1, mode: 'single', name: 'TP', vlans: [], devices: [] });
  });
  it('newSwitch / newRouter', () => {
    const s = newSwitch();
    expect(s.security.enableSecret).toBe('');
    expect(s).toMatchObject({ kind: 'switch', hostname: 'SW1', model: '2960-24TT', save: true });
    expect(s.security.ssh).toMatchObject({ enabled: false, modulus: 2048, domainName: 'lab.local', username: 'admin' });
    expect(s).toMatchObject({ noDomainLookup: true, loggingSync: true });
    const r = newRouter();
    expect(r).toMatchObject({ kind: 'router', hostname: 'R1', model: '2911', noDomainLookup: true, loggingSync: true });
    expect(r.security.encryptPasswords).toBe(true);
    expect(newRouter('4321').model).toBe('4321');
  });
  it('newId est unique', () => {
    expect(newId()).not.toBe(newId());
  });
});

describe('newId hors contexte sécurisé', () => {
  afterEach(() => vi.unstubAllGlobals());

  const sansRandomUuid = (octet: number) =>
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a.fill(octet) });

  it('fixe version 4 et variante RFC 4122 (octets à 0xff)', () => {
    sansRandomUuid(0xff);
    expect(newId()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
  });

  it('fixe version 4 et variante RFC 4122 (octets à 0x00)', () => {
    sansRandomUuid(0x00);
    expect(newId()).toBe('00000000-0000-4000-8000-000000000000');
  });
});

describe('newAcl', () => {
  it('premier numéro libre de la plage', () => {
    expect(newAcl('standard', []).number).toBe(10);
    expect(newAcl('standard', [newAcl('standard', [])]).number).toBe(11);
    expect(newAcl('extended', []).number).toBe(100);
    expect(newAcl('extended', [newAcl('standard', [])]).number).toBe(100);
  });
  it('numérotée, sans nom, règle par défaut permit any', () => {
    const a = newAcl('extended', []);
    expect(a).toMatchObject({ type: 'extended', naming: 'numbered', name: '' });
    expect(a.id).toBeTruthy();
    expect(a.rules).toEqual([{ action: 'permit', protocol: 'ip', src: { kind: 'any' }, dst: { kind: 'any' }, port: null, remark: '' }]);
    expect(newAclRule()).toEqual(a.rules[0]);
  });
  it('comble les trous, ignore les ACL nommées', () => {
    const at = (n: number): Acl => ({ ...newAcl('standard', []), number: n });
    expect(newAcl('standard', [at(10), at(12)]).number).toBe(11);
    const named = { ...at(10), naming: 'named' as const, name: 'X' };
    expect(newAcl('standard', [named]).number).toBe(10);
  });
  it('plage pleine ou débordante', () => {
    const all = (from: number, to: number, type: 'standard' | 'extended'): Acl[] =>
      Array.from({ length: to - from + 1 }, (_, i) => ({ ...newAcl(type, []), number: from + i }));
    expect(newAcl('standard', all(10, 99, 'standard')).number).toBe(1);
    expect(newAcl('standard', all(1, 99, 'standard')).number).toBe(10);
    expect(newAcl('extended', all(100, 199, 'extended')).number).toBe(100);
  });
});

describe('firstFreeAclNumber', () => {
  it('premier numéro libre de la plage, ACL nommées ignorées', () => {
    const at = (n: number, naming: Acl['naming'] = 'numbered'): Acl => ({ ...newAcl('standard', []), number: n, naming });
    expect(firstFreeAclNumber('standard', [])).toBe(10);
    expect(firstFreeAclNumber('standard', [at(10), at(11)])).toBe(12);
    expect(firstFreeAclNumber('extended', [at(100)])).toBe(101);
    expect(firstFreeAclNumber('extended', [at(100, 'named')])).toBe(100);
  });
  it('numéros réservés (ACL du NAT) exclus', () => {
    expect(firstFreeAclNumber('standard', [], [10])).toBe(11);
    expect(newAcl('standard', [], [10, 11]).number).toBe(12);
    expect(newAcl('extended', [], [10]).number).toBe(100);
  });
});

describe('newSwitchL3', () => {
  it("routage actif, rien d'autre", () => {
    expect(newSwitchL3()).toEqual({ ipRouting: true, svis: [], routedPorts: [], staticRoutes: [], defaultRoute: '', dhcp: [] });
  });
});
