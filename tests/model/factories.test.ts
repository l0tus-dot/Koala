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
