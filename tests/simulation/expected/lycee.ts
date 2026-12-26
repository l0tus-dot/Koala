import type { Expected } from './types';

/*
 * Lycée. Écrit à la main depuis la configuration générée de R1, SW1 et SW2.
 * - Toutes les machines dessinées sont couvertes. Le VLAN 99 (natif) n'a ni machine ni adresse.
 * - PC-PROF (172.16.0.139 à .189), PC-ELEVE1 et PC-ELEVE2 (172.16.0.11 à .125) sont en DHCP : chaque verdict vaut pour toute la plage.
 * - Les ACL ne servent qu'au SSH vers les équipements (« access-class ») et au NAT : aucun « ip access-group », donc aucun port filtré.
 * - Aucun NAT statique.
 */
export const expected: Expected[] = [
  // Pings entre machines
  { from: 'SRV-FICHIERS', to: 'PC-PROF', protocol: 'icmp', port: null, verdict: 'pass', why: 'R1 route de Gi0/0.10 à Gi0/0.20 (réseaux connectés), sans « ip access-group » ; SW1 Gi0/1 : « allowed vlan 10,20,30,99 ».' },
  { from: 'PC-PROF', to: 'SRV-FICHIERS', protocol: 'icmp', port: null, verdict: 'pass', why: 'R1 route de Gi0/0.20 à Gi0/0.10 (réseaux connectés), sans « ip access-group » ; SW1 Gi0/1 : « allowed vlan 10,20,30,99 ».' },
  { from: 'SRV-FICHIERS', to: 'PC-ELEVE1', protocol: 'icmp', port: null, verdict: 'pass', why: 'R1 route de Gi0/0.10 à Gi0/0.30, sans « ip access-group » ; le VLAN 30 passe sur les deux trunks jusqu’à SW2.' },
  { from: 'PC-ELEVE1', to: 'SRV-FICHIERS', protocol: 'icmp', port: null, verdict: 'pass', why: 'R1 route de Gi0/0.30 à Gi0/0.10, sans « ip access-group » : rien ne sépare les élèves du serveur.' },
  { from: 'SRV-FICHIERS', to: 'PC-ELEVE2', protocol: 'icmp', port: null, verdict: 'pass', why: 'R1 route de Gi0/0.10 à Gi0/0.30, sans « ip access-group » ; le VLAN 30 passe sur les deux trunks jusqu’à SW2.' },
  { from: 'PC-ELEVE2', to: 'SRV-FICHIERS', protocol: 'icmp', port: null, verdict: 'pass', why: 'R1 route de Gi0/0.30 à Gi0/0.10, sans « ip access-group » : rien ne sépare les élèves du serveur.' },
  { from: 'PC-PROF', to: 'PC-ELEVE1', protocol: 'icmp', port: null, verdict: 'pass', why: 'R1 route de Gi0/0.20 à Gi0/0.30, sans « ip access-group » ; le VLAN 30 passe sur les deux trunks jusqu’à SW2.' },
  { from: 'PC-ELEVE1', to: 'PC-PROF', protocol: 'icmp', port: null, verdict: 'pass', why: 'R1 route de Gi0/0.30 à Gi0/0.20, sans « ip access-group ».' },
  { from: 'PC-PROF', to: 'PC-ELEVE2', protocol: 'icmp', port: null, verdict: 'pass', why: 'R1 route de Gi0/0.20 à Gi0/0.30, sans « ip access-group » ; le VLAN 30 passe sur les deux trunks jusqu’à SW2.' },
  { from: 'PC-ELEVE2', to: 'PC-PROF', protocol: 'icmp', port: null, verdict: 'pass', why: 'R1 route de Gi0/0.30 à Gi0/0.20, sans « ip access-group ».' },
  { from: 'PC-ELEVE1', to: 'PC-ELEVE2', protocol: 'icmp', port: null, verdict: 'pass', why: 'Même VLAN 30 sur SW2 (Fa0/1 - 20, « switchport access vlan 30 ») : le paquet ne quitte pas SW2.' },
  { from: 'PC-ELEVE2', to: 'PC-ELEVE1', protocol: 'icmp', port: null, verdict: 'pass', why: 'Même VLAN 30 sur SW2 (Fa0/1 - 20, « switchport access vlan 30 ») : le paquet ne quitte pas SW2.' },

  // Ports vers le serveur : aucune ACL ne les filtre
  { from: 'PC-PROF', to: 'SRV-FICHIERS', protocol: 'tcp', port: 445, verdict: 'pass', why: 'Aucun « ip access-group » sur les sous-interfaces de R1 : tous les ports passent, à l’aller et au retour.' },
  { from: 'PC-ELEVE1', to: 'SRV-FICHIERS', protocol: 'tcp', port: 445, verdict: 'pass', why: 'Aucun « ip access-group » sur les sous-interfaces de R1 : tous les ports passent, à l’aller et au retour.' },
  { from: 'PC-ELEVE1', to: 'SRV-FICHIERS', protocol: 'tcp', port: 22, verdict: 'pass', why: '« access-class ADMIN in » (R1) et « access-class 10 in » (SW1) ne protègent que le SSH vers l’équipement lui-même, pas ce qui le traverse.' },
  { from: 'PC-ELEVE1', to: 'SRV-FICHIERS', protocol: 'udp', port: 5000, verdict: 'pass', why: 'Port non prévu : aucun « ip access-group » sur les sous-interfaces de R1, rien n’est filtré.' },

  // Vers l'extérieur
  { from: 'SRV-FICHIERS', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R1 : « ip route 0.0.0.0 0.0.0.0 203.0.113.1 », traduit par « access-list 1 permit 172.16.0.192 0.0.0.31 » et « ip nat inside source list 1 … overload ».' },
  { from: 'PC-PROF', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R1 : « ip route 0.0.0.0 0.0.0.0 203.0.113.1 », traduit par « access-list 1 permit 172.16.0.128 0.0.0.63 » et « ip nat inside source list 1 … overload ».' },
  { from: 'PC-ELEVE1', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R1 : « ip route 0.0.0.0 0.0.0.0 203.0.113.1 », traduit par « access-list 1 permit 172.16.0.0 0.0.0.127 » et « ip nat inside source list 1 … overload ».' },
];
