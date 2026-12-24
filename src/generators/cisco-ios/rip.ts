import { modelPorts } from '../../catalog/ports';
import { classfulNetwork, formatIp, parseIp } from '../../addressing/ip';
import { deviceOf, ofDeviceAndPlan } from '../../model/memo';
import type { Device, LinkRef, Project, RipConfig, RouterDevice, SwitchDevice } from '../../model/types';
import { l3Active, l3WrittenSubnets, ownAddresses, routeLines, routedPorts, routedPortSet, switchL3 } from './l3';
import { validIface } from './router-ifaces';
import type { Subnet } from './router-ifaces';

/* RIPv2 d'un équipement de niveau 3 (routeur ou 3560) : réseaux classful, interfaces passives et lignes. */

/** Configuration RIP de l'équipement ; null si absente ou sur un switch de niveau 2. */
export function ripConfig(d: Device): RipConfig | null {
  return (d.kind === 'router' ? d.rip : switchL3(d)?.rip) ?? null;
}

/** RIP en vigueur : configuration présente et, sur un switch, routage actif. */
export function ripActive(d: Device): boolean {
  return ripConfig(d) !== null && (d.kind === 'router' || l3Active(d));
}

/**
 * `iface` : nom court (« Gi0/1 », « Gi0/0.10 », « Vlan10 ») ; `name` : nom écrit ; `network` : réseau de classe ;
 * `defaultPassive` : valeur calculée, avant le choix explicite.
 */
export type RipIface = {
  iface: string; name: string; network: string; subnet: Subnet; outside: boolean; link?: LinkRef;
  defaultPassive: boolean; passive: boolean; announced: boolean;
};

type Base = { iface: string; name: string; outside: boolean; link?: LinkRef; defaultPassive: boolean };

/** Vrai si le lien mène à un switch autrement que par un port routé ; une cible disparue compte comme « sans lien ». */
function leadsToSwitchedPort(project: Project, link: LinkRef | undefined): boolean {
  const target = link && deviceOf(project, link.deviceId);
  if (!link || target?.kind !== 'switch') return false;
  const ports = modelPorts(target.model, link.iface);
  return !(ports?.length === 1 && routedPortSet(target).has(ports[0]));
}

function routerIface(project: Project, r: RouterDevice, s: Subnet): Base | null {
  const short = (iface: string) => modelPorts(r.model, iface)?.[0] ?? iface;
  if (s.source.kind === 'roas') {
    const parent = r.roas && validIface(r, r.roas.iface);
    if (!r.roas || !parent) return null;
    const sub = `.${s.source.vlanId}`;
    return { iface: short(r.roas.iface) + sub, name: parent + sub, outside: false, link: r.roas.link, defaultPassive: true };
  }
  const i = s.source.kind === 'iface' ? r.interfaces[s.source.index] : undefined;
  const name = i && validIface(r, i.iface);
  if (!i || !name) return null;
  // Interface saisie deux fois : outside dès qu'une des saisies l'est (« ip nat outside » est écrit).
  const outside = r.interfaces.some((x) => x.nat === 'outside' && validIface(r, x.iface) === name);
  // Interface physique du ROAS : même câble que les sous-interfaces.
  const link = i.link ?? (r.roas && validIface(r, r.roas.iface) === name ? r.roas.link : undefined);
  return { iface: short(i.iface), name, outside, link, defaultPassive: outside || leadsToSwitchedPort(project, link) };
}

function switchIface(project: Project, sw: SwitchDevice, s: Subnet): Base | null {
  const source = s.source;
  if (source.kind === 'mgmt' || source.kind === 'svi') {
    const name = `Vlan${source.vlanId}`;
    return { iface: name, name, outside: false, defaultPassive: true };
  }
  const port = source.kind === 'routed' ? routedPorts(sw).find((x) => x.index === source.index) : undefined;
  if (!port) return null;
  const link = port.rp.link;
  return { iface: port.port, name: port.name, outside: false, link, defaultPassive: leadsToSwitchedPort(project, link) };
}

/** Réseau exclu sous forme normale (« 192.168.1.0 ») : seul cas que le générateur reconnaît. */
export function isNormalNetwork(n: string): boolean {
  const ip = parseIp(n);
  return ip !== null && formatIp(ip) === n;
}

const passiveChoice = (choice: boolean | null | undefined, byDefault: boolean): boolean =>
  choice === undefined ? byDefault : choice !== false;

/**
 * Interfaces que RIP peut activer : une par adresse écrite de classe A, B ou C, dans l'ordre d'écriture.
 * Sans configuration RIP, `passive` est la valeur par défaut et aucun réseau n'est annoncé.
 */
export const ripIfaces = ofDeviceAndPlan((project: Project, d: Device): RipIface[] => {
  const rip = ripConfig(d);
  const out: RipIface[] = [];
  for (const subnet of l3WrittenSubnets(project, d)) {
    const net = classfulNetwork(subnet.ip);
    const base = d.kind === 'router' ? routerIface(project, d, subnet) : switchIface(project, d, subnet);
    if (net === null || !base) continue;
    const { link, ...rest } = base;
    const network = formatIp(net);
    out.push({
      ...rest, network, subnet,
      ...(link ? { link } : {}),
      // Choix illisible d'un fichier (null) : passive, l'interface n'émet pas (rip-entry-invalid le signale).
      passive: passiveChoice(rip?.passive.find((x) => x.iface === base.iface)?.passive, base.defaultPassive),
      announced: rip !== null && !rip.excluded.includes(network),
    });
  }
  return out;
}, linkedDevices);

/** Équipements au bout des câbles de celui-ci : leur port, routé ou non, décide des interfaces passives. */
function linkedDevices(project: Project, d: Device): unknown[] {
  const rows = d.kind === 'router' ? [...d.interfaces, ...(d.roas ? [d.roas] : [])] : switchL3(d)?.routedPorts ?? [];
  return rows.flatMap((x) => (x.link ? [deviceOf(project, x.link.deviceId)] : []));
}

/** Réseaux de classe des interfaces, sans doublon, dans l'ordre des interfaces. */
export function ripNetworks(project: Project, d: Device): { network: string; announced: boolean }[] {
  const out: { network: string; announced: boolean }[] = [];
  for (const { network, announced } of ripIfaces(project, d)) {
    if (!out.some((n) => n.network === network)) out.push({ network, announced });
  }
  return out;
}

/** Interface annoncée : état passif effectif et valeur par défaut. */
export type RipPassive = { iface: string; name: string; passive: boolean; byDefault: boolean };

/** Une entrée par nom écrit ; saisie plusieurs fois, une interface est passive si l'une de ses entrées annoncées l'est. */
export function ripPassives(project: Project, d: Device): RipPassive[] {
  const out = new Map<string, RipPassive>();
  for (const { iface, name, passive, defaultPassive, announced } of ripIfaces(project, d)) {
    if (!announced) continue;
    const seen = out.get(name);
    out.set(name, {
      iface, name,
      passive: passive || seen?.passive === true,
      byDefault: defaultPassive || seen?.byDefault === true,
    });
  }
  return [...out.values()];
}

/** Configuration initiale : les réseaux dont toutes les interfaces sont NAT outside (côté FAI) sont décochés. */
export function newRipConfig(project: Project, d: Device): RipConfig {
  const ifaces = ripIfaces(project, d);
  return {
    excluded: ripNetworks(project, d).map((n) => n.network).filter((n) => ifaces.every((i) => i.network !== n || i.outside)),
    passive: [],
    defaultOriginate: false,
  };
}

/**
 * Une route par défaut est écrite : champ dédié ou route statique vers 0.0.0.0/0. Une route dont le prochain saut
 * est une adresse de l'équipement ne compte pas (elle n'est pas écrite) : d'où le projet, obligatoire.
 */
export function hasDefaultRoute(d: Device, project: Project): boolean {
  const routes = d.kind === 'router' ? d : switchL3(d);
  const own = ownAddresses(project, d);
  return routes !== null && routeLines(routes, own).some((l) => l.startsWith('ip route 0.0.0.0 0.0.0.0 '));
}

/** Lignes « router rip » ; aucune si RIP n'est pas en vigueur ou si aucun réseau n'est annoncé. */
export function ripLines(project: Project, d: Device): string[] {
  const rip = ripConfig(d);
  if (!rip || !ripActive(d)) return [];
  const networks = ripNetworks(project, d).filter((n) => n.announced);
  if (networks.length === 0) return [];
  return [
    'router rip', ' version 2', ' no auto-summary',
    ...networks.map((n) => ` network ${n.network}`),
    ...ripPassives(project, d).filter((i) => i.passive).map((i) => ` passive-interface ${i.name}`),
    ...(rip.defaultOriginate && hasDefaultRoute(d, project) ? [' default-information originate'] : []),
    ' exit',
  ];
}
