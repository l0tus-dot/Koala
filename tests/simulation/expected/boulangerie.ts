import type { Expected } from './types';

/*
 * Boulangerie, déduit à la main de la configuration générée.
 * Un seul réseau : les trois machines sont toutes dans le tableau. Aucun serveur, aucun NAT statique, et la seule ACL
 * nommée (BOUTIQUE) garde les lignes vty (access-class) : elle ne filtre pas ce qui traverse les équipements.
 * PC-COMPTOIR et PC-FOURNIL sont en DHCP : 192.168.1.21 à .254 (excluded-address .1 à .20). Le verdict est le même partout.
 */
export const expected: Expected[] = [
  // Même VLAN, même switch : le routeur n'intervient pas.
  { from: 'CAISSE', to: 'PC-COMPTOIR', protocol: 'icmp', port: null, verdict: 'pass', why: 'SW1, Fa0/1 et Fa0/2 : « switchport access vlan 10 », même réseau 192.168.1.0/24.' },
  { from: 'PC-COMPTOIR', to: 'CAISSE', protocol: 'icmp', port: null, verdict: 'pass', why: 'SW1, Fa0/2 et Fa0/1 : « switchport access vlan 10 », même réseau 192.168.1.0/24.' },
  { from: 'CAISSE', to: 'PC-FOURNIL', protocol: 'icmp', port: null, verdict: 'pass', why: 'SW1, Fa0/1 et Fa0/3 : « switchport access vlan 10 », même réseau 192.168.1.0/24.' },
  { from: 'PC-FOURNIL', to: 'CAISSE', protocol: 'icmp', port: null, verdict: 'pass', why: 'SW1, Fa0/3 et Fa0/1 : « switchport access vlan 10 », même réseau 192.168.1.0/24.' },
  { from: 'PC-COMPTOIR', to: 'PC-FOURNIL', protocol: 'icmp', port: null, verdict: 'pass', why: 'SW1, Fa0/2 et Fa0/3 : « switchport access vlan 10 », même réseau 192.168.1.0/24.' },
  { from: 'PC-FOURNIL', to: 'PC-COMPTOIR', protocol: 'icmp', port: null, verdict: 'pass', why: 'SW1, Fa0/3 et Fa0/2 : « switchport access vlan 10 », même réseau 192.168.1.0/24.' },

  // Vers Internet : « ip route 0.0.0.0 0.0.0.0 198.51.100.1 », puis PAT sur Gi0/1 (outside).
  { from: 'CAISSE', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R1 : route par défaut vers 198.51.100.1 ; 192.168.1.10 est traduite, « access-list 1 permit 192.168.1.0 0.0.0.255 ».' },
  { from: 'PC-COMPTOIR', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R1 : route par défaut vers 198.51.100.1 ; toute la plage DHCP est traduite, « access-list 1 permit 192.168.1.0 0.0.0.255 ».' },
  { from: 'PC-FOURNIL', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R1 : route par défaut vers 198.51.100.1 ; toute la plage DHCP est traduite, « access-list 1 permit 192.168.1.0 0.0.0.255 ».' },
];
