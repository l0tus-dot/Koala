import type { Expected } from './types';

/*
 * Hôtel. Écrit à la main depuis la configuration générée de R1, DSW1 et des quatre switchs d'accès.
 * - Toutes les machines dessinées sont couvertes. Aucune n'est dans les VLAN 40 (Cameras) et 99 (Gestion), ni sur
 *   SW-RESTAURANT et SW-ETAGE2 : l'ACL CAMERAS n'est donc jugée par aucune ligne.
 * - PC-RECEPTION (10.20.10.21 à .254) et PC-CLIENT (10.20.32.11 à 10.20.35.254) sont en DHCP : chaque verdict vaut pour toute la plage.
 * - 198.51.100.10 est une machine quelconque d'Internet : elle n'est pas dans le projet (NAT statique vu de l'extérieur).
 * - Sans `kind` : le paquet n'est arrêté ni par une ACL, ni faute de routage, ni par un défaut, mais faute de traduction NAT.
 */
export const expected: Expected[] = [
  // Pings entre machines
  { from: 'SRV-SITE', to: 'SRV-VIDEO', protocol: 'icmp', port: null, verdict: 'pass', why: 'Même VLAN 20 sur DSW1 (Fa0/1 - 4, « switchport access vlan 20 ») : aucun routage, aucune ACL.' },
  { from: 'SRV-VIDEO', to: 'SRV-SITE', protocol: 'icmp', port: null, verdict: 'pass', why: 'Même VLAN 20 sur DSW1 (Fa0/1 - 4, « switchport access vlan 20 ») : aucun routage, aucune ACL.' },
  { from: 'SRV-SITE', to: 'PC-RECEPTION', protocol: 'icmp', port: null, verdict: 'pass', why: 'DSW1 route de vlan 20 à vlan 10 (« ip routing »), sans « ip access-group » sur ces deux SVI ; Fa0/21 laisse passer le VLAN 10.' },
  { from: 'PC-RECEPTION', to: 'SRV-SITE', protocol: 'icmp', port: null, verdict: 'pass', why: 'DSW1 route de vlan 10 à vlan 20 (« ip routing »), sans « ip access-group » sur ces deux SVI ; Fa0/21 laisse passer le VLAN 10.' },
  { from: 'SRV-VIDEO', to: 'PC-RECEPTION', protocol: 'icmp', port: null, verdict: 'pass', why: 'DSW1 route de vlan 20 à vlan 10 (« ip routing »), sans « ip access-group » sur ces deux SVI ; Fa0/21 laisse passer le VLAN 10.' },
  { from: 'PC-RECEPTION', to: 'SRV-VIDEO', protocol: 'icmp', port: null, verdict: 'pass', why: 'DSW1 route de vlan 10 à vlan 20 (« ip routing »), sans « ip access-group » sur ces deux SVI ; Fa0/21 laisse passer le VLAN 10.' },
  { from: 'SRV-SITE', to: 'PC-CLIENT', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'rule', way: 'back', at: 'DSW1', why: 'L’aller passe (aucune ACL en sortie de vlan 30) ; la réponse entre par vlan 30 et CLIENTS l’arrête : « deny ip 10.20.32.0 0.0.3.255 10.20.0.0 0.0.255.255 ».' },
  { from: 'SRV-VIDEO', to: 'PC-CLIENT', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'rule', way: 'back', at: 'DSW1', why: 'L’aller passe (aucune ACL en sortie de vlan 30) ; la réponse entre par vlan 30 et CLIENTS l’arrête : « deny ip 10.20.32.0 0.0.3.255 10.20.0.0 0.0.255.255 ».' },
  { from: 'PC-RECEPTION', to: 'PC-CLIENT', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'rule', way: 'back', at: 'DSW1', why: 'L’aller passe (aucune ACL en sortie de vlan 30) ; la réponse entre par vlan 30 et CLIENTS l’arrête : « deny ip 10.20.32.0 0.0.3.255 10.20.0.0 0.0.255.255 ».' },
  { from: 'PC-CLIENT', to: 'SRV-SITE', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'rule', way: 'out', at: 'DSW1', why: 'CLIENTS, en entrée de vlan 30 : « deny ip 10.20.32.0 0.0.3.255 10.20.0.0 0.0.255.255 ».' },
  { from: 'PC-CLIENT', to: 'SRV-VIDEO', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'rule', way: 'out', at: 'DSW1', why: 'CLIENTS, en entrée de vlan 30 : « deny ip 10.20.32.0 0.0.3.255 10.20.0.0 0.0.255.255 ».' },
  { from: 'PC-CLIENT', to: 'PC-RECEPTION', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'rule', way: 'out', at: 'DSW1', why: 'CLIENTS, en entrée de vlan 30 : « deny ip 10.20.32.0 0.0.3.255 10.20.0.0 0.0.255.255 ».' },

  // Ports vers les serveurs. Aucune ACL ne cite leurs ports : 443 est celui du NAT statique, les autres sont non prévus.
  { from: 'PC-RECEPTION', to: 'SRV-SITE', protocol: 'tcp', port: 443, verdict: 'pass', why: 'Aucun « ip access-group » sur vlan 10 ni vlan 20 de DSW1 : tous les ports passent, à l’aller et au retour.' },
  { from: 'PC-RECEPTION', to: 'SRV-SITE', protocol: 'tcp', port: 8080, verdict: 'pass', why: 'Aucun « ip access-group » sur vlan 10 ni vlan 20 de DSW1 : tous les ports passent, même non prévus.' },
  { from: 'PC-RECEPTION', to: 'SRV-VIDEO', protocol: 'tcp', port: 554, verdict: 'pass', why: 'Aucun « ip access-group » sur vlan 10 ni vlan 20 de DSW1 : tous les ports passent, même non prévus.' },
  { from: 'SRV-SITE', to: 'SRV-VIDEO', protocol: 'tcp', port: 554, verdict: 'pass', why: 'Même VLAN 20 sur DSW1 (« switchport access vlan 20 ») : aucune ACL sur le chemin.' },
  { from: 'SRV-VIDEO', to: 'SRV-SITE', protocol: 'tcp', port: 443, verdict: 'pass', why: 'Même VLAN 20 sur DSW1 (« switchport access vlan 20 ») : aucune ACL sur le chemin.' },
  { from: 'PC-CLIENT', to: 'SRV-SITE', protocol: 'tcp', port: 443, verdict: 'blocked', kind: 'rule', way: 'out', at: 'DSW1', why: 'CLIENTS, en entrée de vlan 30 : « deny ip 10.20.32.0 0.0.3.255 10.20.0.0 0.0.255.255 », avant « permit ip any any ».' },
  { from: 'PC-CLIENT', to: 'SRV-SITE', protocol: 'tcp', port: 8080, verdict: 'blocked', kind: 'rule', way: 'out', at: 'DSW1', why: 'CLIENTS, en entrée de vlan 30 : « deny ip 10.20.32.0 0.0.3.255 10.20.0.0 0.0.255.255 », avant « permit ip any any ».' },
  { from: 'PC-CLIENT', to: 'SRV-SITE', protocol: 'udp', port: 67, verdict: 'blocked', kind: 'rule', way: 'out', at: 'DSW1', why: '« permit udp … host 10.20.32.1 eq 67 » ne vise que la passerelle ; la règle suivante de CLIENTS décide : « deny ip 10.20.32.0 0.0.3.255 10.20.0.0 0.0.255.255 ».' },
  { from: 'PC-CLIENT', to: 'SRV-VIDEO', protocol: 'tcp', port: 554, verdict: 'blocked', kind: 'rule', way: 'out', at: 'DSW1', why: 'CLIENTS, en entrée de vlan 30 : « deny ip 10.20.32.0 0.0.3.255 10.20.0.0 0.0.255.255 », avant « permit ip any any ».' },
  { from: 'PC-RECEPTION', to: 'PC-CLIENT', protocol: 'tcp', port: 3389, verdict: 'blocked', kind: 'rule', way: 'back', at: 'DSW1', why: 'La réponse entre par vlan 30 et CLIENTS l’arrête : « deny ip 10.20.32.0 0.0.3.255 10.20.0.0 0.0.255.255 ».' },
  { from: 'SRV-SITE', to: 'PC-CLIENT', protocol: 'udp', port: 67, verdict: 'blocked', kind: 'rule', way: 'back', at: 'DSW1', why: 'La réponse part du port 67 mais vise 10.20.20.10, sur un port au hasard : « permit udp … host 10.20.32.1 eq 67 » ne correspond pas, « deny ip 10.20.32.0 0.0.3.255 10.20.0.0 0.0.255.255 » l’arrête.' },

  // Passerelle des clients : la seule adresse et le seul port que CLIENTS cite
  { from: 'PC-CLIENT', to: '10.20.32.1', protocol: 'udp', port: 67, verdict: 'unknown', why: 'Le plan ne promet que le ping vers un équipement. Le réseau laisse passer : CLIENTS, première règle : « permit udp 10.20.32.0 0.0.3.255 host 10.20.32.1 eq 67 » ; DSW1 répond lui-même, sans ACL en sortie de vlan 30.' },
  { from: 'PC-CLIENT', to: '10.20.32.1', protocol: 'icmp', port: null, verdict: 'blocked', kind: 'rule', way: 'out', at: 'DSW1', why: 'Un client ne peut pas joindre sa propre passerelle par ping : 10.20.32.1 est dans 10.20.0.0/16, « deny ip 10.20.32.0 0.0.3.255 10.20.0.0 0.0.255.255 ».' },

  // Vers l'extérieur
  { from: 'SRV-SITE', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'Routes par défaut de DSW1 puis de R1, traduit par « access-list 1 permit 10.20.20.0 0.0.0.255 » et « ip nat inside source list 1 … overload ».' },
  { from: 'SRV-VIDEO', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'Routes par défaut de DSW1 puis de R1, traduit par « access-list 1 permit 10.20.20.0 0.0.0.255 » et « ip nat inside source list 1 … overload ».' },
  { from: 'PC-RECEPTION', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'Routes par défaut de DSW1 puis de R1, traduit par « access-list 1 permit 10.20.10.0 0.0.0.255 » et « ip nat inside source list 1 … overload ».' },
  { from: 'PC-CLIENT', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'CLIENTS : 8.8.8.8 n’est pas dans 10.20.0.0/16, donc « permit ip any any » ; traduit par « access-list 1 permit 10.20.32.0 0.0.3.255 ».' },
  { from: 'PC-CLIENT', to: '8.8.8.8', protocol: 'tcp', port: 443, verdict: 'pass', leaves: true, why: 'CLIENTS : « permit ip any any » ; traduit par « access-list 1 permit 10.20.32.0 0.0.3.255 ».' },
  { from: 'PC-CLIENT', to: '9.9.9.9', protocol: 'udp', port: 53, verdict: 'pass', leaves: true, why: 'Son serveur DNS (« dns-server 9.9.9.9 ») : CLIENTS le laisse passer par « permit ip any any » ; traduit par « access-list 1 permit 10.20.32.0 0.0.3.255 ».' },

  // NAT statique, depuis l'extérieur
  { from: '198.51.100.10', to: '203.0.113.3', protocol: 'tcp', port: 443, verdict: 'pass', leaves: true, why: 'R1 : « ip nat inside source static tcp 10.20.20.10 443 203.0.113.3 443 », puis « ip route 10.20.20.0 255.255.255.0 10.20.0.2 » ; aucune ACL sur le chemin, la réponse est retraduite et ressort par Gi0/1.' },
  { from: '198.51.100.10', to: '203.0.113.3', protocol: 'tcp', port: 80, verdict: 'blocked', way: 'out', at: 'R1', why: 'La seule traduction statique est « tcp 10.20.20.10 443 203.0.113.3 443 » : rien pour le port 80, le paquet n’atteint pas SRV-SITE.' },

  // NAT en épingle : l'adresse publique du serveur, depuis l'intérieur
  { from: 'PC-RECEPTION', to: '203.0.113.3', protocol: 'tcp', port: 443, verdict: 'blocked', way: 'out', at: 'R1', why: '« ip nat inside source static » ne traduit la destination qu’à l’arrivée par Gi0/1 (« ip nat outside ») ; ce paquet arrive par Gi0/0 (« ip nat inside »), il n’atteint pas SRV-SITE.' },
  { from: 'PC-CLIENT', to: '203.0.113.3', protocol: 'tcp', port: 443, verdict: 'blocked', way: 'out', at: 'R1', why: 'CLIENTS le laisse passer (« permit ip any any »), mais il arrive sur R1 par Gi0/0 (« ip nat inside ») : la traduction statique ne s’applique pas à sa destination, il n’atteint pas SRV-SITE.' },
];
