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

  describe('dhcp-all-excluded', () => {
    it('toutes les adresses du pool exclues, en une ou plusieurs plages, même saisies dans un autre pool', () => {
      const a = withDefect((p) => { r1(p).dhcp[0].excluded = [{ from: '192.168.10.1', to: '192.168.10.254' }]; });
      expect(codes(a)).toEqual(['dhcp-all-excluded']);
      expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'r1', field: 'dhcp[0].excluded' });
      expect(a[0].message).toBe('R1 : toutes les adresses du pool DHCP du VLAN 10 (192.168.10.1 à 192.168.10.254) sont exclues ; aucun poste ne recevra d\'adresse. Réduis les exclusions.');
      expect(codes(withDefect((p) => {
        r1(p).dhcp[0].excluded = [{ from: '192.168.10.101', to: '192.168.10.254' }];
        r1(p).dhcp.push({ vlanId: 20, dns: '', domainName: '', excluded: [{ from: '192.168.10.1', to: '192.168.10.100' }, { from: '192.168.20.1', to: '192.168.20.1' }] });
      }))).toContain('dhcp-all-excluded');
    });

    it('une seule adresse libre, pool non écrit : rien', () => {
      expect(codes(withDefect((p) => {
        r1(p).dhcp[0].excluded = [{ from: '192.168.10.1', to: '192.168.10.99' }, { from: '192.168.10.101', to: '192.168.10.254' }];
      }))).toEqual([]);
    });
  });
});
