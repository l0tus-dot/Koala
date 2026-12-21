import { describe, expect, it } from 'vitest';
import { newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { Project } from '../../src/model/types';
import { validateProject, type Alert } from '../../src/validation';
import { codes, r1, sw1, validProject, withDefect } from './helpers';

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

describe('audit I2 : pools DHCP atteignables et relais', () => {
  /** R2 relié à R1 Gi0/1 (10.0.0.2/30), route de retour vers les VLAN ; le pool du VLAN 10 passe de R1 à R2. */
  const withR2 = (p: Project, helper: string, r2Pools: number[] = [10]) => {
    const r2 = newRouter();
    Object.assign(r2, { id: 'r2', hostname: 'R2', security: structuredClone(r1(p).security) });
    r2.interfaces = [{ iface: 'Gi0/0', ip: '10.0.0.2/30', description: '', link: { deviceId: 'r1', iface: 'Gi0/1' } }];
    r2.defaultRoute = '10.0.0.1';
    r2.dhcp = r2Pools.map((vlanId) => ({ ...structuredClone(r1(p).dhcp[0]), vlanId, excluded: [{ from: `192.168.${vlanId}.1`, to: `192.168.${vlanId}.10` }] }));
    r1(p).interfaces[0].link = { deviceId: 'r2', iface: 'Gi0/0' };
    r1(p).dhcp = [];
    r1(p).roas!.helperAddress = helper;
    p.devices.push(r2);
  };
  const dhcpCodes = (a: Alert[]) => a.filter((x) => x.code === 'dhcp-pool-unreachable' || x.code === 'helper-no-pool');

  it('dhcp-pool-unreachable : pool sans interface dans le réseau du VLAN ni relais vers l’équipement', () => {
    const a = dhcpCodes(withDefect((p) => withR2(p, '')));
    expect(a.map((x) => [x.level, x.code, x.deviceId, x.field])).toEqual([['warning', 'dhcp-pool-unreachable', 'r2', 'dhcp[0].vlanId']]);
    expect(a[0].message).toContain('VLAN 10');
  });

  it('dhcp-pool-unreachable : passerelle en ROAS ou SVI, conseil du relais sur cette passerelle', () => {
    const a = dhcpCodes(withDefect((p) => withR2(p, '')));
    expect(a[0].message).toContain('Ajoute un relais DHCP (ip helper-address) vers R2 sur la passerelle du VLAN (R1)');
  });

  it('dhcp-pool-unreachable : passerelle sur une interface physique (sans relais possible), conseil de déplacer le pool', () => {
    const a = dhcpCodes(withDefect((p) => {
      withR2(p, '');
      delete r1(p).roas;
      r1(p).interfaces.push({ iface: 'Gi0/0', ip: '192.168.10.1/24', description: '' });
    }));
    expect(a.map((x) => [x.code, x.deviceId])).toEqual([['dhcp-pool-unreachable', 'r2']]);
    expect(a[0].message).not.toContain('Ajoute');
    expect(a[0].message).toContain('place plutôt ce pool sur R1');
  });

  it('relais de la passerelle vers une adresse de l’équipement : atteignable, sans alerte', () => {
    expect(withDefect((p) => withR2(p, '10.0.0.2', [10, 20]))).toEqual([]);
  });

  it('pool local (interface dans le réseau du VLAN) : rien', () => {
    expect(dhcpCodes(withDefect(() => {}))).toEqual([]);
  });

  it('helper-no-pool : le relais vise un équipement sans aucun pool pour les VLAN relayés', () => {
    const a = dhcpCodes(withDefect((p) => withR2(p, '10.0.0.2', [])));
    expect(a.map((x) => [x.level, x.code, x.deviceId, x.field])).toEqual([['warning', 'helper-no-pool', 'r1', 'roas.helperAddress']]);
    expect(a[0].message).toContain('R2');
  });

  it('relais vers une adresse inconnue du projet (serveur) : rien', () => {
    expect(dhcpCodes(withDefect((p) => { r1(p).roas!.helperAddress = '192.168.10.250'; }))).toEqual([]);
  });

  it('SVI de routage d’un 3560 avec relais vers un routeur qui porte le pool', () => {
    const lab = (helper: string) => withDefect((p) => {
      withR2(p, '', [10, 20]);
      // Le 3560 remplace le ROAS de R1 comme passerelle des VLAN 10 et 20.
      const d = sw1(p);
      d.model = '3560-24PS';
      d.l3 = { ...newSwitchL3(), svis: [{ vlanId: 10, helperAddress: helper }, { vlanId: 20, helperAddress: helper }] };
      d.mgmt = undefined;
      delete r1(p).roas;
    });
    expect(dhcpCodes(lab('')).map((x) => x.code)).toEqual(['dhcp-pool-unreachable', 'dhcp-pool-unreachable']);
    expect(dhcpCodes(lab('10.0.0.2'))).toEqual([]);
  });
});

describe('pool qui ne sera pas écrit', () => {
  it('passerelle non écrite (adresse réseau) : pas d’avertissement DHCP sur un pool qui ne sera pas écrit', () => {
    const p = validProject();
    p.vlans[0].gateway = '192.168.10.0';
    expect(codes(validateProject(p))).not.toContain('dhcp-fixed-not-excluded');
  });
});
