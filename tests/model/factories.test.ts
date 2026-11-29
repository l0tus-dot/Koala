import { describe, expect, it } from 'vitest';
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
  it('produit un UUID v4 valide sans crypto.randomUUID', async () => {
    const { vi } = await import('vitest');
    const { newId } = await import('../../src/model/factories');
    const orig = crypto.randomUUID;
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
    try {
      const a = newId();
      const b = newId();
      expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(a).not.toBe(b);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(crypto.randomUUID).toBe(orig);
  });
});
