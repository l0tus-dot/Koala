import type { Expected } from './types';

/*
 * Transporteur (RIP), déduit à la main de la configuration générée.
 * Les six machines sont toutes dans le tableau : SRV-DNS 10.1.150.10 et SRV-SUIVI 10.1.150.20 (VLAN 150), et en DHCP
 * PC-DIRECTION (110), PC-LILLE (210), PC-NIMES (310), PC-RENNES (410).
 * Limite : l'exemple n'a aucune machine dans les VLAN 120, 190, 220, 290, 320 et 390. L'ACL QUAIS, posée en entrée sur
 * Gi0/0/0.220 (R-LILLE) et Gi0/0/0.320 (R-NIMES), n'est donc traversée par aucune paire. C'est la seule ACL d'interface ;
 * GESTION garde seulement les lignes vty (access-class). D'où un tableau sans aucun blocage entre machines.
 */
export const expected: Expected[] = [
  // Même VLAN, même switch.
  { from: 'SRV-DNS', to: 'SRV-SUIVI', protocol: 'icmp', port: null, verdict: 'pass', why: 'DSW-LYON, Gi1/0/1 et Gi1/0/2 : « switchport access vlan 150 », même réseau 10.1.150.0/24.' },
  { from: 'SRV-SUIVI', to: 'SRV-DNS', protocol: 'icmp', port: null, verdict: 'pass', why: 'DSW-LYON, Gi1/0/2 et Gi1/0/1 : « switchport access vlan 150 », même réseau 10.1.150.0/24.' },

  // Dans Lyon : DSW-LYON route entre ses interfaces VLAN (« ip routing »).
  { from: 'SRV-DNS', to: 'PC-DIRECTION', protocol: 'icmp', port: null, verdict: 'pass', why: 'DSW-LYON, réseaux connectés : « interface vlan 150 » 10.1.150.1 et « interface vlan 110 » 10.1.110.1 ; VLAN 110 permis sur le trunk Gi1/0/17.' },
  { from: 'PC-DIRECTION', to: 'SRV-DNS', protocol: 'icmp', port: null, verdict: 'pass', why: 'DSW-LYON, réseaux connectés : « interface vlan 110 » 10.1.110.1 et « interface vlan 150 » 10.1.150.1 ; VLAN 110 permis sur le trunk Gi1/0/17.' },
  { from: 'SRV-SUIVI', to: 'PC-DIRECTION', protocol: 'icmp', port: null, verdict: 'pass', why: 'DSW-LYON, réseaux connectés : « interface vlan 150 » 10.1.150.1 et « interface vlan 110 » 10.1.110.1 ; VLAN 110 permis sur le trunk Gi1/0/17.' },
  { from: 'PC-DIRECTION', to: 'SRV-SUIVI', protocol: 'icmp', port: null, verdict: 'pass', why: 'DSW-LYON, réseaux connectés : « interface vlan 110 » 10.1.110.1 et « interface vlan 150 » 10.1.150.1 ; VLAN 110 permis sur le trunk Gi1/0/17.' },

  // Lyon et Lille : « router rip / network 10.0.0.0 » des deux côtés de la ligne 10.0.0.4/30.
  { from: 'SRV-DNS', to: 'PC-LILLE', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : DSW-LYON a 10.2.10.0/24 via 10.0.0.6 ; au retour R-LILLE a 10.1.150.0/24 via 10.0.0.5.' },
  { from: 'PC-LILLE', to: 'SRV-DNS', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-LILLE a 10.1.150.0/24 via 10.0.0.5 ; au retour DSW-LYON a 10.2.10.0/24 via 10.0.0.6.' },
  { from: 'SRV-SUIVI', to: 'PC-LILLE', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : DSW-LYON a 10.2.10.0/24 via 10.0.0.6 ; au retour R-LILLE a 10.1.150.0/24 via 10.0.0.5.' },
  { from: 'PC-LILLE', to: 'SRV-SUIVI', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-LILLE a 10.1.150.0/24 via 10.0.0.5 ; au retour DSW-LYON a 10.2.10.0/24 via 10.0.0.6.' },
  { from: 'PC-DIRECTION', to: 'PC-LILLE', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : DSW-LYON a 10.2.10.0/24 via 10.0.0.6 ; au retour R-LILLE a 10.1.110.0/24 via 10.0.0.5.' },
  { from: 'PC-LILLE', to: 'PC-DIRECTION', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-LILLE a 10.1.110.0/24 via 10.0.0.5 (annoncé malgré « passive-interface Vlan110 ») ; au retour DSW-LYON a 10.2.10.0/24 via 10.0.0.6.' },

  // Lyon et Nîmes : ligne 10.0.0.8/30.
  { from: 'SRV-DNS', to: 'PC-NIMES', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : DSW-LYON a 10.3.10.0/24 via 10.0.0.10 ; au retour R-NIMES a 10.1.150.0/24 via 10.0.0.9.' },
  { from: 'PC-NIMES', to: 'SRV-DNS', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-NIMES a 10.1.150.0/24 via 10.0.0.9 ; au retour DSW-LYON a 10.3.10.0/24 via 10.0.0.10.' },
  { from: 'SRV-SUIVI', to: 'PC-NIMES', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : DSW-LYON a 10.3.10.0/24 via 10.0.0.10 ; au retour R-NIMES a 10.1.150.0/24 via 10.0.0.9.' },
  { from: 'PC-NIMES', to: 'SRV-SUIVI', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-NIMES a 10.1.150.0/24 via 10.0.0.9 ; au retour DSW-LYON a 10.3.10.0/24 via 10.0.0.10.' },
  { from: 'PC-DIRECTION', to: 'PC-NIMES', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : DSW-LYON a 10.3.10.0/24 via 10.0.0.10 ; au retour R-NIMES a 10.1.110.0/24 via 10.0.0.9.' },
  { from: 'PC-NIMES', to: 'PC-DIRECTION', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-NIMES a 10.1.110.0/24 via 10.0.0.9 (annoncé malgré « passive-interface Vlan110 ») ; au retour DSW-LYON a 10.3.10.0/24 via 10.0.0.10.' },

  // Lyon et Rennes : ligne 10.0.0.12/30.
  { from: 'SRV-DNS', to: 'PC-RENNES', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : DSW-LYON a 10.4.10.0/24 via 10.0.0.14 ; au retour R-RENNES a 10.1.150.0/24 via 10.0.0.13.' },
  { from: 'PC-RENNES', to: 'SRV-DNS', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-RENNES a 10.1.150.0/24 via 10.0.0.13 ; au retour DSW-LYON a 10.4.10.0/24 via 10.0.0.14.' },
  { from: 'SRV-SUIVI', to: 'PC-RENNES', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : DSW-LYON a 10.4.10.0/24 via 10.0.0.14 ; au retour R-RENNES a 10.1.150.0/24 via 10.0.0.13.' },
  { from: 'PC-RENNES', to: 'SRV-SUIVI', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-RENNES a 10.1.150.0/24 via 10.0.0.13 ; au retour DSW-LYON a 10.4.10.0/24 via 10.0.0.14.' },
  { from: 'PC-DIRECTION', to: 'PC-RENNES', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : DSW-LYON a 10.4.10.0/24 via 10.0.0.14 ; au retour R-RENNES a 10.1.110.0/24 via 10.0.0.13.' },
  { from: 'PC-RENNES', to: 'PC-DIRECTION', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-RENNES a 10.1.110.0/24 via 10.0.0.13 ; au retour DSW-LYON a 10.4.10.0/24 via 10.0.0.14.' },

  // Entre agences. Lille et Nîmes passent par leur ligne directe 10.0.0.16/30 (métrique 1), pas par Lyon (métrique 2).
  { from: 'PC-LILLE', to: 'PC-NIMES', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-LILLE a 10.3.10.0/24 via 10.0.0.18, métrique 1 ; au retour R-NIMES a 10.2.10.0/24 via 10.0.0.17, métrique 1. Sans passer par Lyon.' },
  { from: 'PC-NIMES', to: 'PC-LILLE', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-NIMES a 10.2.10.0/24 via 10.0.0.17, métrique 1 ; au retour R-LILLE a 10.3.10.0/24 via 10.0.0.18, métrique 1. Sans passer par Lyon.' },
  { from: 'PC-LILLE', to: 'PC-RENNES', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-LILLE a 10.4.10.0/24 via 10.0.0.5, puis DSW-LYON via 10.0.0.14 ; au retour R-RENNES a 10.2.10.0/24 via 10.0.0.13, puis DSW-LYON via 10.0.0.6.' },
  { from: 'PC-RENNES', to: 'PC-LILLE', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-RENNES a 10.2.10.0/24 via 10.0.0.13, puis DSW-LYON via 10.0.0.6 ; au retour R-LILLE a 10.4.10.0/24 via 10.0.0.5, puis DSW-LYON via 10.0.0.14.' },
  { from: 'PC-NIMES', to: 'PC-RENNES', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-NIMES a 10.4.10.0/24 via 10.0.0.9, puis DSW-LYON via 10.0.0.14 ; au retour R-RENNES a 10.3.10.0/24 via 10.0.0.13, puis DSW-LYON via 10.0.0.10.' },
  { from: 'PC-RENNES', to: 'PC-NIMES', protocol: 'icmp', port: null, verdict: 'pass', why: 'RIP « network 10.0.0.0 » : R-RENNES a 10.3.10.0/24 via 10.0.0.13, puis DSW-LYON via 10.0.0.10 ; au retour R-NIMES a 10.4.10.0/24 via 10.0.0.9, puis DSW-LYON via 10.0.0.14.' },

  // Serveurs : les ports que QUAIS nomme (udp 53, tcp 443), et un port qu'elle ne prévoit pas. Aucune de ces machines n'est
  // sur un quai : aucun ip access-group sur leur trajet, tout passe, port prévu ou non.
  { from: 'PC-DIRECTION', to: 'SRV-DNS', protocol: 'udp', port: 53, verdict: 'pass', why: 'DSW-LYON : aucun ip access-group sur « interface vlan 110 » ni « interface vlan 150 ».' },
  { from: 'PC-LILLE', to: 'SRV-DNS', protocol: 'udp', port: 53, verdict: 'pass', why: 'R-LILLE : « ip access-group QUAIS in » est sur Gi0/0/0.220, pas sur Gi0/0/0.210 où entre ce paquet.' },
  { from: 'PC-NIMES', to: 'SRV-DNS', protocol: 'udp', port: 53, verdict: 'pass', why: 'R-NIMES : « ip access-group QUAIS in » est sur Gi0/0/0.320, pas sur Gi0/0/0.310 où entre ce paquet.' },
  { from: 'PC-RENNES', to: 'SRV-DNS', protocol: 'udp', port: 53, verdict: 'pass', why: 'R-RENNES et DSW-LYON : aucun ip access-group sur Gi0/0/0, Gi0/0/1, Gi1/0/24 ni « interface vlan 150 ».' },
  { from: 'PC-DIRECTION', to: 'SRV-DNS', protocol: 'tcp', port: 22, verdict: 'pass', why: 'Port non prévu, mais aucun ip access-group sur « interface vlan 110 » ni « interface vlan 150 » de DSW-LYON.' },
  { from: 'PC-LILLE', to: 'SRV-DNS', protocol: 'tcp', port: 22, verdict: 'pass', why: 'Port non prévu, mais « ip access-group QUAIS in » de R-LILLE est sur Gi0/0/0.220, pas sur Gi0/0/0.210.' },
  { from: 'PC-DIRECTION', to: 'SRV-SUIVI', protocol: 'tcp', port: 443, verdict: 'pass', why: 'DSW-LYON : aucun ip access-group sur « interface vlan 110 » ni « interface vlan 150 » ; le NAT statique de R-INTERNET n\'est pas sur le trajet.' },
  { from: 'PC-LILLE', to: 'SRV-SUIVI', protocol: 'tcp', port: 443, verdict: 'pass', why: 'R-LILLE : « ip access-group QUAIS in » est sur Gi0/0/0.220, pas sur Gi0/0/0.210 où entre ce paquet.' },
  { from: 'PC-NIMES', to: 'SRV-SUIVI', protocol: 'tcp', port: 443, verdict: 'pass', why: 'R-NIMES : « ip access-group QUAIS in » est sur Gi0/0/0.320, pas sur Gi0/0/0.310 où entre ce paquet.' },
  { from: 'PC-RENNES', to: 'SRV-SUIVI', protocol: 'tcp', port: 443, verdict: 'pass', why: 'R-RENNES et DSW-LYON : aucun ip access-group sur Gi0/0/0, Gi0/0/1, Gi1/0/24 ni « interface vlan 150 ».' },
  { from: 'PC-DIRECTION', to: 'SRV-SUIVI', protocol: 'tcp', port: 80, verdict: 'pass', why: 'Port non prévu, mais aucun ip access-group sur « interface vlan 110 » ni « interface vlan 150 » de DSW-LYON.' },
  { from: 'PC-LILLE', to: 'SRV-SUIVI', protocol: 'tcp', port: 80, verdict: 'pass', why: 'Port non prévu, mais « ip access-group QUAIS in » de R-LILLE est sur Gi0/0/0.220, pas sur Gi0/0/0.210.' },

  // Vers Internet : route par défaut apprise par RIP (« default-information originate »), PAT sur R-INTERNET Gi0/1 (outside).
  { from: 'SRV-DNS', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R-INTERNET : « ip route 0.0.0.0 0.0.0.0 203.0.113.9 » ; source traduite, « access-list 1 permit 10.1.150.0 0.0.0.255 ».' },
  { from: 'SRV-SUIVI', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R-INTERNET : le NAT statique ne vise que tcp 443, un ping suit donc « access-list 1 permit 10.1.150.0 0.0.0.255 » (PAT).' },
  { from: 'PC-DIRECTION', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R-INTERNET : « ip route 0.0.0.0 0.0.0.0 203.0.113.9 » ; source traduite, « access-list 1 permit 10.1.110.0 0.0.0.255 ».' },
  { from: 'PC-LILLE', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R-LILLE suit 0.0.0.0/0 (RIP) via 10.0.0.5. R-INTERNET : source traduite, « access-list 1 permit 10.2.10.0 0.0.0.255 ».' },
  { from: 'PC-NIMES', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R-NIMES suit 0.0.0.0/0 (RIP) via 10.0.0.9. R-INTERNET : source traduite, « access-list 1 permit 10.3.10.0 0.0.0.255 ».' },
  { from: 'PC-RENNES', to: '8.8.8.8', protocol: 'icmp', port: null, verdict: 'pass', leaves: true, why: 'R-RENNES suit 0.0.0.0/0 (RIP) via 10.0.0.13. R-INTERNET : source traduite, « access-list 1 permit 10.4.10.0 0.0.0.255 ».' },

  // NAT en épingle : depuis l'intérieur, l'adresse publique du serveur ne marche pas (même constat dans PT-CHECK.md, ligne 313).
  // Pas de « kind » : ni une ACL, ni un réseau isolé, ni un défaut de la configuration.
  { from: 'PC-DIRECTION', to: '203.0.113.11', protocol: 'tcp', port: 443, verdict: 'blocked', way: 'out', at: 'R-INTERNET', why: '« ip nat inside source static tcp 10.1.150.20 443 203.0.113.11 443 » ne traduit la destination que pour un paquet entré par Gi0/1 (outside) ; celui-ci entre par Gi0/0 (inside).' },
];

/**
 * NAT statique, vu d'Internet. À part, car le départ est une adresse IP et non une machine du projet.
 * On suppose que le fournisseur amène bien 203.0.113.11 jusqu'à R-INTERNET (même /29 que Gi0/1).
 */
export const fromOutside: Expected[] = [
  { from: '8.8.8.8', to: '203.0.113.11', protocol: 'tcp', port: 443, verdict: 'pass', leaves: true, why: 'R-INTERNET : « ip nat inside source static tcp 10.1.150.20 443 203.0.113.11 443 », puis 10.1.150.0/24 (RIP) via 10.0.0.2 ; la réponse suit la route par défaut et reprend l\'adresse publique.' },
  { from: '8.8.8.8', to: '203.0.113.11', protocol: 'tcp', port: 80, verdict: 'blocked', way: 'out', at: 'R-INTERNET', why: 'Le seul NAT statique est « tcp 10.1.150.20 443 203.0.113.11 443 » : rien pour le port 80, le paquet n\'atteint jamais SRV-SUIVI.' },
];

/** Une ligne de la table de routage. `via` : prochains sauts, plusieurs s'ils sont à égalité, aucun pour un réseau connecté. */
export type Route = { net: string; origin: 'C' | 'S' | 'R'; via: string[]; metric: number };

/**
 * Tables une fois RIP stabilisé, sans les routes « L » (/32) de l'IOS. Métrique RIP telle que « show ip route » l'affiche :
 * 1 pour un réseau connecté au voisin. 203.0.113.8/29 n'est annoncé nulle part : « network 10.0.0.0 » ne le couvre pas.
 * R-INTERNET garde sa route par défaut statique (distance 1) ; les autres l'apprennent par « default-information originate ».
 */
export const routes: Record<string, Route[]> = {
  'R-INTERNET': [
    { net: '10.0.0.0/30', origin: 'C', via: [], metric: 0 },
    { net: '203.0.113.8/29', origin: 'C', via: [], metric: 0 },
    { net: '0.0.0.0/0', origin: 'S', via: ['203.0.113.9'], metric: 0 },
    { net: '10.0.0.4/30', origin: 'R', via: ['10.0.0.2'], metric: 1 },
    { net: '10.0.0.8/30', origin: 'R', via: ['10.0.0.2'], metric: 1 },
    { net: '10.0.0.12/30', origin: 'R', via: ['10.0.0.2'], metric: 1 },
    { net: '10.0.0.16/30', origin: 'R', via: ['10.0.0.2'], metric: 2 },
    { net: '10.1.110.0/24', origin: 'R', via: ['10.0.0.2'], metric: 1 },
    { net: '10.1.120.0/24', origin: 'R', via: ['10.0.0.2'], metric: 1 },
    { net: '10.1.150.0/24', origin: 'R', via: ['10.0.0.2'], metric: 1 },
    { net: '10.1.190.0/24', origin: 'R', via: ['10.0.0.2'], metric: 1 },
    { net: '10.2.10.0/24', origin: 'R', via: ['10.0.0.2'], metric: 2 },
    { net: '10.2.20.0/24', origin: 'R', via: ['10.0.0.2'], metric: 2 },
    { net: '10.2.90.0/24', origin: 'R', via: ['10.0.0.2'], metric: 2 },
    { net: '10.3.10.0/24', origin: 'R', via: ['10.0.0.2'], metric: 2 },
    { net: '10.3.20.0/24', origin: 'R', via: ['10.0.0.2'], metric: 2 },
    { net: '10.3.90.0/24', origin: 'R', via: ['10.0.0.2'], metric: 2 },
    { net: '10.4.10.0/24', origin: 'R', via: ['10.0.0.2'], metric: 2 },
  ],
  'DSW-LYON': [
    { net: '10.0.0.0/30', origin: 'C', via: [], metric: 0 },
    { net: '10.0.0.4/30', origin: 'C', via: [], metric: 0 },
    { net: '10.0.0.8/30', origin: 'C', via: [], metric: 0 },
    { net: '10.0.0.12/30', origin: 'C', via: [], metric: 0 },
    { net: '10.1.110.0/24', origin: 'C', via: [], metric: 0 },
    { net: '10.1.120.0/24', origin: 'C', via: [], metric: 0 },
    { net: '10.1.150.0/24', origin: 'C', via: [], metric: 0 },
    { net: '10.1.190.0/24', origin: 'C', via: [], metric: 0 },
    { net: '0.0.0.0/0', origin: 'R', via: ['10.0.0.1'], metric: 1 },
    // Égalité : la ligne Lille-Nîmes est connectée aux deux dépôts.
    { net: '10.0.0.16/30', origin: 'R', via: ['10.0.0.6', '10.0.0.10'], metric: 1 },
    { net: '10.2.10.0/24', origin: 'R', via: ['10.0.0.6'], metric: 1 },
    { net: '10.2.20.0/24', origin: 'R', via: ['10.0.0.6'], metric: 1 },
    { net: '10.2.90.0/24', origin: 'R', via: ['10.0.0.6'], metric: 1 },
    { net: '10.3.10.0/24', origin: 'R', via: ['10.0.0.10'], metric: 1 },
    { net: '10.3.20.0/24', origin: 'R', via: ['10.0.0.10'], metric: 1 },
    { net: '10.3.90.0/24', origin: 'R', via: ['10.0.0.10'], metric: 1 },
    { net: '10.4.10.0/24', origin: 'R', via: ['10.0.0.14'], metric: 1 },
  ],
  'R-LILLE': [
    { net: '10.0.0.4/30', origin: 'C', via: [], metric: 0 },
    { net: '10.0.0.16/30', origin: 'C', via: [], metric: 0 },
    { net: '10.2.10.0/24', origin: 'C', via: [], metric: 0 },
    { net: '10.2.20.0/24', origin: 'C', via: [], metric: 0 },
    { net: '10.2.90.0/24', origin: 'C', via: [], metric: 0 },
    { net: '0.0.0.0/0', origin: 'R', via: ['10.0.0.5'], metric: 2 },
    { net: '10.0.0.0/30', origin: 'R', via: ['10.0.0.5'], metric: 1 },
    // Égalité : la ligne Lyon-Nîmes est connectée à DSW-LYON et à R-NIMES.
    { net: '10.0.0.8/30', origin: 'R', via: ['10.0.0.5', '10.0.0.18'], metric: 1 },
    { net: '10.0.0.12/30', origin: 'R', via: ['10.0.0.5'], metric: 1 },
    { net: '10.1.110.0/24', origin: 'R', via: ['10.0.0.5'], metric: 1 },
    { net: '10.1.120.0/24', origin: 'R', via: ['10.0.0.5'], metric: 1 },
    { net: '10.1.150.0/24', origin: 'R', via: ['10.0.0.5'], metric: 1 },
    { net: '10.1.190.0/24', origin: 'R', via: ['10.0.0.5'], metric: 1 },
    { net: '10.3.10.0/24', origin: 'R', via: ['10.0.0.18'], metric: 1 },
    { net: '10.3.20.0/24', origin: 'R', via: ['10.0.0.18'], metric: 1 },
    { net: '10.3.90.0/24', origin: 'R', via: ['10.0.0.18'], metric: 1 },
    { net: '10.4.10.0/24', origin: 'R', via: ['10.0.0.5'], metric: 2 },
  ],
  'R-NIMES': [
    { net: '10.0.0.8/30', origin: 'C', via: [], metric: 0 },
    { net: '10.0.0.16/30', origin: 'C', via: [], metric: 0 },
    { net: '10.3.10.0/24', origin: 'C', via: [], metric: 0 },
    { net: '10.3.20.0/24', origin: 'C', via: [], metric: 0 },
    { net: '10.3.90.0/24', origin: 'C', via: [], metric: 0 },
    { net: '0.0.0.0/0', origin: 'R', via: ['10.0.0.9'], metric: 2 },
    { net: '10.0.0.0/30', origin: 'R', via: ['10.0.0.9'], metric: 1 },
    // Égalité : la ligne Lyon-Lille est connectée à DSW-LYON et à R-LILLE.
    { net: '10.0.0.4/30', origin: 'R', via: ['10.0.0.9', '10.0.0.17'], metric: 1 },
    { net: '10.0.0.12/30', origin: 'R', via: ['10.0.0.9'], metric: 1 },
    { net: '10.1.110.0/24', origin: 'R', via: ['10.0.0.9'], metric: 1 },
    { net: '10.1.120.0/24', origin: 'R', via: ['10.0.0.9'], metric: 1 },
    { net: '10.1.150.0/24', origin: 'R', via: ['10.0.0.9'], metric: 1 },
    { net: '10.1.190.0/24', origin: 'R', via: ['10.0.0.9'], metric: 1 },
    { net: '10.2.10.0/24', origin: 'R', via: ['10.0.0.17'], metric: 1 },
    { net: '10.2.20.0/24', origin: 'R', via: ['10.0.0.17'], metric: 1 },
    { net: '10.2.90.0/24', origin: 'R', via: ['10.0.0.17'], metric: 1 },
    { net: '10.4.10.0/24', origin: 'R', via: ['10.0.0.9'], metric: 2 },
  ],
  'R-RENNES': [
    { net: '10.0.0.12/30', origin: 'C', via: [], metric: 0 },
    { net: '10.4.10.0/24', origin: 'C', via: [], metric: 0 },
    { net: '0.0.0.0/0', origin: 'R', via: ['10.0.0.13'], metric: 2 },
    { net: '10.0.0.0/30', origin: 'R', via: ['10.0.0.13'], metric: 1 },
    { net: '10.0.0.4/30', origin: 'R', via: ['10.0.0.13'], metric: 1 },
    { net: '10.0.0.8/30', origin: 'R', via: ['10.0.0.13'], metric: 1 },
    { net: '10.0.0.16/30', origin: 'R', via: ['10.0.0.13'], metric: 2 },
    { net: '10.1.110.0/24', origin: 'R', via: ['10.0.0.13'], metric: 1 },
    { net: '10.1.120.0/24', origin: 'R', via: ['10.0.0.13'], metric: 1 },
    { net: '10.1.150.0/24', origin: 'R', via: ['10.0.0.13'], metric: 1 },
    { net: '10.1.190.0/24', origin: 'R', via: ['10.0.0.13'], metric: 1 },
    { net: '10.2.10.0/24', origin: 'R', via: ['10.0.0.13'], metric: 2 },
    { net: '10.2.20.0/24', origin: 'R', via: ['10.0.0.13'], metric: 2 },
    { net: '10.2.90.0/24', origin: 'R', via: ['10.0.0.13'], metric: 2 },
    { net: '10.3.10.0/24', origin: 'R', via: ['10.0.0.13'], metric: 2 },
    { net: '10.3.20.0/24', origin: 'R', via: ['10.0.0.13'], metric: 2 },
    { net: '10.3.90.0/24', origin: 'R', via: ['10.0.0.13'], metric: 2 },
  ],
};

/**
 * Un câble coupé seul, une fois RIP de nouveau stabilisé. Chaque paire vaut dans les deux sens ; celles qui ne sont pas
 * citées passent comme avant. `path` : équipements qui routent, de la première machine vers la seconde (le retour prend le
 * même chemin à l'envers). `exit…` : la même chose pour un ping vers 8.8.8.8 ; `at` : l'équipement qui n'a plus de route.
 */
export type Cut = {
  cable: [device: string, iface: string, device: string, iface: string];
  lost: [string, string][];
  rerouted: { pair: [string, string]; path: string[] }[];
  exitLost: { from: string; at: string }[];
  exitRerouted: { from: string; path: string[] }[];
  why: string;
};

export const cuts: Cut[] = [
  {
    cable: ['R-INTERNET', 'Gi0/0', 'DSW-LYON', 'Gi1/0/21'],
    lost: [],
    rerouted: [],
    exitLost: [
      { from: 'SRV-DNS', at: 'DSW-LYON' },
      { from: 'SRV-SUIVI', at: 'DSW-LYON' },
      { from: 'PC-DIRECTION', at: 'DSW-LYON' },
      { from: 'PC-LILLE', at: 'R-LILLE' },
      { from: 'PC-NIMES', at: 'R-NIMES' },
      { from: 'PC-RENNES', at: 'R-RENNES' },
    ],
    exitRerouted: [],
    why: 'Seul R-INTERNET émet la route par défaut (« default-information originate ») : elle disparaît partout. Les sites se parlent toujours. Le NAT statique vers SRV-SUIVI ne marche plus non plus.',
  },
  {
    cable: ['DSW-LYON', 'Gi1/0/22', 'R-LILLE', 'Gi0/0/1'],
    lost: [],
    rerouted: [
      { pair: ['PC-LILLE', 'SRV-DNS'], path: ['R-LILLE', 'R-NIMES', 'DSW-LYON'] },
      { pair: ['PC-LILLE', 'SRV-SUIVI'], path: ['R-LILLE', 'R-NIMES', 'DSW-LYON'] },
      { pair: ['PC-LILLE', 'PC-DIRECTION'], path: ['R-LILLE', 'R-NIMES', 'DSW-LYON'] },
      { pair: ['PC-LILLE', 'PC-RENNES'], path: ['R-LILLE', 'R-NIMES', 'DSW-LYON', 'R-RENNES'] },
    ],
    exitLost: [],
    exitRerouted: [{ from: 'PC-LILLE', path: ['R-LILLE', 'R-NIMES', 'DSW-LYON', 'R-INTERNET'] }],
    why: 'R-LILLE apprend Lyon par 10.0.0.18 (R-NIMES, métrique 2) et DSW-LYON apprend 10.2.10.0/24 par 10.0.0.10 (métrique 2) : « network 10.0.0.0 » couvre aussi la ligne Lille-Nîmes.',
  },
  {
    cable: ['DSW-LYON', 'Gi1/0/23', 'R-NIMES', 'Gi0/0/1'],
    lost: [],
    rerouted: [
      { pair: ['PC-NIMES', 'SRV-DNS'], path: ['R-NIMES', 'R-LILLE', 'DSW-LYON'] },
      { pair: ['PC-NIMES', 'SRV-SUIVI'], path: ['R-NIMES', 'R-LILLE', 'DSW-LYON'] },
      { pair: ['PC-NIMES', 'PC-DIRECTION'], path: ['R-NIMES', 'R-LILLE', 'DSW-LYON'] },
      { pair: ['PC-NIMES', 'PC-RENNES'], path: ['R-NIMES', 'R-LILLE', 'DSW-LYON', 'R-RENNES'] },
    ],
    exitLost: [],
    exitRerouted: [{ from: 'PC-NIMES', path: ['R-NIMES', 'R-LILLE', 'DSW-LYON', 'R-INTERNET'] }],
    why: 'R-NIMES apprend Lyon par 10.0.0.17 (R-LILLE, métrique 2) et DSW-LYON apprend 10.3.10.0/24 par 10.0.0.6 (métrique 2) : « network 10.0.0.0 » couvre aussi la ligne Lille-Nîmes.',
  },
  {
    // Piège : vers PC-RENNES, DSW-LYON n'a plus 10.4.10.0/24 mais garde 0.0.0.0/0. Le paquet part vers R-INTERNET, qui
    // l'envoie au fournisseur par Gi0/1. Il « sort du réseau », mais n'arrive pas : la paire est bien perdue.
    cable: ['DSW-LYON', 'Gi1/0/24', 'R-RENNES', 'Gi0/0/1'],
    lost: [
      ['PC-RENNES', 'SRV-DNS'],
      ['PC-RENNES', 'SRV-SUIVI'],
      ['PC-RENNES', 'PC-DIRECTION'],
      ['PC-RENNES', 'PC-LILLE'],
      ['PC-RENNES', 'PC-NIMES'],
    ],
    rerouted: [],
    exitLost: [{ from: 'PC-RENNES', at: 'R-RENNES' }],
    exitRerouted: [],
    why: 'C\'est la seule ligne de Rennes : R-RENNES ne garde que 10.4.10.0/24, son réseau connecté, et n\'a plus aucune route RIP.',
  },
  {
    cable: ['R-LILLE', 'Gi0/0/2', 'R-NIMES', 'Gi0/0/2'],
    lost: [],
    rerouted: [{ pair: ['PC-LILLE', 'PC-NIMES'], path: ['R-LILLE', 'DSW-LYON', 'R-NIMES'] }],
    exitLost: [],
    exitRerouted: [],
    why: 'R-LILLE apprend 10.3.10.0/24 par 10.0.0.5 (métrique 2) et R-NIMES apprend 10.2.10.0/24 par 10.0.0.9 (métrique 2) : le trajet passe par Lyon.',
  },
];
