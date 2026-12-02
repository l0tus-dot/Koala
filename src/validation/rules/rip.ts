import { classfulNetwork, formatIp, networkOf } from '../../addressing/ip';
import { l3Active, l3WrittenSubnets, switchL3, writtenRoute } from '../../generators/cisco-ios/l3';
import { hasDefaultRoute, ripActive, ripConfig, ripIfaces } from '../../generators/cisco-ios/rip';
import type { RipIface } from '../../generators/cisco-ios/rip';
import { validIface } from '../../generators/cisco-ios/router-ifaces';
import type { Subnet } from '../../generators/cisco-ios/router-ifaces';
import type { Device, Project } from '../../model/types';
import type { Alert } from '../types';
import { error, label, warning } from '../util';
import type { Rule } from '../util';
import { resolved } from './links';

/** Champ de niveau 3 d'un équipement : préfixé par « l3. » sur un switch. */
const at = (d: Device, field: string): string => (d.kind === 'router' ? field : `l3.${field}`);

const active = (p: Project): Device[] => p.devices.filter(ripActive);

function noNetwork(p: Project): Alert[] {
  return active(p).filter((d) => !ripIfaces(p, d).some((i) => i.announced)).map((d) => error('rip-no-network',
    `${label(d)} : RIP est activé, mais aucun réseau n'est annoncé ; aucune ligne RIP ne sera écrite.`, d.id, at(d, 'rip.excluded')));
}

function routingOff(p: Project): Alert[] {
  return p.devices.filter((d) => ripConfig(d) !== null && !ripActive(d)).map((d) => error('rip-routing-off',
    `${label(d)} : RIP est activé, mais le routage IP (ip routing) est décoché ; aucune ligne RIP ne sera écrite.`, d.id, 'l3.rip'));
}

/** Champ de saisie d'une adresse écrite. */
function subnetField(p: Project, { source }: Subnet): string {
  switch (source.kind) {
    case 'iface': return `interfaces[${source.index}].ip`;
    case 'routed': return `l3.routedPorts[${source.index}].ip`;
    case 'mgmt': return 'mgmt.ip';
    default: return `vlans[${p.vlans.findIndex((v) => v.id === source.vlanId)}].gateway`;
  }
}

function addressClass(p: Project): Alert[] {
  return active(p).flatMap((d) => l3WrittenSubnets(p, d).filter((s) => classfulNetwork(s.ip) === null).map((s) => warning('rip-address-class',
    `${label(d)} : l'adresse ${formatIp(s.ip)} de ${s.what} n'appartient pas à une classe A, B ou C utilisable ; son réseau ne sera pas annoncé en RIP.`,
    d.id, subnetField(p, s))));
}

type End = { d: Device; i: RipIface };
type Neighbors = { a: Device; b: Device; links: [End, End][] };

/** Paires d'équipements reliés par au moins un lien dont les deux bouts ont une adresse écrite ; liens outside exclus. */
function neighbors(p: Project): Neighbors[] {
  const end = (d: Device, iface: string): End | null => {
    const name = validIface(d, iface);
    const i = ripIfaces(p, d).find((x) => x.name === name);
    return i && !i.outside ? { d, i } : null;
  };
  const out = new Map<string, Neighbors>();
  for (const { a, b, l } of resolved(p)) {
    const ea = end(a, l.iface);
    const eb = end(b, l.link.iface);
    if (a.id === b.id || !ea || !eb) continue;
    const key = [a.id, b.id].sort().join('|');
    const pair: Neighbors = out.get(key) ?? { a, b, links: [] };
    pair.links.push([ea, eb]);
    out.set(key, pair);
  }
  return [...out.values()];
}

function neighborOff(p: Project): Alert[] {
  return neighbors(p).flatMap(({ a, b }) => {
    if (ripActive(a) === ripActive(b)) return [];
    const [on, off] = ripActive(a) ? [a, b] : [b, a];
    // Sans routage IP, un switch ne peut pas utiliser RIP (rip-routing-off si RIP y est configuré).
    if (off.kind === 'switch' && !l3Active(off)) return [];
    return [warning('rip-neighbor-off',
      `${label(off)} est relié à ${label(on)}, qui utilise RIP, mais RIP n'est pas en service sur ${label(off)} : ils n'échangeront aucune route en RIP.`,
      off.id, at(off, 'rip'))];
  });
}

/** RIP passe de x vers y : une interface passive n'émet plus mais reçoit encore ; les deux réseaux doivent être annoncés. */
const sends = ([x, y]: [End, End]): boolean => x.i.announced && !x.i.passive && y.i.announced;

/** Alerte sur les bouts muets de x dans ces liens ; aucune si x n'en a pas ou n'annonce aucun réseau (rip-no-network). */
function silentAlert(p: Project, x: Device, links: [End, End][], effect: string): Alert[] {
  const silent = links.flat().filter((e) => e.d === x && (e.i.passive || !e.i.announced));
  if (silent.length === 0 || !ripIfaces(p, x).some((i) => i.announced)) return [];
  const why = [...new Set(silent.map(({ i }) => {
    const reasons = [...(i.announced ? [] : [`a un réseau non annoncé (${i.network})`]), ...(i.passive ? ['est passive'] : [])];
    return `${i.iface} ${reasons.join(' et ')}`;
  }))].join(', ');
  const field = silent.some((e) => !e.i.announced) ? 'rip.excluded' : 'rip.passive';
  return [warning('rip-no-exchange', `${label(x)} : ${why} ; ${effect}`, x.id, at(x, field))];
}

function noExchange(p: Project): Alert[] {
  return neighbors(p).flatMap(({ a, b, links }) => {
    if (!ripActive(a) || !ripActive(b)) return [];
    /** Liens, vus de x vers l'autre bout, où x envoie ses routes. */
    const sent = (x: Device) => links.map(([e, f]): [End, End] => (e.d === x ? [e, f] : [f, e])).filter(sends);
    const ab = sent(a);
    const ba = sent(b);
    if (ab.length && ba.length) return [];
    if (!ab.length && !ba.length) {
      const none = (x: Device, y: Device) => silentAlert(p, x, links, `aucune route ne sera échangée en RIP avec ${label(y)}.`);
      return [...none(a, b), ...none(b, a)];
    }
    // Un seul sens passe : sur ses liens, les deux réseaux sont annoncés ; le bout qui n'envoie rien y est donc passif.
    const [x, y, received] = ab.length ? [b, a, ab] : [a, b, ba];
    return silentAlert(p, x, received, `${label(x)} n'enverra pas ses routes à ${label(y)} en RIP (il reçoit encore les siennes).`);
  });
}

const sameNet = (a: { ip: number; prefix: number }, b: { ip: number; prefix: number }): boolean =>
  a.prefix === b.prefix && networkOf(a.ip, a.prefix) === networkOf(b.ip, b.prefix);

function staticWins(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const d of active(p)) {
    const routes = (d.kind === 'router' ? d : switchL3(d))?.staticRoutes ?? [];
    routes.forEach((route, i) => {
      const c = writtenRoute(route);
      // Route par défaut, route non écrite ou réseau directement connecté : la statique ne remplace aucune route RIP.
      if (!c || c.prefix === 0 || l3WrittenSubnets(p, d).some((s) => sameNet(s, c))) return;
      const other = active(p).find((o) => o !== d && ripIfaces(p, o).some((x) => x.announced && sameNet(x.subnet, c)));
      if (!other) return;
      out.push(warning('rip-static-wins',
        `${label(d)} : la route statique vers ${formatIp(c.ip)}/${c.prefix} vise un réseau que ${label(other)} annonce en RIP ; la statique l'emporte (distance administrative 1 contre 120).`,
        d.id, at(d, `staticRoutes[${i}].network`)));
    });
  }
  return out;
}

function defaultMissing(p: Project): Alert[] {
  return active(p).filter((d) => ripConfig(d)?.defaultOriginate && !hasDefaultRoute(d)).map((d) => warning('rip-default-missing',
    `${label(d)} : la route par défaut doit être diffusée en RIP, mais aucune route par défaut n'est écrite ; « default-information originate » ne sera pas écrit.`,
    d.id, at(d, 'rip.defaultOriginate')));
}

function outside(p: Project): Alert[] {
  return active(p).flatMap((d) => {
    const ifaces = ripIfaces(p, d);
    return ifaces.flatMap((i) => {
      if (!i.outside || !i.announced) return [];
      const shared = ifaces.some((x) => x.network === i.network && !x.outside);
      if (!i.passive) {
        return [warning('rip-outside',
          `${label(d)} : ${i.iface} est une interface NAT outside annoncée et active : RIP parlerait au FAI. ${shared ? 'Rends-la passive' : `Décoche le réseau ${i.network}`}.`,
          d.id, at(d, shared ? 'rip.passive' : 'rip.excluded'))];
      }
      // Réseau de classe partagé avec une interface intérieure : il doit être annoncé, la passive suffit.
      if (shared) return [];
      return [warning('rip-outside',
        `${label(d)} : le réseau ${i.network} (${i.iface}, NAT outside) est annoncé : le réseau du FAI serait annoncé aux voisins. Décoche-le.`,
        d.id, at(d, 'rip.excluded'))];
    });
  });
}

export const ripRules: Rule[] = [
  { name: 'rip-no-network', run: noNetwork },
  { name: 'rip-routing-off', run: routingOff },
  { name: 'rip-address-class', run: addressClass },
  { name: 'rip-neighbor-off', run: neighborOff },
  { name: 'rip-no-exchange', run: noExchange },
  { name: 'rip-static-wins', run: staticWins },
  { name: 'rip-default-missing', run: defaultMissing },
  { name: 'rip-outside', run: outside },
];
