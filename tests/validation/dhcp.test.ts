import { describe, expect, it } from 'vitest';
import { codes, r1, withDefect } from './helpers';

describe('règles DHCP', () => {
  it('dhcp-pool-no-gateway : pool pour un VLAN sans passerelle', () => {
    const a = withDefect((p) => {
      delete p.vlans[1].gateway;
      r1(p).roas!.vlanIds = [10];
      r1(p).dhcp.push({ vlanId: 20, dns: '', domainName: '', excluded: [] });
    });
    expect(codes(a)).toEqual(['dhcp-pool-no-gateway']);
  });

  it('dhcp-exclusion-outside : exclusion hors du réseau', () => {
    const a = withDefect((p) => { r1(p).dhcp[0].excluded.push({ from: '10.9.9.1', to: '10.9.9.5' }); });
    expect(codes(a)).toEqual(['dhcp-exclusion-outside']);
  });

  it('dhcp-exclusion-outside : plage inversée ou champ vide', () => {
    expect(codes(withDefect((p) => { r1(p).dhcp[0].excluded.push({ from: '192.168.10.30', to: '192.168.10.20' }); })))
      .toEqual(['dhcp-exclusion-outside']);
    expect(codes(withDefect((p) => { r1(p).dhcp[0].excluded.push({ from: '', to: '192.168.10.20' }); })))
      .toEqual(['dhcp-exclusion-outside']);
  });

  it('dhcp-fixed-not-excluded : passerelle ou IP de gestion dans le pool sans exclusion', () => {
    const a = withDefect((p) => { r1(p).dhcp[0].excluded = [{ from: '192.168.10.1', to: '192.168.10.1' }]; });
    expect(codes(a)).toEqual(['dhcp-fixed-not-excluded']);
    expect(a[0].level).toBe('warning');
    const b = withDefect((p) => { r1(p).dhcp[0].excluded = [{ from: '192.168.10.2', to: '192.168.10.9' }]; });
    expect(codes(b)).toEqual(['dhcp-fixed-not-excluded']);
  });
});
