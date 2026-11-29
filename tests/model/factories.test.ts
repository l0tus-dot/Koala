import { afterEach, describe, expect, it, vi } from 'vitest';
import { newId, newProject, newRouter, newSwitch } from '../../src/model/factories';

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
