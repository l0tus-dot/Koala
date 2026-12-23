import lycee from '../../docs/exemples/lycee-koala.json?raw';
import { newAclRule, newHost, newNatConfig, newProject, newRouter, newSwitch, newSwitchL3 } from '../model/factories';
import type { Acl, AclAddr, AclRule, DhcpPool, Project, RouterDevice, RouterIface, SwitchDevice, TrunkPort, Vlan } from '../model/types';
import { parseProjectFile } from '../persistence/file';
import { onBoard } from './schema/layout';
import { holderOf } from './schema/wires';

/**
 * Projets de « Voir un exemple », du plus simple au plus complexe (par niveau, puis par taille). Chacun est reconstruit à
 * chaque ouverture : toujours l'original. Mots de passe et adresses publiques sont fictifs.
 */
export const LEVELS = ['Débutant', 'Intermédiaire', 'Avancé'] as const;
export type Example = { id: string; level: (typeof LEVELS)[number]; title: string; desc: string; open: () => Project };

const net = (cidr: string): AclAddr => ({ kind: 'net', cidr });
const rule = (remark: string, r: Partial<AclRule>): AclRule => ({ ...newAclRule(), ...r, remark });
const acl = (name: string, type: 'standard' | 'extended', ...rules: AclRule[]): Acl =>
  ({ id: name, type, naming: 'named', number: type === 'standard' ? 10 : 100, name, rules });
const vlan = (id: number, name: string, network = '', gateway = ''): Vlan => ({ id, name, network, ...(gateway && { gateway }) });
const trunk = (iface: string, allowedVlans: number[], nativeVlan: number): TrunkPort => ({ iface, allowedVlans, nativeVlan });
const wan = (iface: string, ip: string, description: string, nat?: RouterIface['nat']): RouterIface => ({ iface, ip, description, ...(nat && { nat }) });

/** Un site : mots de passe, bannière et domaine communs à tous ses équipements. L'id d'un équipement est son nom. */
function site(word: string, domainName: string, motd: string) {
  const common = (hostname: string) => ({
    id: hostname, hostname, motd,
    security: {
      enableSecret: `${word}2026`, consolePassword: 'Console2026', vtyPassword: 'Distant2026', encryptPasswords: true, passwordsEnabled: true,
      ssh: { enabled: true, domainName, username: 'admin', userSecret: 'Admin2026', modulus: 2048 as const },
    },
  });
  return {
    sw: (hostname: string, model: string, d: Partial<SwitchDevice>): SwitchDevice =>
      ({ ...newSwitch(model), ...common(hostname), parkUnused: { vlanId: 999, name: 'Parking' }, ...d }),
    router: (hostname: string, model: string, d: Partial<RouterDevice>): RouterDevice => ({ ...newRouter(model), ...common(hostname), ...d }),
    pool: (vlanId: number, dns: string, ...excluded: [string, string][]): DhcpPool =>
      ({ vlanId, dns, domainName, excluded: excluded.map(([from, to]) => ({ from, to })) }),
  };
}

/** Place équipements et machines sur le schéma, quand le placement automatique brouillerait les sites. */
function placed(p: Project, at: Record<string, [number, number]>): Project {
  for (const d of onBoard(p)) d.pos = { x: at[d.id][0], y: at[d.id][1] };
  return p;
}

/** Branche les câbles, « équipement port équipement port », en l'écrivant aux deux bouts. */
function wired(p: Project, ...cables: string[]): Project {
  for (const [a, x, b, y] of cables.map((c) => c.split(' '))) {
    for (const [id, port, deviceId, iface] of [[a, x, b, y], [b, y, a, x]]) {
      const row = holderOf(p.devices.find((d) => d.id === id)!, port);
      // Port d'accès d'un switch : rien à écrire, c'est l'autre bout qui décrit le câble.
      if (row) row.link = { deviceId, iface };
    }
  }
  return p;
}

/** Ajoute les postes et serveurs, « NOM équipement port [adresse fixe] », dans la zone de leur équipement ; SRV- : un serveur. */
function machines(p: Project, dns: string, ...list: string[]): Project {
  p.hosts = list.map((line) => {
    const [name, on, iface, ip] = line.split(' ');
    const { id: deviceId, zone } = p.devices.find((d) => d.hostname === on)!;
    return {
      ...newHost(name.startsWith('SRV-') ? 'server' : 'pc'), id: name, name, dhcp: !ip, ...(ip && { ip, dns }), ...(zone && { zone }),
      link: { deviceId, iface },
    };
  });
  return p;
}

/** Un seul réseau : le routeur donne les adresses et partage Internet. */
function boulangerie(): Project {
  const { sw, router, pool } = site('Fournil', 'boulangerie.local', 'Acces reserve a la gerante');
  const guard = () => ({ acls: [acl('BOUTIQUE', 'standard', rule('SSH depuis la boutique, jamais depuis Internet', { src: net('192.168.1.0/24') }))], vtyAcl: 'BOUTIQUE' });
  return machines(wired({
    ...newProject('Boulangerie', 'project'),
    vlans: [vlan(10, 'Boutique', '192.168.1.0/24', '192.168.1.1')],
    devices: [
      router('R1', '1941', {
        ...guard(),
        interfaces: [wan('Gi0/0', '192.168.1.1/24', 'Boutique', 'inside'), wan('Gi0/1', '198.51.100.2/30', 'Vers le fournisseur Internet', 'outside')],
        defaultRoute: '198.51.100.1',
        // .1 à .20 : routeur, switch, caisse et imprimante gardent une adresse fixe.
        dhcp: [pool(10, '9.9.9.9', ['192.168.1.1', '192.168.1.20'])],
        nat: { ...newNatConfig(), sources: ['192.168.1.0/24'] },
      }),
      sw('SW1', '2960-24TT', {
        ...guard(), vlanIds: [10],
        access: [{ ports: 'Fa0/1-8', vlanId: 10 }, { ports: 'Gi0/1', vlanId: 10 }],
        mgmt: { vlanId: 10, ip: '192.168.1.2/24', defaultGateway: '192.168.1.1' },
      }),
    ],
  }, 'R1 Gi0/0 SW1 Gi0/1'), '9.9.9.9', 'CAISSE SW1 Fa0/1 192.168.1.10', 'PC-COMPTOIR SW1 Fa0/2', 'PC-FOURNIL SW1 Fa0/3');
}

/** Personnel, public et catalogue sur deux étages, sans routeur : ils ne se voient pas. */
function mediatheque(): Project {
  const { sw } = site('Lecture', 'mediatheque.local', 'Acces reserve au service informatique');
  const vlanIds = [10, 20, 30, 99];
  const floor = (host: string, ip: string, access: SwitchDevice['access']) => sw(host, '2960-24TT', {
    vlanIds: [...vlanIds, 98], access, trunks: [trunk('Gi0/1', vlanIds, 98)], mgmt: { vlanId: 99, ip, defaultGateway: '' },
  });
  return machines(wired({
    ...newProject('Médiathèque', 'project'),
    vlans: [vlan(10, 'Personnel', '192.168.10.0/24'), vlan(20, 'Public', '192.168.20.0/24'), vlan(30, 'Catalogue', '192.168.30.0/24'), vlan(98, 'Natif'), vlan(99, 'Gestion', '192.168.99.0/24')],
    devices: [
      floor('SW-RDC', '192.168.99.2/24', [{ ports: 'Fa0/1-6', vlanId: 10 }, { ports: 'Fa0/7-16', vlanId: 20 }, { ports: 'Fa0/17-20', vlanId: 30 }, { ports: 'Fa0/24', vlanId: 99 }]),
      floor('SW-ETAGE', '192.168.99.3/24', [{ ports: 'Fa0/1-2', vlanId: 10 }, { ports: 'Fa0/3-18', vlanId: 20 }, { ports: 'Fa0/19-20', vlanId: 30 }]),
    ],
  }, 'SW-RDC Gi0/1 SW-ETAGE Gi0/1'), '',
  'PC-ACCUEIL SW-RDC Fa0/1 192.168.10.11', 'PC-PUBLIC1 SW-RDC Fa0/7 192.168.20.11', 'SRV-CATALOGUE SW-RDC Fa0/17 192.168.30.10', 'PC-PUBLIC2 SW-ETAGE Fa0/3 192.168.20.12');
}

/** Le TP du lycée (docs/exemples) : son fichier fait foi, relu comme n'importe quel projet ; seules les machines sont ajoutées. */
function lyceeKoala(): Project {
  const read = parseProjectFile(lycee);
  if (!read.ok) throw new Error(read.error);
  return machines(read.project, '8.8.8.8', 'SRV-FICHIERS SW1 Fa0/1 172.16.0.195', 'PC-PROF SW1 Fa0/5', 'PC-ELEVE1 SW2 Fa0/1', 'PC-ELEVE2 SW2 Fa0/2');
}

/** Deux villes reliées par une ligne louée et des routes statiques ; Internet sort par le siège. */
function agences(): Project {
  const { sw, router, pool } = site('Immo', 'agences.local', 'Acces reserve au prestataire informatique');
  const admin = () => acl('ADMIN', 'standard', rule('SSH depuis la direction seulement', { src: net('10.1.20.0/24') }));
  const p: Project = {
    ...newProject('Agences immobilières', 'project'),
    vlans: [
      vlan(10, 'Conseillers', '10.1.10.0/24', '10.1.10.254'), vlan(20, 'Direction', '10.1.20.0/24', '10.1.20.254'),
      vlan(30, 'Agence-Vannes', '10.2.30.0/24', '10.2.30.254'), vlan(98, 'Natif'),
    ],
    devices: [
      router('R-NANTES', '2911', {
        zone: 'nantes',
        interfaces: [wan('Gi0/1', '10.0.0.1/30', 'Ligne louee vers Vannes', 'inside'), wan('Gi0/2', '198.51.100.6/30', 'Vers le fournisseur Internet', 'outside')],
        roas: { iface: 'Gi0/0', vlanIds: [10, 20, 98], nativeVlan: 98, helperAddress: '', natInside: true },
        staticRoutes: [{ network: '10.2.30.0/24', nextHop: '10.0.0.2' }], defaultRoute: '198.51.100.5',
        dhcp: [pool(10, '9.9.9.9', ['10.1.10.1', '10.1.10.20'], ['10.1.10.254', '10.1.10.254']), pool(20, '9.9.9.9', ['10.1.20.1', '10.1.20.20'], ['10.1.20.254', '10.1.20.254'])],
        nat: { ...newNatConfig(), sources: ['10.1.10.0/24', '10.1.20.0/24', '10.2.30.0/24', '10.0.0.0/30'] },
        acls: [admin()], vtyAcl: 'ADMIN',
      }),
      sw('SW-NANTES', '2960-24TT', {
        zone: 'nantes',
        vlanIds: [10, 20, 98], access: [{ ports: 'Fa0/1-14', vlanId: 10 }, { ports: 'Fa0/15-18', vlanId: 20 }],
        trunks: [trunk('Gi0/1', [10, 20], 98)], mgmt: { vlanId: 20, ip: '10.1.20.1/24', defaultGateway: '10.1.20.254' },
        acls: [admin()], vtyAcl: 'ADMIN',
      }),
      router('R-VANNES', '1941', {
        zone: 'vannes',
        interfaces: [wan('Gi0/0', '10.2.30.254/24', 'Agence de Vannes'), wan('Gi0/1', '10.0.0.2/30', 'Ligne louee vers Nantes')],
        defaultRoute: '10.0.0.1', dhcp: [pool(30, '9.9.9.9', ['10.2.30.1', '10.2.30.20'], ['10.2.30.254', '10.2.30.254'])],
        acls: [admin()], vtyAcl: 'ADMIN',
      }),
      sw('SW-VANNES', '2960-24TT', {
        zone: 'vannes',
        vlanIds: [30], access: [{ ports: 'Fa0/1-10', vlanId: 30 }, { ports: 'Gi0/1', vlanId: 30 }],
        mgmt: { vlanId: 30, ip: '10.2.30.1/24', defaultGateway: '10.2.30.254' }, acls: [admin()], vtyAcl: 'ADMIN',
      }),
    ],
    zones: [{ id: 'nantes', name: 'Siège de Nantes' }, { id: 'vannes', name: 'Agence de Vannes' }],
  };
  machines(p, '9.9.9.9', 'PC-CONSEIL SW-NANTES Fa0/1', 'PC-DIRECTION SW-NANTES Fa0/15', 'PC-VANNES SW-VANNES Fa0/1');
  placed(p, { 'R-NANTES': [0, 0], 'SW-NANTES': [0, 170], 'R-VANNES': [400, 0], 'SW-VANNES': [400, 170], 'PC-CONSEIL': [-85, 330], 'PC-DIRECTION': [115, 330], 'PC-VANNES': [415, 330] });
  return wired(p, 'R-NANTES Gi0/0 SW-NANTES Gi0/1', 'R-NANTES Gi0/1 R-VANNES Gi0/1', 'R-VANNES Gi0/0 SW-VANNES Gi0/1');
}

/** Un switch de niveau 3 au centre ; des ACL séparent clients et caméras du reste ; un serveur est publié sur Internet. */
function hotel(): Project {
  const { sw, router, pool } = site('Hotel', 'hotel.local', 'Acces reserve a la maintenance');
  const all = [10, 20, 30, 40, 99];
  const admin = () => acl('GESTION', 'standard', rule('SSH depuis le VLAN Gestion seulement', { src: net('10.20.99.0/24') }));
  const edge = (host: string, ip: string, up: string, vlanIds: number[], access: SwitchDevice['access']) => sw(host, '2960-24TT', {
    vlanIds: [...vlanIds, 98], access, trunks: [trunk(up, vlanIds, 98)],
    mgmt: { vlanId: 99, ip, defaultGateway: '10.20.99.1' }, acls: [admin()], vtyAcl: 'GESTION', zone: host.includes('ETAGE') ? 'etages' : 'rdc',
  });
  const p: Project = {
    ...newProject('Hôtel', 'project'),
    vlans: [
      vlan(10, 'Reception', '10.20.10.0/24', '10.20.10.1'), vlan(20, 'Serveurs', '10.20.20.0/24', '10.20.20.1'),
      vlan(30, 'Clients', '10.20.32.0/22', '10.20.32.1'), vlan(40, 'Cameras', '10.20.40.0/24', '10.20.40.1'),
      vlan(98, 'Natif'), vlan(99, 'Gestion', '10.20.99.0/24', '10.20.99.1'),
    ],
    devices: [
      router('R1', '2911', {
        zone: 'rdc',
        interfaces: [wan('Gi0/0', '10.20.0.1/30', 'Vers le coeur de reseau', 'inside'), wan('Gi0/1', '203.0.113.2/29', 'Vers le fournisseur Internet', 'outside')],
        staticRoutes: [10, 20, 40, 99].map((n) => ({ network: `10.20.${n}.0/24`, nextHop: '10.20.0.2' })).concat({ network: '10.20.32.0/22', nextHop: '10.20.0.2' }),
        defaultRoute: '203.0.113.1',
        nat: {
          ...newNatConfig(), sources: ['10.20.10.0/24', '10.20.20.0/24', '10.20.32.0/22'],
          statics: [{ protocol: 'tcp', localIp: '10.20.20.10', localPort: 443, publicIp: '203.0.113.3', publicPort: 443 }],
        },
        acls: [admin()], vtyAcl: 'GESTION',
      }),
      sw('DSW1', '3560-24PS', {
        zone: 'rdc', vlanIds: [...all, 98],
        access: [{ ports: 'Fa0/1-4', vlanId: 20 }, { ports: 'Fa0/5', vlanId: 99 }],
        trunks: [trunk('Fa0/21', all.filter((v) => v !== 20), 98), trunk('Fa0/22', [10, 30, 40, 99], 98), trunk('Fa0/23', [30, 40, 99], 98), trunk('Fa0/24', [30, 40, 99], 98)],
        acls: [
          acl('CLIENTS', 'extended',
            rule('Renouvellement des adresses DHCP', { protocol: 'udp', src: net('10.20.32.0/22'), dst: { kind: 'host', ip: '10.20.32.1' }, port: 67 }),
            rule('Reseau interne interdit', { action: 'deny', src: net('10.20.32.0/22'), dst: net('10.20.0.0/16') }),
            rule('Internet', {})),
          acl('CAMERAS', 'extended', rule('Enregistreur video seulement', { src: net('10.20.40.0/24'), dst: { kind: 'host', ip: '10.20.20.20' } })),
          admin(),
        ],
        aclBindings: [{ aclId: 'CLIENTS', iface: 'Vlan30', direction: 'in' }, { aclId: 'CAMERAS', iface: 'Vlan40', direction: 'in' }], vtyAcl: 'GESTION',
        l3: {
          ...newSwitchL3(), svis: all.map((vlanId) => ({ vlanId, helperAddress: '' })), defaultRoute: '10.20.0.1',
          routedPorts: [{ iface: 'Gi0/1', ip: '10.20.0.2/30', description: 'Vers R1' }],
          dhcp: [pool(10, '9.9.9.9', ['10.20.10.1', '10.20.10.20']), pool(30, '9.9.9.9', ['10.20.32.1', '10.20.32.10'])],
        },
      }),
      edge('SW-ACCUEIL', '10.20.99.11/24', 'Gi0/1', [10, 30, 40, 99], [{ ports: 'Fa0/1-8', vlanId: 10 }, { ports: 'Fa0/9-14', vlanId: 30 }, { ports: 'Fa0/15-18', vlanId: 40 }]),
      edge('SW-RESTAURANT', '10.20.99.12/24', 'Gi0/1', [10, 30, 40, 99], [{ ports: 'Fa0/1-4', vlanId: 10 }, { ports: 'Fa0/5-10', vlanId: 30 }, { ports: 'Fa0/11-12', vlanId: 40 }]),
      edge('SW-ETAGE1', '10.20.99.21/24', 'Gi0/1', [30, 40, 99], [{ ports: 'Fa0/1-20', vlanId: 30 }, { ports: 'Fa0/21-22', vlanId: 40 }]),
      edge('SW-ETAGE2', '10.20.99.22/24', 'Gi0/1', [30, 40, 99], [{ ports: 'Fa0/1-20', vlanId: 30 }, { ports: 'Fa0/21-22', vlanId: 40 }]),
    ],
    zones: [{ id: 'rdc', name: 'Rez-de-chaussée' }, { id: 'etages', name: 'Étages' }],
  };
  machines(p, '9.9.9.9', 'SRV-SITE DSW1 Fa0/1 10.20.20.10', 'SRV-VIDEO DSW1 Fa0/2 10.20.20.20', 'PC-RECEPTION SW-ACCUEIL Fa0/1', 'PC-CLIENT SW-ETAGE1 Fa0/1');
  placed(p, { R1: [0, 0], DSW1: [0, 170], 'SW-ACCUEIL': [-240, 340], 'SW-RESTAURANT': [0, 340], 'SW-ETAGE2': [400, 0], 'SW-ETAGE1': [400, 170],
    'SRV-SITE': [-225, 65], 'SRV-VIDEO': [-225, 185], 'PC-RECEPTION': [-225, 500], 'PC-CLIENT': [415, 330] });
  return wired(p, 'R1 Gi0/0 DSW1 Gi0/1', 'DSW1 Fa0/21 SW-ACCUEIL Gi0/1', 'DSW1 Fa0/22 SW-RESTAURANT Gi0/1', 'DSW1 Fa0/23 SW-ETAGE1 Gi0/1', 'DSW1 Fa0/24 SW-ETAGE2 Gi0/1');
}

/** Quatre villes en RIP, une boucle entre Lyon et les deux dépôts ; les adresses des dépôts viennent de Lyon par un relais DHCP. */
function transporteur(): Project {
  const { sw, router, pool } = site('Convoi', 'transport.local', 'Acces reserve au service reseau');
  const admin = () => acl('GESTION', 'standard', rule('SSH depuis la gestion de Lyon seulement', { src: net('10.1.190.0/24') }));
  const rip = { excluded: [], passive: [], defaultOriginate: false };
  const guard = { acls: [admin()], vtyAcl: 'GESTION' };
  const edge = (zone: string, host: string, ip: string, vlanIds: number[], access: SwitchDevice['access'], ...trunks: [string, number[]][]) => {
    const mgmtVlan = vlanIds[vlanIds.length - 1];
    return sw(host, '2960-24TT', {
      ...guard, zone, vlanIds: [...vlanIds, 900], access, trunks: trunks.map(([port, allowed]) => trunk(port, allowed, 900)),
      mgmt: { vlanId: mgmtVlan, ip: `${ip}/24`, defaultGateway: ip.replace(/\d+$/, '1') },
    });
  };
  /** Dépôt : bureaux, quais (lecteurs de colis) et gestion, routés sur un seul lien ; deux lignes louées. */
  const depot = (zone: string, host: string, n: number, wans: RouterIface[]) => {
    const [office, dock, mgmt] = [n * 100 + 10, n * 100 + 20, n * 100 + 90];
    return router(host, '4331', {
      zone, interfaces: wans, rip,
      roas: { iface: 'Gi0/0/0', vlanIds: [office, dock, mgmt, 900], nativeVlan: 900, helperAddress: '10.1.150.1' },
      acls: [
        acl('QUAIS', 'extended',
          rule('Demande DHCP', { protocol: 'udp', port: 67 }),
          rule('Noms : serveur DNS de Lyon', { protocol: 'udp', src: net(`10.${n}.20.0/24`), dst: { kind: 'host', ip: '10.1.150.10' }, port: 53 }),
          rule('Suivi des colis a Lyon', { protocol: 'tcp', src: net(`10.${n}.20.0/24`), dst: { kind: 'host', ip: '10.1.150.20' }, port: 443 })),
        admin(),
      ],
      aclBindings: [{ aclId: 'QUAIS', iface: `Gi0/0/0.${dock}`, direction: 'in' }], vtyAcl: 'GESTION',
    });
  };
  const from = (vlanId: number, prefix: string) => pool(vlanId, '10.1.150.10', [`${prefix}.1`, `${prefix}.20`]);
  const p: Project = {
    ...newProject('Transporteur', 'project'),
    vlans: [
      vlan(110, 'Lyon-Direction', '10.1.110.0/24', '10.1.110.1'), vlan(120, 'Lyon-Exploitation', '10.1.120.0/24', '10.1.120.1'),
      vlan(150, 'Lyon-Serveurs', '10.1.150.0/24', '10.1.150.1'), vlan(190, 'Lyon-Gestion', '10.1.190.0/24', '10.1.190.1'),
      ...[['Lille', 2], ['Nimes', 3]].flatMap(([city, n]) => [['Bureaux', 10], ['Quais', 20], ['Gestion', 90]].map(([use, k]) =>
        vlan(Number(n) * 100 + Number(k), `${city}-${use}`, `10.${n}.${k}.0/24`, `10.${n}.${k}.1`))),
      vlan(410, 'Rennes-Bureaux', '10.4.10.0/24', '10.4.10.1'), vlan(900, 'Natif'),
    ],
    devices: [
      router('R-INTERNET', '2911', {
        ...guard, zone: 'lyon',
        interfaces: [wan('Gi0/0', '10.0.0.1/30', 'Vers le coeur de Lyon', 'inside'), wan('Gi0/1', '203.0.113.10/29', 'Vers le fournisseur Internet', 'outside')],
        defaultRoute: '203.0.113.9', rip: { excluded: ['203.0.113.0'], passive: [], defaultOriginate: true },
        nat: {
          ...newNatConfig(), sources: ['10.1.110.0/24', '10.1.120.0/24', '10.1.150.0/24', '10.2.10.0/24', '10.3.10.0/24', '10.4.10.0/24', '10.0.0.0/27'],
          statics: [{ protocol: 'tcp', localIp: '10.1.150.20', localPort: 443, publicIp: '203.0.113.11', publicPort: 443 }],
        },
      }),
      sw('DSW-LYON', '3650-24PS', {
        ...guard, zone: 'lyon', vlanIds: [110, 120, 150, 190, 900],
        access: [{ ports: 'Gi1/0/1-8', vlanId: 150 }],
        trunks: [trunk('Gi1/0/17', [110, 120, 190], 900), trunk('Gi1/0/18', [120, 190], 900)],
        l3: {
          ...newSwitchL3(), svis: [110, 120, 150, 190].map((vlanId) => ({ vlanId, helperAddress: '' })), rip,
          routedPorts: [
            { iface: 'Gi1/0/21', ip: '10.0.0.2/30', description: 'Vers R-INTERNET' }, { iface: 'Gi1/0/22', ip: '10.0.0.5/30', description: 'Ligne louee vers Lille' },
            { iface: 'Gi1/0/23', ip: '10.0.0.9/30', description: 'Ligne louee vers Nimes' }, { iface: 'Gi1/0/24', ip: '10.0.0.13/30', description: 'Ligne louee vers Rennes' },
          ],
          dhcp: [from(110, '10.1.110'), from(120, '10.1.120'), from(210, '10.2.10'), from(220, '10.2.20'), from(310, '10.3.10'), from(320, '10.3.20')],
        },
      }),
      edge('lyon', 'SW-LYON1', '10.1.190.11', [110, 120, 190], [{ ports: 'Fa0/1-8', vlanId: 110 }, { ports: 'Fa0/9-20', vlanId: 120 }, { ports: 'Fa0/24', vlanId: 190 }], ['Gi0/1', [110, 120, 190]]),
      edge('lyon', 'SW-LYON2', '10.1.190.12', [120, 190], [{ ports: 'Fa0/1-22', vlanId: 120 }], ['Gi0/1', [120, 190]]),
      depot('lille', 'R-LILLE', 2, [wan('Gi0/0/1', '10.0.0.6/30', 'Ligne louee vers Lyon'), wan('Gi0/0/2', '10.0.0.17/30', 'Vers Nimes, secours de Lyon')]),
      edge('lille', 'SW-LILLE1', '10.2.90.11', [210, 220, 290], [{ ports: 'Fa0/1-16', vlanId: 210 }], ['Gi0/1', [210, 220, 290]], ['Gi0/2', [220, 290]]),
      edge('lille', 'SW-LILLE2', '10.2.90.12', [220, 290], [{ ports: 'Fa0/1-20', vlanId: 220 }], ['Gi0/1', [220, 290]]),
      depot('nimes', 'R-NIMES', 3, [wan('Gi0/0/1', '10.0.0.10/30', 'Ligne louee vers Lyon'), wan('Gi0/0/2', '10.0.0.18/30', 'Vers Lille, secours de Lyon')]),
      edge('nimes', 'SW-NIMES1', '10.3.90.11', [310, 320, 390], [{ ports: 'Fa0/1-10', vlanId: 310 }], ['Gi0/1', [310, 320, 390]], ['Gi0/2', [320, 390]]),
      edge('nimes', 'SW-NIMES2', '10.3.90.12', [320, 390], [{ ports: 'Fa0/1-22', vlanId: 320 }], ['Gi0/1', [320, 390]]),
      router('R-RENNES', '4321', {
        ...guard, zone: 'rennes', rip, interfaces: [wan('Gi0/0/0', '10.4.10.1/24', 'Agence de Rennes'), wan('Gi0/0/1', '10.0.0.14/30', 'Ligne louee vers Lyon')],
        dhcp: [from(410, '10.4.10')],
      }),
      sw('SW-RENNES', '2960-24TT', {
        ...guard, zone: 'rennes', vlanIds: [410], access: [{ ports: 'Fa0/1-12', vlanId: 410 }, { ports: 'Gi0/1', vlanId: 410 }],
        mgmt: { vlanId: 410, ip: '10.4.10.2/24', defaultGateway: '10.4.10.1' },
      }),
    ],
    zones: [{ id: 'lyon', name: 'Siège de Lyon' }, { id: 'lille', name: 'Dépôt de Lille' }, { id: 'nimes', name: 'Dépôt de Nîmes' }, { id: 'rennes', name: 'Agence de Rennes' }],
  };
  machines(p, '10.1.150.10', 'SRV-DNS DSW-LYON Gi1/0/1 10.1.150.10', 'SRV-SUIVI DSW-LYON Gi1/0/2 10.1.150.20', 'PC-DIRECTION SW-LYON1 Fa0/1',
    'PC-LILLE SW-LILLE1 Fa0/1', 'PC-NIMES SW-NIMES1 Fa0/1', 'PC-RENNES SW-RENNES Fa0/1');
  placed(p, {
    'R-INTERNET': [0, 0], 'DSW-LYON': [0, 170], 'SW-LYON1': [-320, 170], 'SW-LYON2': [320, 170],
    'R-LILLE': [-480, 520], 'SW-LILLE1': [-480, 690], 'SW-LILLE2': [-480, 860], 'R-NIMES': [0, 520], 'SW-NIMES1': [0, 690], 'SW-NIMES2': [0, 860],
    'R-RENNES': [480, 520], 'SW-RENNES': [480, 690],
    'SRV-DNS': [-265, 10], 'SRV-SUIVI': [295, 10], 'PC-DIRECTION': [-345, 320], 'PC-LILLE': [-245, 700], 'PC-NIMES': [235, 700], 'PC-RENNES': [495, 850],
  });
  return wired(p,
    'R-INTERNET Gi0/0 DSW-LYON Gi1/0/21', 'DSW-LYON Gi1/0/22 R-LILLE Gi0/0/1', 'DSW-LYON Gi1/0/23 R-NIMES Gi0/0/1', 'DSW-LYON Gi1/0/24 R-RENNES Gi0/0/1',
    'R-LILLE Gi0/0/2 R-NIMES Gi0/0/2', 'DSW-LYON Gi1/0/17 SW-LYON1 Gi0/1', 'DSW-LYON Gi1/0/18 SW-LYON2 Gi0/1',
    'R-LILLE Gi0/0/0 SW-LILLE1 Gi0/1', 'SW-LILLE1 Gi0/2 SW-LILLE2 Gi0/1', 'R-NIMES Gi0/0/0 SW-NIMES1 Gi0/1', 'SW-NIMES1 Gi0/2 SW-NIMES2 Gi0/1',
    'R-RENNES Gi0/0/0 SW-RENNES Gi0/1');
}

export const EXAMPLES: Example[] = [
  { id: 'boulangerie', level: 'Débutant', title: 'Boulangerie', desc: 'Une caisse, deux ordinateurs et une imprimante partagent Internet.', open: boulangerie },
  { id: 'mediatheque', level: 'Débutant', title: 'Médiathèque', desc: 'Deux étages ; le public et le personnel sont séparés.', open: mediatheque },
  { id: 'lycee', level: 'Intermédiaire', title: 'Lycée', desc: 'Administration, profs et élèves, chacun son réseau, avec Internet.', open: lyceeKoala },
  { id: 'agences', level: 'Intermédiaire', title: 'Agences immobilières', desc: 'Deux villes reliées par une ligne louée ; Internet passe par le siège.', open: agences },
  { id: 'hotel', level: 'Avancé', title: 'Hôtel', desc: 'Clients et caméras isolés du reste, site de réservation visible d’Internet.', open: hotel },
  { id: 'transporteur', level: 'Avancé', title: 'Transporteur', desc: 'Un siège, deux dépôts et une agence dans quatre villes, avec un lien de secours.', open: transporteur },
];
