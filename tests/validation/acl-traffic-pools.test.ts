import { describe, expect, it, vi } from 'vitest';
import { newProject, newRouter } from '../../src/model/factories';
import { validateProject } from '../../src/validation';
import * as dhcp from '../../src/validation/rules/dhcp';

// Compte les appels à pools() venus des autres règles (acl-traffic, gateways).
vi.mock('../../src/validation/rules/dhcp', async (orig) => {
  const mod = await orig<typeof import('../../src/validation/rules/dhcp')>();
  return { ...mod, pools: vi.fn(mod.pools) };
});

/** Routeur ROAS à n VLANs, une ACL en entrée sur chaque sous-interface. */
function project(n: number) {
  const p = newProject('x', 'project');
  const r = newRouter();
  r.hostname = 'R1';
  const ids = Array.from({ length: n }, (_, i) => 10 + i);
  p.vlans = ids.map((id) => ({ id, name: `V${id}`, network: `10.${id}.0.0/24`, gateway: `10.${id}.0.1` }));
  r.roas = { iface: 'Gi0/0', vlanIds: ids, helperAddress: '' };
  r.acls = [{ id: 'a', type: 'standard', naming: 'numbered', number: 10, name: '', rules: [
    { action: 'permit', protocol: 'ip', src: { kind: 'any' }, dst: { kind: 'any' }, port: null, remark: '' }] }];
  r.aclBindings = ids.map((id) => ({ aclId: 'a', iface: `Gi0/0.${id}`, direction: 'in' as const }));
  p.devices = [r];
  return p;
}

describe('acl-blocks-dhcp : pools calculés une fois par équipement (R12)', () => {
  it('le nombre de calculs ne dépend pas du nombre d’interfaces', () => {
    const calls = (n: number) => {
      vi.mocked(dhcp.pools).mockClear();
      validateProject(project(n));
      return vi.mocked(dhcp.pools).mock.calls.length;
    };
    expect(calls(20)).toBe(calls(2));
  });
});
