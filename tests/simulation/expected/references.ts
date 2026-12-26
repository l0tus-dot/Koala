/* Essais réellement faits dans Packet Tracer 9.0.1 (06/12/2026), relevés dans tests/reference/PT-CHECK.md.
   `real` ne contient que des essais cochés [x], avec leur résultat, sur la configuration de référence non modifiée.
   Seuls le verdict et `result` sont constatés ; `kind`, `way`, `at` et `why` sont déduits de la configuration.
   Les essais du TP du lycée (lignes 16 et 777) n'y sont pas : ce TP n'a pas de projet dans tests/reference. */
import type { Host } from '../../../src/model/types';
import type { Expected } from './types';

export type Real = Expected & {
  /** Ligne de PT-CHECK.md. */
  line: number;
  /** Résultat constaté. */
  result: string;
};

export type Skipped = { line: number; test: string; reason: string };

export type Reference = {
  /** Fichier de tests/reference. */
  project: string;
  /** Machines à ajouter au projet, câblées comme dans PT-CHECK.md. */
  hosts: Host[];
  real: Real[];
  skipped: Skipped[];
};

const dhcp = (name: string, deviceId: string, iface: string): Host =>
  ({ id: `ref-${name}`, name, kind: 'pc', link: { deviceId, iface }, dhcp: true, ip: '', dns: '' });
const fixed = (name: string, deviceId: string, iface: string, ip: string, kind: Host['kind'] = 'pc'): Host =>
  ({ id: `ref-${name}`, name, kind, link: { deviceId, iface }, dhcp: false, ip, dns: '' });

const noIsp = "le FAI et l'adresse 8.8.8.8 ne sont pas dans le projet ; il manquerait le routeur ISP (203.0.113.1, Loopback0 8.8.8.8)";
const fromIsp = "lancé depuis le routeur ISP, absent du projet ; il manquerait ce routeur et sa table de routage, sans route vers les réseaux privés";
const lease = "attribution d'adresse, pas un paquet entre deux machines";
const prompt = 'non coché : invite Password: vue, session non ouverte';
const todo = 'non coché : essai pas encore fait';
const modified = 'configuration modifiée à la main pour cet essai, différente du projet';

export const references: Reference[] = [
  {
    project: 'roas.project.json',
    // PC2 était sur Fa0/12 pendant l'essai (ligne 115), pas sur Fa0/11 comme dans la topologie.
    hosts: [dhcp('PC1', 'roas-sw1', 'Fa0/1'), dhcp('PC2', 'roas-sw1', 'Fa0/12')],
    real: [
      {
        line: 116, result: '3/4, TTL 127', from: 'PC2', to: 'PC1', protocol: 'icmp', port: null, verdict: 'pass',
        why: 'R1 route entre ses sous-interfaces Gi0/0.20 (192.168.1.129/26) et Gi0/0.10 (192.168.1.1/25), sans ACL.',
      },
    ],
    skipped: [
      { line: 114, test: 'DHCP de PC1', reason: `${lease} (constaté : 192.168.1.11/25)` },
      { line: 115, test: 'DHCP de PC2', reason: `${lease} (constaté : 192.168.1.139/26)` },
      { line: 116, test: 'Ping PC1 vers PC2', reason: "sens écrit dans la consigne, mais l'essai a été fait de PC2 vers PC1" },
      { line: 117, test: 'SSH PC1 vers R1 (192.168.1.1)', reason: prompt },
      { line: 118, test: 'SSH PC2 vers SW1 (192.168.1.2)', reason: todo },
      { line: 119, test: 'Telnet PC1 vers R1 (192.168.1.1)', reason: "ambigu : « Open » puis fermeture par R1. Le paquet arrive ; c'est la ligne VTY (transport input ssh) qui refuse la session, pas le réseau" },
    ],
  },
  {
    project: 'switch-seul.project.json',
    hosts: [
      fixed('PC1', 'seul-sw1', 'Fa0/1', '192.168.10.10'),
      fixed('PC2', 'seul-sw1', 'Fa0/11', '192.168.20.10'),
      fixed('PC-Admin', 'seul-sw1', 'Fa0/24', '192.168.99.10'),
    ],
    real: [
      {
        line: 138, result: '3/4', from: 'PC-Admin', to: '192.168.99.2', protocol: 'icmp', port: null, verdict: 'pass',
        why: 'Même VLAN 99 : PC-Admin est sur Fa0/24 (switchport access vlan 99) et SW1 porte 192.168.99.2/24 sur interface vlan 99.',
      },
    ],
    skipped: [
      { line: 139, test: 'Telnet PC-Admin vers SW1 (192.168.99.2)', reason: prompt },
      { line: 140, test: 'Isolation : ping PC1 vers PC2', reason: `${todo} ; l'échec est attendu, pas constaté` },
    ],
  },
  {
    project: 'routeur-routes.project.json',
    hosts: [
      fixed('PC1', 'routes-r1', 'Gi0/0', '192.168.10.10'),
      fixed('PC2', 'routes-r2', 'Gi0/0', '192.168.20.10'),
    ],
    real: [
      {
        line: 191, result: '2/4, TTL 126', from: 'PC1', to: 'PC2', protocol: 'icmp', port: null, verdict: 'pass',
        why: 'Aller par R1 (ip route 192.168.20.0 255.255.255.0 10.0.0.2), retour par R2 (ip route 192.168.10.0 255.255.255.0 10.0.0.1).',
      },
    ],
    skipped: [{ line: 192, test: 'Telnet PC1 vers R1 (192.168.10.1)', reason: prompt }],
  },
  {
    project: 'switch-trunk-defaut.project.json',
    hosts: [
      fixed('PC1', 'defaut-sw1', 'Fa0/1', '192.168.10.10'),
      fixed('PC2', 'defaut-sw1', 'Fa0/11', '192.168.20.10'),
    ],
    real: [
      {
        line: 218, result: '3/4', from: 'PC1', to: '192.168.10.2', protocol: 'icmp', port: null, verdict: 'pass',
        why: 'Même VLAN 10 : PC1 est sur Fa0/1 (switchport access vlan 10) et SW1 porte 192.168.10.2/24 sur interface vlan 10.',
      },
    ],
    skipped: [{ line: 219, test: 'Telnet PC1 vers SW1 (192.168.10.2)', reason: prompt }],
  },
  {
    project: 'nat.project.json',
    hosts: [
      dhcp('PC1', 'nat-sw1', 'Fa0/1'),
      dhcp('PC2', 'nat-sw1', 'Fa0/11'),
      fixed('SRV', 'nat-sw1', 'Fa0/10', '192.168.10.200', 'server'),
    ],
    real: [
      {
        line: 311, result: '3/4, TTL 127', from: 'PC2', to: 'PC1', protocol: 'icmp', port: null, verdict: 'pass',
        why: 'R1 route entre Gi0/0.20 et Gi0/0.10, toutes deux ip nat inside : aucune traduction, aucune ACL de filtrage.',
      },
    ],
    skipped: [
      { line: 305, test: 'DHCP de PC1 et PC2', reason: `${lease} (constaté : 192.168.10.11 et 192.168.20.11)` },
      { line: 306, test: 'Ping PC1 vers 8.8.8.8', reason: `${todo} ; de plus, ${noIsp}` },
      { line: 307, test: 'Ping PC2 vers 8.8.8.8', reason: `${noIsp} (constaté : réussi, 3/4, TTL 254)` },
      { line: 308, test: 'Ping ISP vers 192.168.10.11', reason: `${fromIsp} (constaté : échec, 0/5)` },
      { line: 309, test: 'Page web PC-EXT vers http://203.0.113.2', reason: 'PC-EXT (198.51.100.10) est branché sur le routeur ISP, absent du projet ; il manquerait les deux (constaté : page affichée, NAT statique vers 192.168.10.200:80)' },
      { line: 310, test: 'Telnet ISP vers 203.0.113.2 port 80', reason: `${todo} ; ${fromIsp}` },
      { line: 311, test: 'Ping PC1 vers PC2', reason: "sens écrit dans la consigne, mais l'essai a été fait de PC2 vers PC1" },
      { line: 313, test: "Page web d'un PC du LAN vers http://203.0.113.2", reason: 'note théorique (pas de NAT en épingle), aucun essai relevé' },
    ],
  },
  {
    project: 'acl.project.json',
    hosts: [
      fixed('SRV', 'acl-sw1', 'Fa0/10', '192.168.10.200', 'server'),
      dhcp('PC-ADMIN', 'acl-sw1', 'Fa0/1'),
      dhcp('PC-ELEVE', 'acl-sw1', 'Fa0/11'),
    ],
    real: [
      {
        line: 370, result: 'page du serveur affichée (HTTP)', from: 'PC-ELEVE', to: 'SRV', protocol: 'tcp', port: 80, verdict: 'pass',
        why: 'Entrée de Gi0/0.20 : access-list 110 permit tcp 192.168.20.0 0.0.0.255 host 192.168.10.200 eq 80. Aucune ACL au retour.',
      },
      {
        line: 371, result: 'page du serveur affichée (HTTPS)', from: 'PC-ELEVE', to: 'SRV', protocol: 'tcp', port: 443, verdict: 'pass',
        why: 'Entrée de Gi0/0.20 : access-list 110 permit tcp 192.168.20.0 0.0.0.255 host 192.168.10.200 eq 443. Aucune ACL au retour.',
      },
      {
        line: 372, result: '0/4, « Destination host unreachable » de 192.168.20.1', from: 'PC-ELEVE', to: 'PC-ADMIN', protocol: 'icmp', port: null,
        verdict: 'blocked', kind: 'rule', way: 'out', at: 'R1',
        why: 'La demande entre par Gi0/0.20 : access-list 110 deny ip 192.168.20.0 0.0.0.255 192.168.10.0 0.0.0.255.',
      },
      {
        line: 373, result: '0/4, « Destination host unreachable » de 192.168.20.1', from: 'PC-ELEVE', to: 'SRV', protocol: 'icmp', port: null,
        verdict: 'blocked', kind: 'rule', way: 'out', at: 'R1',
        why: "Les deux permit ne valent que pour TCP 80 et 443 ; le ping tombe sur access-list 110 deny ip 192.168.20.0 0.0.0.255 192.168.10.0 0.0.0.255.",
      },
      {
        line: 374, result: '0/4, délai dépassé', from: 'PC-ADMIN', to: 'PC-ELEVE', protocol: 'icmp', port: null,
        verdict: 'blocked', kind: 'rule', way: 'back', at: 'R1',
        why: "La demande passe (aucune ACL sur son chemin) ; la réponse entre par Gi0/0.20 et tombe sur access-list 110 deny ip 192.168.20.0 0.0.0.255 192.168.10.0 0.0.0.255.",
      },
    ],
    skipped: [
      { line: 369, test: 'DHCP de PC-ADMIN et PC-ELEVE', reason: `${lease} (constaté : 192.168.10.11 et 192.168.20.11)` },
      { line: 375, test: 'SSH PC-ADMIN vers R1 (192.168.10.1), puis SW1 (192.168.10.2)', reason: 'non coché : invite Password: de R1 vue, SW1 pas essayé' },
      { line: 376, test: 'SSH PC-ELEVE vers R1 (192.168.20.1)', reason: todo },
      { line: 377, test: 'SSH PC-ELEVE vers SW1 (192.168.10.2)', reason: todo },
      { line: 378, test: "SSH PC-ELEVE vers SW1, ACL 110 retirée de l'interface", reason: `${todo} ; ${modified}` },
    ],
  },
  {
    project: 'l3.project.json',
    hosts: [dhcp('PC1', 'l3-sw1', 'Fa0/1'), dhcp('PC2', 'l3-sw1', 'Fa0/11')],
    real: [
      {
        // Départ : l'équipement SW1 du projet, pas une machine de `hosts`.
        line: 440, result: '4/5', from: 'SW1', to: '192.168.10.254', protocol: 'icmp', port: null, verdict: 'pass',
        why: 'Même VLAN 10 : interface vlan 10 de SW1 (192.168.10.2/24) et de DSW1 (192.168.10.254/24), reliées par le trunk qui autorise les VLANs 10,20,99.',
      },
      {
        line: 452, result: '3/4, TTL 127', from: 'PC2', to: 'PC1', protocol: 'icmp', port: null, verdict: 'pass',
        why: 'DSW1 route (ip routing) entre interface vlan 20 (192.168.20.254) et interface vlan 10 (192.168.10.254), sans ACL.',
      },
      {
        line: 476, result: '4/4', from: 'PC1', to: 'PC2', protocol: 'icmp', port: null, verdict: 'pass',
        why: "Essai fait après retrait de l'ACL d'essai (no ip access-group 111 out) : aucune ACL appliquée, comme dans le projet ; DSW1 route entre ses SVI.",
      },
    ],
    skipped: [
      { line: 450, test: 'DHCP de PC2', reason: `${lease} (constaté : 192.168.20.11)` },
      { line: 451, test: 'DHCP de PC1', reason: `${lease} (constaté : 192.168.10.11)` },
      { line: 453, test: 'tracert PC2 vers PC1', reason: 'relevé de chemin, ni ping ni page web (constaté : 192.168.20.254, puis PC1)' },
      { line: 454, test: 'Ping PC1 et PC2 vers 8.8.8.8', reason: `${noIsp} (constaté : réussis, PC1 4/4, PC2 2/4, TTL 253)` },
      { line: 455, test: 'tracert PC2 vers 8.8.8.8', reason: `relevé de chemin ; ${noIsp} (constaté : 192.168.20.254, 10.0.0.1, 8.8.8.8)` },
      { line: 456, test: 'SSH PC1 vers DSW1 (192.168.10.254), puis SW1 (192.168.10.2)', reason: `${prompt} (sur les deux)` },
      { line: 473, test: 'ACL 110 en entrée de la SVI 20 : PC2 vers PC1, PC2 vers 8.8.8.8, PC1 vers PC2', reason: `${modified} ; il manquerait l'ACL 110 (deny icmp du VLAN 20 vers le VLAN 10, permit ip any any) en in sur Vlan20 de DSW1 (constaté : 0/4 « Destination host unreachable » de 192.168.20.254 ; 4/4 ; 0/4 délai dépassé, réponse refusée)` },
      { line: 475, test: 'ACL 110 en sortie de la SVI 20 : PC2 vers PC1', reason: `${modified} ; il manquerait l'ACL 110 en out sur Vlan20 de DSW1 (constaté : 4/4)` },
      { line: 475, test: 'ACL 111 en sortie de la SVI 20 : PC1 vers PC2', reason: `${modified} ; il manquerait l'ACL 111 (deny icmp du VLAN 10 vers le VLAN 20, permit ip any any) en out sur Vlan20 de DSW1 (constaté : 0/4, « Destination host unreachable » de 192.168.10.254)` },
      { line: 497, test: 'DHCP de PC2 par le relais de DSW1', reason: `${lease} ; ${modified}` },
    ],
  },
  {
    project: 'rip.project.json',
    hosts: [
      fixed('PC1', 'rip-dsw1', 'Fa0/1', '172.16.10.10'),
      fixed('PC2', 'rip-dsw1', 'Fa0/11', '172.16.20.10'),
      fixed('PC3', 'rip-r2', 'Gi0/1', '172.16.30.10'),
    ],
    real: [
      {
        line: 578, result: '3/4, TTL 127', from: 'PC1', to: 'PC2', protocol: 'icmp', port: null, verdict: 'pass',
        why: 'DSW1 route (ip routing) entre interface vlan 10 (172.16.10.254) et interface vlan 20 (172.16.20.254), sans ACL.',
      },
      {
        line: 579, result: '4/4, TTL 125', from: 'PC3', to: 'PC1', protocol: 'icmp', port: null, verdict: 'pass',
        why: 'Routes apprises en RIPv2 (network 10.0.0.0 et 172.16.0.0, no auto-summary) : 172.16.10.0/24 par R1 puis DSW1, retour 172.16.30.0/24 par R1 puis R2.',
      },
      {
        line: 579, result: '4/4, TTL 125', from: 'PC3', to: 'PC2', protocol: 'icmp', port: null, verdict: 'pass',
        why: 'Routes apprises en RIPv2 (network 10.0.0.0 et 172.16.0.0, no auto-summary) : 172.16.20.0/24 par R1 puis DSW1, retour 172.16.30.0/24 par R1 puis R2.',
      },
      {
        line: 623, result: '4/4', from: 'PC3', to: 'PC1', protocol: 'icmp', port: null, verdict: 'pass',
        why: 'Même essai que ligne 579, refait après le retour à la référence (no auto-summary) : les trois routes /24 sont revenues sur R1.',
      },
    ],
    skipped: [
      { line: 580, test: 'tracert PC3 vers PC1', reason: 'relevé de chemin, ni ping ni page web (constaté : 172.16.30.1, 10.0.0.1, 10.0.0.6, puis PC1)' },
      { line: 581, test: 'Ping PC1, PC2 et PC3 vers 8.8.8.8', reason: `${noIsp} (constaté : réussis, 3/4, 4/4 et 4/4)` },
      { line: 583, test: 'Ping ISP vers 172.16.30.10', reason: `${fromIsp} (constaté : échec, 0/5)` },
      { line: 608, test: 'Avec auto-summary : PC3 vers PC1, PC3 vers PC2, PC1 vers 8.8.8.8', reason: `${modified} ; résultat dû en partie à d'anciennes routes /24 encore en table (constaté : 4/4 à chaque fois)` },
    ],
  },
  {
    project: 'sans-mots-de-passe.project.json',
    hosts: [dhcp('PC1', 'smp-sw1', 'Fa0/1')],
    real: [],
    skipped: [
      { line: 829, test: 'DHCP de PC1', reason: todo },
      { line: 830, test: 'Ping PC1 vers R1 (192.168.10.1) et SW1 (192.168.10.2)', reason: todo },
      { line: 831, test: 'Telnet PC1 vers SW1 (192.168.10.2)', reason: todo },
      { line: 832, test: 'SSH PC1 vers R1 (192.168.10.1)', reason: todo },
    ],
  },
  {
    project: 'options.project.json',
    hosts: [
      fixed('SRV', 'opt-sw1', 'Fa0/10', '192.168.10.200', 'server'),
      dhcp('PC1', 'opt-sw1', 'Fa0/1'),
      dhcp('PC2', 'opt-sw1', 'Fa0/11'),
    ],
    real: [],
    skipped: [
      { line: 899, test: 'DHCP de PC1 et PC2 par le relais de R1', reason: todo },
      { line: 900, test: 'Ping PC1 vers PC2', reason: todo },
      { line: 901, test: 'Ping R2 vers PC2, puis vers PC1', reason: todo },
      { line: 902, test: 'Ping FAI vers 203.0.113.3', reason: `${todo} ; il manquerait aussi le routeur FAI, absent du projet` },
      { line: 903, test: 'SSH PC1 vers R2 (10.0.0.2)', reason: todo },
    ],
  },
];
