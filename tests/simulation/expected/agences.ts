import type { Expected } from './types';

/*
 * Agences immobilières, déduit à la main de la configuration générée.
 * Les trois machines sont toutes dans le tableau, une par VLAN (10, 20, 30), toutes en DHCP. Aucun serveur, aucun NAT
 * statique, et la seule ACL nommée (ADMIN) garde les lignes vty (access-class) : elle ne filtre pas ce qui traverse.
 * Entre sites, le paquet entre et sort de R-NANTES par des interfaces « ip nat inside » : aucune traduction.
 */
export const expected: Expected[] = [
  // Nantes, entre VLAN : R-NANTES route entre Gi0/0.10 et Gi0/0.20, trunk « allowed vlan 10,20,98 » sur SW-NANTES Gi0/1.
  { from: 'PC-CONSEIL', to: 'PC-DIRECTION', protocol: 'icmp', port: null, verdict: 'pass', why: 'R-NANTES, réseaux connectés aux deux bouts : « ip address 10.1.10.254 » sur Gi0/0.10 et « ip address 10.1.20.254 » sur Gi0/0.20 ; aucun ip access-group.' },
  { from: 'PC-DIRECTION', to: 'PC-CONSEIL', protocol: 'icmp', port: null, verdict: 'pass', why: 'R-NANTES, réseaux connectés aux deux bouts : « ip address 10.1.20.254 » sur Gi0/0.20 et « ip address 10.1.10.254 » sur Gi0/0.10 ; aucun ip access-group.' },

  // Nantes et Vannes, par la ligne louée 10.0.0.0/30.
  { from: 'PC-CONSEIL', to: 'PC-VANNES', protocol: 'icmp', port: null, verdict: 'pass', why: 'Aller, R-NANTES : « ip route 10.2.30.0 255.255.255.0 10.0.0.2 ». Retour, R-VANNES : « ip route 0.0.0.0 0.0.0.0 10.0.0.1 ».' },
  { from: 'PC-VANNES', to: 'PC-CONSEIL', protocol: 'icmp', port: null, verdict: 'pass', why: 'Aller, R-VANNES : « ip route 0.0.0.0 0.0.0.0 10.0.0.1 ». Retour, R-NANTES : « ip route 10.2.30.0 255.255.255.0 10.0.0.2 ».' },
  { from: 'PC-DIRECTION', to: 'PC-VANNES', protocol: 'icmp', port: null, verdict: 'pass', why: 'Aller, R-NANTES : « ip route 10.2.30.0 255.255.255.0 10.0.0.2 ». Retour, R-VANNES : « ip route 0.0.0.0 0.0.0.0 10.0.0.1 ».' },
  { from: 'PC-VANNES', to: 'PC-DIRECTION', protocol: 'icmp', port: null, verdict: 'pass', why: 'Aller, R-VANNES : « ip route 0.0.0.0 0.0.0.0 10.0.0.1 ». Retour, R-NANTES : « ip route 10.2.30.0 255.255.255.0 10.0.0.2 ».' },

  // Vers Internet : tout sort par R-NANTES Gi0/2 (outside), « ip route 0.0.0.0 0.0.0.0 198.51.100.5 ».
  { from: 'PC-CONSEIL', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R-NANTES : route par défaut vers 198.51.100.5 ; source traduite, « access-list 1 permit 10.1.10.0 0.0.0.255 ».' },
  { from: 'PC-DIRECTION', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R-NANTES : route par défaut vers 198.51.100.5 ; source traduite, « access-list 1 permit 10.1.20.0 0.0.0.255 ».' },
  { from: 'PC-VANNES', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R-VANNES : défaut vers 10.0.0.1. R-NANTES : entrée par Gi0/1 « ip nat inside », source traduite, « access-list 1 permit 10.2.30.0 0.0.0.255 ».' },
];
