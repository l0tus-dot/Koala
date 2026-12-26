import type { Expected } from './types';

/*
 * Médiathèque. Écrit à la main depuis la configuration générée de SW-RDC et SW-ETAGE.
 * - Toutes les machines dessinées sont couvertes. Le VLAN 99 (Gestion) n'en a aucune.
 * - Deux 2960, aucun routeur : ni « ip routing », ni « ip default-gateway », ni passerelle dans les VLAN. Aucune ACL, aucun NAT.
 * - Sans `at` : la machine de départ n'a pas de passerelle, le paquet ne part pas ; aucun équipement ne l'arrête.
 */
export const expected: Expected[] = [
  // Pings dans le même VLAN
  { from: 'PC-PUBLIC1', to: 'PC-PUBLIC2', protocol: 'icmp', port: null, verdict: 'pass', why: 'Même VLAN 20 et même réseau 192.168.20.0/24 ; Gi0/1 des deux switchs : « switchport trunk allowed vlan 10,20,30,98,99 ».' },
  { from: 'PC-PUBLIC2', to: 'PC-PUBLIC1', protocol: 'icmp', port: null, verdict: 'pass', why: 'Même VLAN 20 et même réseau 192.168.20.0/24 ; Gi0/1 des deux switchs : « switchport trunk allowed vlan 10,20,30,98,99 ».' },

  // Pings entre VLAN
  { from: 'PC-ACCUEIL', to: 'PC-PUBLIC1', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 10 (« switchport access vlan 10 ») vers VLAN 20 (« switchport access vlan 20 ») : aucun équipement ne route.' },
  { from: 'PC-PUBLIC1', to: 'PC-ACCUEIL', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 20 (« switchport access vlan 20 ») vers VLAN 10 (« switchport access vlan 10 ») : aucun équipement ne route.' },
  { from: 'PC-ACCUEIL', to: 'PC-PUBLIC2', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 10 (« switchport access vlan 10 ») vers VLAN 20 (« switchport access vlan 20 ») : aucun équipement ne route.' },
  { from: 'PC-PUBLIC2', to: 'PC-ACCUEIL', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 20 (« switchport access vlan 20 ») vers VLAN 10 (« switchport access vlan 10 ») : aucun équipement ne route.' },
  { from: 'PC-ACCUEIL', to: 'SRV-CATALOGUE', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 10 (« switchport access vlan 10 ») vers VLAN 30 (« switchport access vlan 30 ») : aucun équipement ne route.' },
  { from: 'SRV-CATALOGUE', to: 'PC-ACCUEIL', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 30 (« switchport access vlan 30 ») vers VLAN 10 (« switchport access vlan 10 ») : aucun équipement ne route.' },
  { from: 'PC-PUBLIC1', to: 'SRV-CATALOGUE', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 20 (« switchport access vlan 20 ») vers VLAN 30 (« switchport access vlan 30 ») : aucun équipement ne route.' },
  { from: 'SRV-CATALOGUE', to: 'PC-PUBLIC1', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 30 (« switchport access vlan 30 ») vers VLAN 20 (« switchport access vlan 20 ») : aucun équipement ne route.' },
  { from: 'PC-PUBLIC2', to: 'SRV-CATALOGUE', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 20 (« switchport access vlan 20 ») vers VLAN 30 (« switchport access vlan 30 ») : aucun équipement ne route.' },
  { from: 'SRV-CATALOGUE', to: 'PC-PUBLIC2', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 30 (« switchport access vlan 30 ») vers VLAN 20 (« switchport access vlan 20 ») : aucun équipement ne route.' },

  // Ports : aucune ACL, le port ne change rien
  { from: 'PC-ACCUEIL', to: 'SRV-CATALOGUE', protocol: 'tcp', port: 80, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 10 (« switchport access vlan 10 ») vers VLAN 30 (« switchport access vlan 30 ») : aucun équipement ne route, quel que soit le port.' },
  { from: 'PC-PUBLIC1', to: 'SRV-CATALOGUE', protocol: 'tcp', port: 80, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 20 (« switchport access vlan 20 ») vers VLAN 30 (« switchport access vlan 30 ») : aucun équipement ne route, quel que soit le port.' },
  { from: 'PC-PUBLIC2', to: 'SRV-CATALOGUE', protocol: 'udp', port: 5000, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'Port non prévu : VLAN 20 (« switchport access vlan 20 ») vers VLAN 30 (« switchport access vlan 30 »), aucun équipement ne route.' },
  { from: 'PC-PUBLIC1', to: 'PC-PUBLIC2', protocol: 'tcp', port: 445, verdict: 'pass', why: 'Même VLAN 20, transporté par le trunk Gi0/1 (« allowed vlan 10,20,30,98,99 ») ; aucune ACL ne filtre les ports.' },

  // Vers l'extérieur
  { from: 'PC-ACCUEIL', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 10 (« switchport access vlan 10 ») sans passerelle : aucun « ip route » ni routeur dans le projet.' },
  { from: 'PC-PUBLIC1', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 20 (« switchport access vlan 20 ») sans passerelle : aucun « ip route » ni routeur dans le projet.' },
  { from: 'SRV-CATALOGUE', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'isolation', way: 'out', why: 'VLAN 30 (« switchport access vlan 30 ») sans passerelle : aucun « ip route » ni routeur dans le projet.' },
];
