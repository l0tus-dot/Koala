import { inNetwork, networkOf, parseIp } from '../addressing/ip';
import { aclTargets, deviceAcls, liveAcls } from '../generators/cisco-ios/acl';
import { isRejectedHop, l3Active, ownAddresses, switchL3, writtenRoute } from '../generators/cisco-ios/l3';
import { ripActive, ripConfig, ripIfaces, type RipIface } from '../generators/cisco-ios/rip';
import type { Acl, Device, Project, SwitchDevice } from '../model/types';
import { decide, type Verdict } from '../validation/acl-match';
import { bindingsOf } from '../validation/rules/acl';
import { sends } from '../validation/rules/rip';
import { ifacesOf, lanOf, ofCables } from './switching';
import type { Cable, Iface, Route } from './types';

/* Tables de routage une fois RIP stabilisé, d'après la configuration écrite. */

type Net = { ip: number; prefix: number };
type Static = Net & { hop: number };
/** Équipement qui route : ses interfaces en service, ses routes connectées et ses routes statiques écrites. */
type Router = { d: Device; ifaces: Iface[]; connected: Route[]; rows: Static[] };

const destOf = (r: Net): number => r.ip * 64 + r.prefix;
const RIP_GROUP = 0xe0000009; // 224.0.0.9
const RIP_MAX = 15;

/** Routes qui mènent à cette adresse : préfixe le plus long, tous les chemins à égalité. */
export function lookup(routes: Route[], dst: number): Route[] {
  const hits = routes.filter((r) => inNetwork(dst, r.ip, r.prefix));
  const best = hits.reduce((n, r) => Math.max(n, r.prefix), 0);
  return hits.filter((r) => r.prefix === best);
}

const connectedTo = (iface: Iface): Route =>
  ({ ip: networkOf(iface.ip, iface.prefix), prefix: iface.prefix, from: 'C', via: null, iface, metric: 0, sure: true });

/** Un switch qui ne route pas se comporte comme une machine : son réseau d'administration et sa passerelle. */
function managed(p: Project, sw: SwitchDevice, ifaces: Iface[]): Route[] {
  const iface = ifaces.find((i) => i.port === null && i.vlan === sw.mgmt?.vlanId);
  if (!iface) return [];
  const net = connectedTo(iface);
  const gw = parseIp(sw.mgmt!.defaultGateway);
  return gw === null || isRejectedHop(gw, [iface.ip]) || !inNetwork(gw, net.ip, net.prefix) ? [net]
    : [net, { ip: 0, prefix: 0, from: 'S', via: gw, iface, metric: 0, sure: true }];
}

/** Routes statiques écrites, celle par défaut comprise ; une destination déjà connectée l'emporte sur elles. */
function rowsOf(p: Project, d: Device, connected: Route[]): Static[] {
  const r = d.kind === 'router' ? d : switchL3(d)!;
  const own = ownAddresses(p, d);
  const def = parseIp(r.defaultRoute);
  const taken = new Set(connected.map(destOf));
  return [...r.staticRoutes.flatMap((x) => writtenRoute(x) ?? []), ...(def === null ? [] : [{ ip: 0, prefix: 0, hop: def }])]
    .filter((s) => !isRejectedHop(s.hop, own) && !taken.has(destOf(s)));
}

const signature = (rs: Route[]): string => rs.map((r) => `${destOf(r)} ${r.via} ${r.iface.name} ${r.sure}`).join('|');

/** Routes statiques installées : celles dont le prochain saut est joint par une autre route, ramenées au voisin réel. */
function installed({ connected, rows }: Router, learned: Route[]): Route[] {
  let out: Route[] = [];
  // Chaque tour en installe au moins une de plus, ou n'y change rien.
  for (let n = rows.length; rows.length && n >= 0; n--) {
    const taken = new Set(out.map(destOf));
    const known = [...connected, ...out, ...learned.filter((r) => !taken.has(destOf(r)))];
    const next = new Map<string, Route>();
    for (const s of rows) {
      for (const by of lookup(known.filter((r) => destOf(r) !== destOf(s)), s.hop)) {
        // Prochain saut dans la destination même, joint par une route plus large : une fois installée, elle se cacherait elle-même.
        const hidden = inNetwork(s.hop, s.ip, s.prefix) && by.prefix < s.prefix;
        const r: Route = { ip: s.ip, prefix: s.prefix, from: 'S', via: by.via ?? s.hop, iface: by.iface, metric: 0, sure: by.sure && by.prefix > 0 && !hidden };
        next.set(`${destOf(r)} ${r.via} ${r.iface.name}`, r);
      }
    }
    const routes = [...next.values()];
    if (signature(routes) === signature(out)) break;
    out = routes;
  }
  return out;
}

/** ACL en vigueur sur l'interface : la dernière application écrite, puis l'ACL qui reste sous cette référence. */
export function aclAt(p: Project, d: Device, iface: string, dir: 'in' | 'out'): { acl: Acl; path: string } | null {
  if (!aclTargets(p, d).includes(iface)) return null;
  const refs = new Map(deviceAcls(d).map(({ acl, ref }) => [acl.id, ref]));
  const j = bindingsOf(d).findLastIndex((b) => b.iface === iface && b.direction === dir && refs.has(b.aclId));
  if (j < 0) return null;
  const ref = refs.get(bindingsOf(d)[j].aclId);
  const acl = deviceAcls(d).find((x) => x.ref === ref && liveAcls(d).has(x.acl))?.acl;
  return acl ? { acl, path: `aclBindings[${j}].aclId` } : null;
}

/** Ce verdict d'ACL laisse passer ; une ACL vide aussi. */
export const lets = (acl: Acl, v: Verdict): boolean => v.kind === 'empty' || (v.kind === 'rule' && acl.rules[v.k].action === 'permit');

/** L'ACL en entrée de cette interface rejette les mises à jour RIP de ce voisin. */
function refused(p: Project, d: Device, iface: Iface, src: number): boolean {
  const acl = aclAt(p, d, iface.name, 'in')?.acl;
  return !!acl && !lets(acl, decide(acl, { src, dst: RIP_GROUP, protocol: 'udp', port: 520 }));
}

/** x envoie ses routes à y, interface de l'équipement `to`. */
type Feed = { to: string; x: Iface; y: Iface; sure: boolean };
type Rip = { feeds: Map<string, Feed[]>; announced: Map<string, Iface[]> };

function ripOf(p: Project, cables: Cable[], routers: Map<string, Router>): Rip {
  const on = new Map<Iface, { d: Device; i: RipIface }>();
  const announced = new Map<string, Iface[]>();
  for (const { d, ifaces } of routers.values()) {
    if (!ripActive(d)) continue;
    for (const i of ripIfaces(p, d)) {
      const iface = ifaces.find((x) => x.ip === i.subnet.ip);
      if (!iface || !i.announced) continue;
      on.set(iface, { d, i });
      announced.set(d.id, [...announced.get(d.id) ?? [], iface]);
    }
  }
  const feeds = new Map<string, Feed[]>();
  for (const [y, me] of on) {
    for (const { iface: x, sure } of lanOf(p, cables, { kind: 'iface', iface: y }).ifaces) {
      const other = on.get(x);
      if (!other || other.d === me.d || x.ip === y.ip || !sends([other, me]) || refused(p, me.d, y, x.ip)) continue;
      feeds.set(x.device, [...feeds.get(x.device) ?? [], { to: y.device, x, y, sure }]);
    }
  }
  return { feeds, announced };
}

/** Routes apprises : chaque réseau s'étend de voisin en voisin, un saut à la fois, donc le premier arrivé est le plus court. */
function learn({ feeds, announced }: Rip, routers: Map<string, Router>, statics: Map<string, Route[]>): Map<string, Route[]> {
  type Source = { id: string; out: Iface[]; sure: boolean };
  const nets = new Map<number, Net & { sources: Source[] }>();
  const announce = (net: Net, source: Source): void => {
    const known = nets.get(destOf(net)) ?? { ip: net.ip, prefix: net.prefix, sources: [] };
    known.sources.push(source);
    nets.set(destOf(net), known);
  };
  /** Destinations mieux connues que par RIP : ni apprises, ni donc transmises. */
  const better = new Map<string, Set<number>>();
  for (const [id, { d, connected }] of routers) {
    const own = statics.get(id)!;
    better.set(id, new Set([...connected, ...own].map(destOf)));
    for (const iface of announced.get(id) ?? []) announce(connectedTo(iface), { id, out: [iface], sure: true });
    const def = own.filter((r) => r.prefix === 0);
    if (def.length && announced.has(id) && ripConfig(d)?.defaultOriginate) announce({ ip: 0, prefix: 0 }, { id, out: [], sure: def.some((r) => r.sure) });
  }
  const out = new Map<string, Route[]>([...routers.keys()].map((id) => [id, []]));
  for (const [dest, { ip, prefix, sources }] of nets) {
    const done = new Set<string>();
    let front = sources;
    for (let metric = 1; metric <= RIP_MAX && front.length; metric++) {
      const next = new Map<string, Route[]>();
      for (const s of front) {
        for (const { to, x, y, sure } of feeds.get(s.id) ?? []) {
          // Horizon partagé : une route n'est jamais renvoyée par l'interface qui y mène.
          if (s.out.includes(x) || done.has(to) || better.get(to)!.has(dest)) continue;
          const route: Route = { ip, prefix, from: 'R', via: x.ip, iface: y, metric, sure: s.sure && sure };
          const known = next.get(to);
          if (known) known.push(route);
          else next.set(to, [route]);
        }
      }
      front = [...next].map(([id, routes]) => {
        done.add(id);
        out.get(id)!.push(...routes);
        return { id, out: routes.map((r) => r.iface), sure: routes.some((r) => r.sure) };
      });
    }
  }
  return out;
}

/** Table de chaque équipement, par identifiant : connectées, statiques, puis RIP. */
export const tables: (project: Project, cables: Cable[]) => Map<string, Route[]> = ofCables((p, cables) => {
  const out = new Map<string, Route[]>();
  const routers = new Map<string, Router>();
  for (const d of p.devices) {
    if (out.has(d.id)) continue;
    const ifaces = ifacesOf(p, cables, d).filter((i) => i.state !== 'down');
    if (d.kind === 'switch' && !l3Active(d)) {
      out.set(d.id, managed(p, d, ifaces));
      continue;
    }
    out.set(d.id, []);
    if (!ifaces.length) continue;
    const connected = ifaces.map(connectedTo);
    routers.set(d.id, { d, ifaces, connected, rows: rowsOf(p, d, connected) });
  }
  const rip = ripOf(p, cables, routers);
  const solve = (learned?: Map<string, Route[]>) => new Map([...routers].map(([id, r]) => [id, installed(r, learned?.get(id) ?? [])]));
  let statics = solve();
  let learned = learn(rip, routers, statics);
  // Un prochain saut peut être appris en RIP, et une route statique change ce que RIP transmet : on recommence jusqu'à ne plus rien changer.
  let stable = false;
  for (let n = 0; n < 8 && !stable; n++) {
    const again = solve(learned);
    stable = [...again].every(([id, rs]) => signature(rs) === signature(statics.get(id)!));
    if (stable) break;
    statics = again;
    learned = learn(rip, routers, statics);
  }
  for (const [id, { connected }] of routers) {
    const found = [...statics.get(id)!, ...learned.get(id)!];
    // Les deux se défont l'une l'autre sans fin : le vrai réseau non plus ne se stabiliserait pas.
    out.set(id, [...connected, ...(stable ? found : found.map((r) => ({ ...r, sure: false })))]);
  }
  return out;
});
