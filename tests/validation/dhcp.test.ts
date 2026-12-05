import { describe, expect, it } from 'vitest';
import { newSwitch, newSwitchL3 } from '../../src/model/factories';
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

    it('une seule adresse libre (au milieu, la première ou la dernière) : pas de dhcp-all-excluded (R13)', () => {
      for (const excluded of [
        [{ from: '192.168.10.1', to: '192.168.10.99' }, { from: '192.168.10.101', to: '192.168.10.254' }],
        [{ from: '192.168.10.2', to: '192.168.10.254' }],
        [{ from: '192.168.10.1', to: '192.168.10.253' }],
      ]) {
        // Seule la première libre : la passerelle .1 n'est plus exclue (dhcp-fixed-not-excluded, attendu).
        expect(codes(withDefect((p) => { r1(p).dhcp[0].excluded = excluded; }))).not.toContain('dhcp-all-excluded');
      }
    });
  });
});

describe('pools et relais DHCP (lot B)', () => {
  it('dhcp-pool-duplicate : deux pools pour le même VLAN sur un équipement', () => {
    const a = withDefect((p) => { r1(p).dhcp.push({ vlanId: 10, dns: '1.1.1.1', domainName: '', excluded: [{ from: '192.168.10.1', to: '192.168.10.2' }] }); });
    expect(codes(a)).toEqual(['dhcp-pool-duplicate']);
    expect(a[0]).toMatchObject({ level: 'error', deviceId: 'r1', field: 'dhcp[1].vlanId' });
    expect(a[0].message).toBe("R1 : le VLAN 10 a deux pools DHCP sur cet équipement (pools 1 et 2) : l'IOS n'en fait qu'un, et les réglages du second (DNS, domaine) remplacent ceux du premier. Garde-en un seul.");
  });

  it('helper-invalid : 255.255.255.255, adresse de réseau ou de diffusion, multicast', () => {
    const helper = (ip: string) => withDefect((p) => { r1(p).roas!.helperAddress = ip; });
    const a = helper('255.255.255.255');
    expect(codes(a)).toEqual(['helper-invalid']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'r1', field: 'roas.helperAddress' });
    expect(a[0].message).toBe("R1 : l'adresse de relais DHCP 255.255.255.255 n'est pas celle d'un serveur (c'est une adresse réservée (240 à 255)) : les demandes DHCP n'arriveront pas. Mets l'adresse du serveur DHCP.");
    for (const ip of ['192.168.20.0', '192.168.20.255', '10.0.0.3', '224.0.0.1', '127.0.0.1', '0.0.0.0']) expect([ip, codes(helper(ip))]).toEqual([ip, ['helper-invalid']]);
    for (const ip of ['192.168.20.5', '10.9.9.0', '']) expect(codes(helper(ip))).toEqual([]);
  });

  it('helper-invalid : SVI de routage d’un 3560', () => {
    const a = withDefect((p) => {
      const d = newSwitch('3560-24PS');
      Object.assign(d, { id: 'd1', hostname: 'DSW1', security: structuredClone(r1(p).security), vlanIds: [20] });
      d.l3 = { ...newSwitchL3(), svis: [{ vlanId: 20, helperAddress: '255.255.255.255' }] };
      p.devices.push(d);
    });
    expect(a.filter((x) => x.code === 'helper-invalid').map((x) => [x.deviceId, x.field])).toEqual([['d1', 'l3.svis[0].helperAddress']]);
  });
});
