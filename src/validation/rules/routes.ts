import { formatIp, inNetwork, networkOf, parseCidr, parseIp } from '../../addressing/ip';
import { isRejectedHop, l3Active, l3Subnets, l3WrittenSubnets, ownAddresses, switchL3, writtenRoute } from '../../generators/cisco-ios/l3';
import { ripActive, ripIfaces } from '../../generators/cisco-ios/rip';
import { subnetConflicts } from '../../generators/cisco-ios/router-ifaces';
import type { Device, Project } from '../../model/types';
import type { Alert } from '../types';
import { addressOwners, error, label, warning, whyNotUnicast } from '../util';
import type { Rule } from '../util';
import { whyNotHost } from './addresses';

type Net = { ip: number; prefix: number };

/** Route écrite ; `field` : champ de sa destination, `hopField` : champ de son prochain saut. */
type Route = Net & { what: string; field: string; hopField: string; hop: number };

/** Routes écrites d'un routeur ou d'un 3560 qui route (sans routage IP, l3-routing-off les signale). */
function routesOf(d: Device): Route[] {
  const r = d.kind === 'router' ? d : l3Active(d) ? switchL3(d) : null;
  if (!r) return [];
  const base = d.kind === 'router' ? '' : 'l3.';
  const out = r.staticRoutes.flatMap((route, i): Route[] => {
    const w = writtenRoute(route);
    const at = `${base}staticRoutes[${i}]`;
    return w ? [{ ...w, what: `la route statique ${i + 1}`, field: `${at}.network`, hopField: `${at}.nextHop` }] : [];
  });
  const hop = parseIp(r.defaultRoute);
  const field = `${base}defaultRoute`;
  return hop === null ? out : [...out, { what: 'la route par défaut', field, hopField: field, ip: 0, prefix: 0, hop }];
}

/**
 * Réseaux saisis sur l'équipement, même non écrits ; null si l'un d'eux est illisible, en conflit, ou manque sur une interface outside
 * (une autre alerte le dit déjà, et le réseau du prochain saut peut être celui-là).
 */
function enteredNets(p: Project, d: Device): Net[] | null {
  const vlanNets = (ids: number[]) => p.vlans.filter((v) => ids.includes(v.id)).map((v) => v.network);
  const addresses = d.kind === 'router' ? d.interfaces : [...(d.l3?.routedPorts ?? []), ...(d.mgmt ? [d.mgmt] : [])];
  const vlanIds = d.kind === 'router' ? d.roas?.vlanIds ?? [] : (d.l3?.svis ?? []).map((s) => s.vlanId);
  const texts = [...addresses.map((x) => x.ip).filter((ip) => ip.trim()), ...vlanNets(vlanIds)];
  const nets = texts.flatMap((t) => parseCidr(t) ?? []);
  const outsideNoIp = d.kind === 'router' && d.interfaces.some((i) => i.nat === 'outside' && !i.ip.trim());
  return nets.length < texts.length || outsideNoIp || subnetConflicts(l3Subnets(p, d)).size > 0 ? null : nets;
}

const within = (hop: number, n: Net): boolean => inNetwork(hop, n.ip, n.prefix);

/** Routes dont le prochain saut est joignable : réseau connecté, ou route elle-même joignable. */
function reachable(routes: Route[], nets: Net[]): Set<Route> {
  const ok = new Set(routes.filter((r) => nets.some((n) => within(r.hop, n))));
  for (let size = -1; size !== ok.size;) {
    size = ok.size;
    for (const r of routes) if ([...ok].some((o) => within(r.hop, o))) ok.add(r);
  }
  return ok;
}

function nextHops(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const routes = routesOf(d);
    const written = l3WrittenSubnets(p, d);
    const entered = enteredNets(p, d);
    // RIP peut apprendre le réseau du prochain saut.
    const rip = ripActive(d) && ripIfaces(p, d).some((i) => i.announced);
    // Une route non écrite (prochain saut refusé) ne mène nulle part.
    const own = ownAddresses(p, d);
    const ok = reachable(routes.filter((r) => !isRejectedHop(r.hop, own)), [...written, ...(entered ?? [])]);
    return routes.flatMap((r) => {
      const who = `${label(d)} : le prochain saut ${formatIp(r.hop)} de ${r.what}`;
      if (r.hop === 0) {
        return [error('next-hop-invalid', `${who} n'est l'adresse d'aucun voisin : l'IOS la refuse, la route ne sera pas écrite. Mets l'adresse du voisin.`, d.id, r.hopField)];
      }
      const self = written.find((s) => s.ip === r.hop);
      if (self) {
        // Adresse aussi portée par le voisin : ip-duplicate le dit déjà.
        if (addressOwners(p).get(r.hop)?.some((o) => o !== d)) return [];
        return [error('next-hop-self', `${who} est une adresse de cet équipement (${self.what}) : l'IOS la refuse, la route ne sera pas écrite. Mets l'adresse du voisin.`, d.id, r.hopField)];
      }
      const net = written.find((s) => within(r.hop, s));
      const why = net ? whyNotHost(r.hop, net.prefix) : whyNotUnicast(r.hop);
      if (why) return [error('next-hop-invalid', `${who} n'est pas l'adresse d'un équipement (${why}). Mets l'adresse du voisin.`, d.id, r.hopField)];
      return entered === null || rip || ok.has(r) ? [] : [warning('next-hop-unreachable',
        `${who} n'est dans aucun réseau connecté à cet équipement, et aucune autre route n'y mène : la route ne servira pas.`, d.id, r.hopField)];
    });
  });
}

function multicast(p: Project): Alert[] {
  return p.devices.flatMap((d) => routesOf(d).filter((r) => r.ip >>> 24 >= 224).map((r) => warning('route-multicast',
    `${label(d)} : ${r.what} vise ${formatIp(r.ip)}/${r.prefix}, une plage multicast ou réservée (224 et au-delà) : une route statique sert à joindre un réseau d'équipements.`,
    d.id, r.field)));
}

/** Réseau de route statique saisi avec des bits d'hôte (172.30.0.7/16) : il est écrit avec l'adresse du réseau. */
function misaligned(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const r = d.kind === 'router' ? d : l3Active(d) ? switchL3(d) : null;
    const base = d.kind === 'router' ? '' : 'l3.';
    return (r?.staticRoutes ?? []).flatMap((route, i) => {
      const c = parseCidr(route.network);
      if (!c || networkOf(c.ip, c.prefix) === c.ip) return [];
      return [warning('network-misaligned',
        `${label(d)} : le réseau ${route.network.trim()} de la route statique ${i + 1} n'est pas une adresse de réseau (bits d'hôte) : la route sera écrite pour ${formatIp(networkOf(c.ip, c.prefix))}/${c.prefix}. Saisis l'adresse du réseau.`,
        d.id, `${base}staticRoutes[${i}].network`)];
    });
  });
}

export const routeRules: Rule[] = [
  { name: 'next-hop', run: nextHops },
  { name: 'route-multicast', run: multicast, each: true },
  { name: 'network-misaligned (routes)', run: misaligned, each: true },
];
