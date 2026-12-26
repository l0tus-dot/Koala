import { isHostAddress } from '../addressing/ip';
import { expandPortSpec, modelPorts } from '../catalog/ports';
import { l3WrittenSubnets, routedPortSet, switchL3 } from '../generators/cisco-ios/l3';
import { roasIds, roasSubInterfaces, validIface } from '../generators/cisco-ios/router-ifaces';
import type { Subnet } from '../generators/cisco-ios/router-ifaces';
import { configuredAccess, configuredTrunks, createdVlans, parkVlan } from '../generators/cisco-ios/switch';
import { deviceOf, during, ofProject } from '../model/memo';
import type { Device, Host, Project, SwitchDevice } from '../model/types';
import { isBuiltinVlan, isUsableVlanId } from '../model/vlan';
import { endpoint, linksOf } from '../validation/rules/links';
import { label, writtenMgmtCidr } from '../validation/util';
import type { Cable, Hop, Iface, Lan } from './types';

/* Commutation : jusqu'où va une trame dans son VLAN, d'après la configuration écrite. */

/** Calcul gardé pour un projet et une liste de câbles. */
export function ofCables<T>(compute: (p: Project, cables: Cable[]) => T): (p: Project, cables: Cable[]) => T {
  const kept = ofProject(() => new WeakMap<Cable[], { value: T }>());
  return (p, cables) => {
    const known = kept(p);
    let k = known.get(cables);
    if (!k) known.set(cables, k = { value: during(p, () => compute(p, cables)) });
    return k.value;
  };
}

/** Ce que fait un port ; auto : port de switch non configuré, prêt à devenir trunk si le port d'en face en est un. */
type Jack =
  | { mode: 'off' }
  | { mode: 'routed' }
  | { mode: 'access'; vlan: number; auto: boolean }
  /** written : null si tous les VLAN passent ; twice : trunk saisi deux fois. */
  | { mode: 'trunk'; native: number; written: number[] | null; twice: boolean }
  /** plain : l'interface physique est écrite aussi. */
  | { mode: 'roas'; ids: number[]; native: number | undefined; plain: boolean };

/** Où une trame arrive : un VLAN d'un switch (port null), une interface routée (vlan null) ou une sous-interface. */
type Node = { d: Device; vlan: number | null; port: string | null };
type End = { d: Device; port: string };
/** Prise occupée par un câble ; far : null si l'autre bout est illisible. */
type Plug = { cable: string; port: string; far: End | null };
type View = { d: Device; vlans: Set<number>; access: Map<string, number>; used: Set<string>; subnets: Subnet[]; links: ReturnType<typeof linksOf> };

const keyOf = (n: Node): string => `${n.d.id}|${n.port ?? ''}|${n.vlan ?? ''}`;
const same = (a: Node | null, b: Node): boolean => a !== null && keyOf(a) === keyOf(b);
const portOf = (d: Device, iface: string): string | null => {
  const ports = modelPorts(d.model, iface);
  return ports?.length === 1 ? ports[0] : null;
};
const push = <T>(m: Map<string, T[]>, key: string, x: T): void => {
  const list = m.get(key);
  if (list) list.push(x);
  else m.set(key, [x]);
};

/** Adresses écrites ; sans partie de niveau 3, un switch n'a que son adresse d'administration. */
function subnetsOf(p: Project, d: Device): Subnet[] {
  if (d.kind === 'router' || switchL3(d)) return l3WrittenSubnets(p, d);
  const c = writtenMgmtCidr(p, d);
  return c && d.mgmt && isUsableVlanId(d.mgmt.vlanId) && isHostAddress(c.ip, c.prefix)
    ? [{ ...c, what: "l'administration", source: { kind: 'mgmt', vlanId: d.mgmt.vlanId } }] : [];
}

function viewOf(p: Project, d: Device): View {
  const view: View = { d, vlans: new Set(), access: new Map(), used: new Set(), subnets: subnetsOf(p, d), links: linksOf(d) };
  if (d.kind === 'router') return view;
  const routed = routedPortSet(d);
  for (const a of configuredAccess(p, d)) for (const port of modelPorts(d.model, a.ports)!) {
    if (routed.has(port)) continue;
    // Deux lignes pour un port : la dernière écrite l'emporte, mais l'IOS a créé les deux VLAN.
    view.access.set(port, a.vlanId);
    view.vlans.add(a.vlanId);
  }
  for (const id of createdVlans(p, d)) view.vlans.add(id);
  // Une ligne saisie mais non écrite suffit à ne pas éteindre le port avec les inutilisés.
  for (const spec of [...d.access.map((a) => a.ports), ...d.trunks.map((t) => t.iface)]) expandPortSpec(spec)?.forEach((x) => view.used.add(x));
  return view;
}

/** Nom d'une interface tel qu'une application d'ACL le désigne (saisie comprise), et son port. */
function placeOf(d: Device, { source }: Subnet): Pick<Iface, 'name' | 'vlan' | 'port'> {
  if (source.kind === 'mgmt' || source.kind === 'svi') return { name: `Vlan${source.vlanId}`, vlan: source.vlanId, port: null };
  if (source.kind === 'roas') {
    const iface = d.kind === 'router' ? d.roas?.iface ?? '' : '';
    return { name: `${iface}.${source.vlanId}`, vlan: source.vlanId, port: portOf(d, iface) };
  }
  const iface = (d.kind === 'router' ? d.interfaces : d.l3?.routedPorts ?? [])[source.index].iface;
  return { name: iface, vlan: null, port: portOf(d, iface) };
}

/** Le réseau physique et ce que chaque port en fait. */
class Topology {
  private views = new Map<string, View>();
  private plugs = new Map<string, Plug[]>();
  private plugged = new Map<string, Host[]>();
  /** Prises citées par un lien du projet : sans câble dans la liste, le leur est coupé. */
  private described = new Set<string>();
  private jacks = new Map<string, Jack>();
  private ifaces = new Map<string, Iface[]>();

  constructor(private p: Project, cables: Cable[]) {
    for (const d of p.devices) {
      if (this.views.has(d.id)) continue;
      try {
        this.views.set(d.id, viewOf(p, d));
      } catch {
        // Équipement illisible (fichier abîmé) : il ne transmet rien, le reste du réseau est calculé quand même.
      }
    }
    for (const { d, links } of this.views.values()) for (const { iface, link } of links) {
      const to = deviceOf(p, link.deviceId);
      const [x, y] = [portOf(d, iface), to && portOf(to, link.iface)];
      if (to && to.id !== d.id && x && y) this.described.add(`${d.id}|${x}`).add(`${to.id}|${y}`);
    }
    for (const c of cables) {
      const [a, b] = [c.a, c.b].map(({ id, port }): End | null => {
        const d = deviceOf(p, id);
        const name = d && portOf(d, port);
        return d && name ? { d, port: name } : null;
      });
      if (a) push(this.plugs, a.d.id, { cable: c.id, port: a.port, far: b });
      if (b) push(this.plugs, b.d.id, { cable: c.id, port: b.port, far: a });
    }
    for (const h of p.hosts ?? []) {
      const d = deviceOf(p, h.link?.deviceId);
      const port = d && portOf(d, h.link!.iface);
      if (d && port) push(this.plugged, `${d.id}|${port}`, h);
    }
  }

  plugsOf(d: Device): Plug[] { return this.plugs.get(d.id) ?? []; }

  jack({ d, port }: End): Jack {
    const key = `${d.id}|${port}`;
    let j = this.jacks.get(key);
    if (!j) this.jacks.set(key, j = this.readJack(d, port));
    return j;
  }

  private readJack(d: Device, port: string): Jack {
    const view = this.views.get(d.id);
    if (!view) return { mode: 'off' };
    if (d.kind === 'router') {
      const plain = d.interfaces.some((i) => portOf(d, i.iface) === port);
      if (d.roas && validIface(d, d.roas.iface) && portOf(d, d.roas.iface) === port) {
        return { mode: 'roas', ids: roasSubInterfaces(this.p, d), native: roasIds(d).nativeVlan, plain };
      }
      // Une interface de routeur non écrite reste éteinte.
      return { mode: plain ? 'routed' : 'off' };
    }
    if (routedPortSet(d).has(port)) return { mode: 'routed' };
    const t = endpoint(d, port);
    if (t) {
      const twice = configuredTrunks(d).filter((x) => x.iface === port).length > 1;
      return { mode: 'trunk', native: isUsableVlanId(t.native) ? t.native : 1, written: t.written, twice };
    }
    const vlan = view.access.get(port);
    if (vlan !== undefined) return { mode: 'access', vlan, auto: false };
    return parkVlan(d) !== null && !view.used.has(port) ? { mode: 'off' } : { mode: 'access', vlan: 1, auto: true };
  }

  hasVlan(d: Device, vlan: number): boolean {
    return isBuiltinVlan(vlan) || this.views.get(d.id)?.vlans.has(vlan) === true;
  }

  /** Plusieurs câbles ou machines sur une même prise : on ne sait pas lequel est branché. */
  shared({ d, port }: End): boolean {
    return this.plugsOf(d).filter((x) => x.port === port).length + (this.plugged.get(`${d.id}|${port}`)?.length ?? 0) > 1;
  }

  /** Nœud où entre une trame reçue sur ce port avec cette étiquette (null : aucune) ; sending : nœud qui émet une telle trame. */
  at(j: Jack, { d, port }: End, tag: number | null, sending: boolean): Node | null {
    if (j.mode === 'off') return null;
    if (j.mode === 'routed') return tag === null ? { d, vlan: null, port } : null;
    if (j.mode === 'access') return tag === null ? { d, vlan: j.vlan, port: null } : null;
    if (sending && tag !== null && tag === j.native) return null;
    if (j.mode === 'trunk') {
      const vlan = tag ?? j.native;
      return (j.written?.includes(vlan) ?? true) && this.hasVlan(d, vlan) ? { d, vlan, port: null } : null;
    }
    const vlan = tag ?? j.native;
    if (vlan !== undefined) return j.ids.includes(vlan) ? { d, vlan, port } : null;
    return j.plain ? { d, vlan: null, port } : null;
  }

  /** Nœud où est branchée une machine : port d'accès ou port routé seulement. */
  hostNode(h: Host): { node: Node; sure: boolean } | null {
    const d = deviceOf(this.p, h.link?.deviceId);
    const port = d && portOf(d, h.link!.iface);
    if (!d || !port) return null;
    const j = this.jack({ d, port });
    const node = j.mode === 'access' || j.mode === 'routed' ? this.at(j, { d, port }, null, false) : null;
    return node && { node, sure: !this.shared({ d, port }) };
  }

  /** Machines branchées, par nœud. */
  private hostsByNode: Map<string, { id: string; sure: boolean }[]> | undefined;
  hostsAt(n: Node): { id: string; sure: boolean }[] {
    if (!this.hostsByNode) {
      this.hostsByNode = new Map();
      for (const h of this.p.hosts ?? []) {
        const on = this.hostNode(h);
        if (on) push(this.hostsByNode, keyOf(on.node), { id: h.id, sure: on.sure });
      }
    }
    return this.hostsByNode.get(keyOf(n)) ?? [];
  }

  /** drawn : une machine, ou un câble dont l'autre bout n'est pas éteint ; down : le câble décrit manque, ou mène à un port éteint. */
  private portState(d: Device, port: string): Iface['state'] {
    const key = `${d.id}|${port}`;
    const here = this.plugsOf(d).filter((x) => x.port === port);
    if (this.plugged.has(key) || here.some((x) => !x.far || this.jack(x.far).mode !== 'off')) return 'drawn';
    return here.length || this.described.has(key) ? 'down' : 'assumed';
  }

  /** Une SVI suit les ports qui portent son VLAN : il en faut un en service. */
  private sviState(sw: SwitchDevice, vlan: number): Iface['state'] {
    if (!this.hasVlan(sw, vlan)) return 'down';
    const carries = (port: string): boolean => {
      const j = this.jack({ d: sw, port });
      // Port non configuré face à un trunk : il en devient un (DTP), et porte tous les VLAN.
      if (j.mode === 'access' && j.auto && this.plugsOf(sw).some((x) => x.port === port && x.far && this.jack(x.far).mode === 'trunk')) return true;
      return j.mode === 'access' ? j.vlan === vlan : j.mode === 'trunk' && j.written?.includes(vlan) === true;
    };
    const ports = new Set([...this.views.get(sw.id)!.access.keys(), ...configuredTrunks(sw).map((t) => t.iface), ...this.plugsOf(sw).map((x) => x.port),
      ...(this.p.hosts ?? []).flatMap((h) => (h.link?.deviceId === sw.id ? portOf(sw, h.link.iface) ?? [] : []))]);
    const states = [...ports].filter(carries).map((port) => this.portState(sw, port));
    // Les ports non configurés sont dans le VLAN 1, sauf si la configuration les éteint.
    if (vlan === 1 && parkVlan(sw) === null) states.push('assumed');
    if (states.includes('drawn')) return 'drawn';
    return states.includes('assumed') ? 'assumed' : 'down';
  }

  ifacesOf(d: Device): Iface[] {
    let out = this.ifaces.get(d.id);
    if (!out) {
      out = (this.views.get(d.id)?.subnets ?? []).map((s): Iface => {
        const place = placeOf(d, s);
        const state = place.port !== null ? this.portState(d, place.port) : d.kind === 'switch' ? this.sviState(d, place.vlan!) : 'down';
        return { device: d.id, ip: s.ip, prefix: s.prefix, source: s.source, ...place, state };
      });
      this.ifaces.set(d.id, out);
    }
    return out;
  }

  /** Nœuds joints par ce câble. sure : le même VLAN dans les deux sens, entre deux ports qui s'accordent. */
  across(from: Node, plug: Plug & { far: End }): { node: Node; sure: boolean }[] {
    const here = { d: from.d, port: plug.port };
    let [a, b] = [this.jack(here), this.jack(plug.far)];
    const doubt = this.shared(here) || this.shared(plug.far)
      || (a.mode === 'trunk' && (a.twice || b.mode === 'access')) || (b.mode === 'trunk' && (b.twice || a.mode === 'access'));
    // Port non configuré face à un trunk : il négocie, et peut devenir un trunk lui aussi (DTP).
    const negotiated: Jack = { mode: 'trunk', native: 1, written: null, twice: false };
    if (a.mode === 'access' && a.auto && b.mode === 'trunk') a = negotiated;
    else if (b.mode === 'access' && b.auto && a.mode === 'trunk') b = negotiated;
    const out = new Map<string, { node: Node; go: boolean; back: boolean }>();
    const add = (node: Node | null, way: 'go' | 'back'): void => {
      if (!node) return;
      const x = out.get(keyOf(node)) ?? { node, go: false, back: false };
      x[way] = true;
      out.set(keyOf(node), x);
    };
    for (const tag of from.vlan === null ? [null] : [null, from.vlan]) {
      if (same(this.at(a, here, tag, true), from)) add(this.at(b, plug.far, tag, false), 'go');
      if (same(this.at(a, here, tag, false), from)) add(this.at(b, plug.far, tag, true), 'back');
    }
    return [...out.values()].map(({ node, go, back }) =>
      ({ node, sure: go && back && !doubt && (from.vlan === null || node.vlan === null || from.vlan === node.vlan) }));
  }

  /** Pourquoi rien ne passe par ce câble ; null si le nœud n'utilise pas ce port. */
  stop(from: Node, plug: Plug & { far: End }): Lan['stops'][number] | null {
    const here = { d: from.d, port: plug.port };
    const [a, b] = [this.jack(here), this.jack(plug.far)];
    if (a.mode !== 'trunk' && !same(this.at(a, here, null, true), from) && !(a.mode === 'roas' && from.port === plug.port)) return null;
    const say = (e: End, code: Lan['stops'][number]['code'], text: string) => ({ device: e.d.id, cable: plug.cable, code, text: `${label(e.d)} : ${text}` });
    const { far } = plug;
    if (a.mode === 'trunk' && a.written?.includes(from.vlan!) === false) return say(here, 'trunk-vlan', `le trunk ${plug.port} n'autorise pas le VLAN ${from.vlan}.`);
    const what = from.vlan === null ? 'le trafic' : `le VLAN ${from.vlan}`;
    if (b.mode === 'off') return say(far, 'trunk-vlan', `le port ${far.port} est éteint, ${what} n'y passe pas.`);
    if (b.mode === 'trunk') {
      const vlan = same(this.at(a, here, null, true), from) ? b.native : from.vlan!;
      return b.written?.includes(vlan) === false
        ? say(far, 'trunk-vlan', `le trunk ${far.port} n'autorise pas le VLAN ${vlan}.`)
        : say(far, 'vlan-missing', `le VLAN ${vlan} n'existe pas sur ce switch, il s'arrête au port ${far.port}.`);
    }
    if (b.mode === 'access') return say(far, 'trunk-vlan', `${far.port} est un port d'accès du VLAN ${b.vlan}, ${what} n'y entre pas.`);
    return say(far, 'trunk-vlan', from.vlan === null ? `${far.port} n'a pas d'interface pour ce trafic.` : `${far.port} n'a pas de sous-interface pour le VLAN ${from.vlan}.`);
  }
}

const topology = ofCables((p, cables) => new Topology(p, cables));

/** Interfaces IP écrites d'un équipement, et leur état avec ces câbles. */
export function ifacesOf(project: Project, cables: Cable[], d: Device): Iface[] {
  return topology(project, cables).ifacesOf(d);
}

/** Ce qu'une machine ou une interface joint sans routage (elle-même exceptée), par le plus court chemin. */
export function lanOf(project: Project, cables: Cable[], from: { kind: 'host'; id: string } | { kind: 'iface'; iface: Iface }): Lan {
  const lan: Lan = { ifaces: [], hosts: [], stops: [], loop: false };
  // Un projet vivant n'est pas gardé : sans during, chaque question au réseau relirait tout.
  return during(project, () => {
    const t = topology(project, cables);
    const start = startOf(project, t, from);
    if (!start) return lan;
    type Reached = { node: Node; path: Hop[]; sure: boolean };
    const first: Reached = { node: start.node, path: [{ device: start.node.d.id }], sure: start.sure };
    const seen = new Map([[keyOf(first.node), first]]);
    const queue = [first];
    const bridges = new Set<string>();
    let switches = 0;
    for (const x of queue) {
      const { node, path } = x;
      if (node.port === null) switches++;
      for (const iface of t.ifacesOf(node.d)) {
        if (iface.vlan !== node.vlan || iface.port !== node.port || iface.state === 'down') continue;
        if (from.kind === 'iface' && iface.device === from.iface.device && iface.ip === from.iface.ip) continue;
        lan.ifaces.push({ iface, path, sure: x.sure });
      }
      for (const h of t.hostsAt(node)) if (from.kind !== 'host' || h.id !== from.id) lan.hosts.push({ id: h.id, path, sure: x.sure && h.sure });
      // Un routeur ne prolonge pas le VLAN : on n'en repart que s'il est le départ.
      if (node.port !== null && x !== first) continue;
      for (const plug of t.plugsOf(node.d)) {
        if (!plug.far || (node.port !== null && plug.port !== node.port)) continue;
        const on = { ...plug, far: plug.far };
        const next = t.across(node, on);
        const stop = next.length ? null : t.stop(node, on);
        if (stop) lan.stops.push(stop);
        for (const { node: to, sure } of next) {
          if (node.port === null && to.port === null) bridges.add([plug.cable, ...[keyOf(node), keyOf(to)].sort()].join(' '));
          const known = seen.get(keyOf(to));
          const hop: Reached = { node: to, path: [...path, { device: to.d.id, cable: plug.cable }], sure: x.sure && sure };
          if (!known) {
            seen.set(keyOf(to), hop);
            queue.push(hop);
          } else if (!known.sure && hop.sure && known.path.length === hop.path.length) Object.assign(known, hop);
        }
      }
    }
    lan.loop = bridges.size >= switches && switches > 0;
    return lan;
  });
}

function startOf(p: Project, t: Topology, from: Parameters<typeof lanOf>[2]): { node: Node; sure: boolean } | null {
  if (from.kind === 'host') {
    const h = p.hosts?.find((x) => x.id === from.id);
    return h ? t.hostNode(h) : null;
  }
  const { iface } = from;
  const d = deviceOf(p, iface.device);
  return d && iface.state !== 'down' ? { node: { d, vlan: iface.vlan, port: iface.port }, sure: true } : null;
}
