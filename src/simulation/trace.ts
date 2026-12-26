import { broadcastOf, formatIp, inNetwork, isHostAddress, isPrivateIp, networkOf, parseCidr, parseIp } from '../addressing/ip';
import { deviceAcls, ruleText } from '../generators/cisco-ios/acl';
import { l3Active } from '../generators/cisco-ios/l3';
import { natAclWritten } from '../generators/cisco-ios/router-ifaces';
import { natOutsideIface, staticLine } from '../generators/cisco-ios/router';
import { deviceOf, during } from '../model/memo';
import type { Device, Host, Project, RouterDevice } from '../model/types';
import { decide, netOf, type Packet } from '../validation/acl-match';
import { hostNet } from '../validation/host-net';
import { aclName } from '../validation/rules/acl';
import { relays, writtenRanges, type Range } from '../validation/rules/dhcp';
import { label } from '../validation/util';
import { aclAt, lets, lookup, tables } from './routing';
import { ifacesOf, lanOf, ofCables } from './switching';
import type { Cable, Flow, Hop, Iface, Lan, Route, Step, Stop, Trace } from './types';

/* Trajet d'un paquet, aller puis retour, d'après la configuration écrite. Dans le doute, « impossible à dire ». */

/** Adresse d'Internet quelconque (réservée à la documentation : aucun projet ne s'en sert). */
const INTERNET = parseIp('198.51.100.10')!;
const DHCP: Packet = { src: 0, dst: 0xffffffff, protocol: 'udp', port: 67 };
/** Équipements traversés au plus, comme la durée de vie d'un paquet. */
const MAX_HOPS = 32;
/** Couples d'adresses DHCP essayés au plus ; au-delà, on ne se prononce pas. */
const MAX_CASES = 400;
/** Passages par un équipement pour un test, chemins à égalité et adresses essayées réunis : sans cette limite, ils doublent à chaque saut. */
const MAX_WALK = 4000;

/** Traduction créée à l'aller : l'adresse privée et l'adresse publique qui la remplace. */
type Session = { device: string; local: number; pub: number };
type Ctx = { way: 'out' | 'back'; steps: Step[]; notes: Set<string>; sessions: Session[]; hops: number; walk: { left: number }; doubt: string | null };
type End =
  | { kind: 'host'; host: Host; pkt: Packet }
  | { kind: 'device'; d: Device; pkt: Packet }
  | { kind: 'exit'; d: Device; iface: Iface; pkt: Packet }
  | { kind: 'stop'; stop: Stop }
  | { kind: 'unknown'; why: string };
/** hosts : machines qui portent chaque adresse ; plusieurs si elle est saisie en double. */
type Net = { p: Project; cables: Cable[]; hosts: Map<number, Host[]> };
/** Adresses possibles d'une machine, ou ce qui l'empêche d'en avoir une. */
type Address = { ranges: Range[] } | { stop: Omit<Stop, 'way'> } | { why: string };

/** Adresse écrite pour l'étudiant : celle d'essai d'Internet ne lui dirait rien. */
const say = (ip: number): string => (ip === INTERNET ? 'Internet' : formatIp(ip));
const within = (ip: number, n: { ip: number; prefix: number }): boolean => inNetwork(ip, networkOf(n.ip, n.prefix), n.prefix);
const unknown = (why: string): End => ({ kind: 'unknown', why });
const step = (c: Ctx, at: string | null, text: string, cable?: string): void => { c.steps.push({ at, text, ...(cable && { cable }) }); };

const roleOf = (d: Device, i: Iface): 'inside' | 'outside' | undefined =>
  d.kind !== 'router' ? undefined : i.source.kind === 'iface' ? d.interfaces[i.source.index].nat : d.roas?.natInside ? 'inside' : undefined;

function filter(net: Net, d: Device, i: Iface, dir: 'in' | 'out', pkt: Packet, way: Stop['way']): Stop | null {
  const on = aclAt(net.p, d, i.name, dir);
  if (!on) return null;
  const v = decide(on.acl, pkt);
  if (lets(on.acl, v)) return null;
  const where = `${label(d)}, ${dir === 'in' ? 'en entrée' : 'en sortie'} de ${i.name}`;
  if (v.kind === 'unreadable') return { kind: 'fault', way, at: d.id, code: 'acl-unreadable', text: `${where} : ${aclName(on.acl)} n'a pas de type lisible et refuse tout.`, path: on.path };
  const why = v.kind === 'rule' ? `la règle ${v.k + 1} (« ${ruleText(on.acl, on.acl.rules[v.k])} »)` : 'le refus invisible de la fin';
  return { kind: 'rule', way, at: d.id, code: 'acl', text: `${where} : ${aclName(on.acl)} arrête le paquet, par ${why}.`, path: on.path };
}

/* NAT */

type Mapping = { local: number; pub: number; protocol: 'ip' | 'tcp' | 'udp'; localPort: number | null; pubPort: number | null };
const mappings = (d: Device): Mapping[] => (d.kind !== 'router' ? [] : (d.nat?.statics ?? []).flatMap((s) =>
  staticLine(s) === null ? [] : [{ local: parseIp(s.localIp)!, pub: parseIp(s.publicIp)!, protocol: s.protocol, localPort: s.localPort, pubPort: s.publicPort }]));

/** Adresse publique donnée à une source qui sort ; null si aucune traduction ne la vise. */
function translated(d: RouterDevice, src: number): number | null {
  const fixed = mappings(d).find((m) => m.protocol === 'ip' && m.local === src);
  if (fixed) return fixed.pub;
  const out = natAclWritten(d) === null ? undefined : natOutsideIface(d);
  const pub = parseCidr(out?.ip ?? '');
  const covered = d.nat?.sources.some((s) => { const c = parseCidr(s); return c !== null && within(src, c); });
  return pub && covered ? pub.ip : null;
}

/* Réseau local */

/** Endroit où le VLAN s'arrête sur le chemin de la cible : le câble qui manque des deux côtés. */
function breakOf(net: Net, lan: Lan, ip: number): Lan['stops'][number] | undefined {
  const host = net.hosts.get(ip)?.[0];
  const iface = net.p.devices.flatMap((d) => ifacesOf(net.p, net.cables, d)).find((i) => i.ip === ip);
  const far = host ? lanOf(net.p, net.cables, { kind: 'host', id: host.id }) : iface && lanOf(net.p, net.cables, { kind: 'iface', iface });
  return lan.stops.find((s) => far?.stops.some((x) => x.cable === s.cable));
}

/** Suit les switchs jusqu'à l'arrivée ; le dernier équipement est décrit par celui qui l'appelle. */
function follow(net: Net, c: Ctx, lan: Lan, found: { path: Hop[]; sure: boolean }, from: string | null, last: string | null): void {
  if (!found.sure) c.doubt ??= 'deux ports reliés ne sont pas réglés de la même façon (VLAN natif, étiquetage ou prise partagée).';
  if (lan.loop) c.notes.add('Plusieurs chemins existent entre les switchs : celui-ci est un des chemins possibles.');
  for (const h of found.path) {
    if (h.device === from && !h.cable) continue;
    step(c, h.device, h.device === last ? '' : `${label(deviceOf(net.p, h.device)!)} transmet dans le même VLAN.`, h.cable);
  }
}

/** Cherche une adresse dans le réseau local, puis y remet le paquet. from : équipement qui émet, null pour une machine. */
function deliver(net: Net, c: Ctx, lan: Lan, ip: number, pkt: Packet, from: Device | null): End | null {
  const host = net.hosts.get(ip)?.find((h) => lan.hosts.some((x) => x.id === h.id));
  if (host) {
    const machine = lan.hosts.find((x) => x.id === host.id)!;
    follow(net, c, lan, machine, from?.id ?? null, null);
    step(c, host.id, `${host.name} reçoit le paquet.`);
    // Une machine ne transmet pas : elle ne répond que pour son adresse, et seulement si le port la lui permet.
    if (ip !== pkt.dst) return unknown(`l'adresse ${formatIp(ip)}, par où le paquet doit passer, est celle de la machine ${host.name}.`);
    const a = addressOf(net.p, net.cables)(host);
    if ('stop' in a) return { kind: 'stop', stop: { ...a.stop, way: c.way } };
    if ('why' in a) return unknown(a.why);
    return { kind: 'host', host, pkt };
  }
  const near = lan.ifaces.filter((x) => x.iface.ip === ip && x.iface.state !== 'down');
  // Adresse publique d'un NAT statique : le routeur répond pour elle, même si aucune interface ne la porte.
  const proxy = near[0] ?? lan.ifaces.find((x) => {
    const d = deviceOf(net.p, x.iface.device)!;
    return x.iface.state !== 'down' && roleOf(d, x.iface) === 'outside' && mappings(d).some((m) => m.pub === ip);
  });
  if (!proxy) return null;
  if (near.length > 1) c.doubt ??= `l'adresse ${formatIp(ip)} est portée par plusieurs équipements.`;
  follow(net, c, lan, proxy, from?.id ?? null, proxy.iface.device);
  return enter(net, c, deviceOf(net.p, proxy.iface.device)!, proxy.iface, pkt);
}

const describe = (c: Ctx, d: Device, text: string): void => {
  const last = c.steps.at(-1);
  if (last?.at === d.id) last.text = [last.text, text].filter(Boolean).join(' ');
  else step(c, d.id, text);
};
const stopAt = (c: Ctx, d: Device | null, kind: Stop['kind'], code: string, text: string, path?: string): End => {
  if (d) describe(c, d, 'Le paquet s\'arrête ici.');
  return { kind: 'stop', stop: { kind, way: c.way, at: d?.id ?? null, code, text, ...(path && { path }) } };
};

/* Équipement qui route */

function enter(net: Net, c: Ctx, d: Device, i: Iface, got: Packet): End {
  const { p } = net;
  let pkt = got;
  const refused = filter(net, d, i, 'in', pkt, c.way);
  if (refused) {
    describe(c, d, 'Le paquet s\'arrête ici.');
    return { kind: 'stop', stop: refused };
  }
  const pubs = mappings(d).filter((m) => m.pub === pkt.dst);
  if (roleOf(d, i) === 'outside') {
    const back = c.sessions.find((s) => s.device === d.id && s.pub === pkt.dst);
    const m = pubs.find((x) => x.protocol === 'ip' || (x.protocol === pkt.protocol && x.pubPort === pkt.port));
    if (c.way === 'back' && back) {
      describe(c, d, `${label(d)} remet l'adresse d'origine ${formatIp(back.local)} (NAT).`);
      pkt = { ...pkt, dst: back.local };
    } else if (m) {
      c.sessions.push({ device: d.id, local: m.local, pub: m.pub });
      describe(c, d, `${label(d)} traduit ${formatIp(m.pub)} en ${formatIp(m.local)} (NAT statique).`);
      pkt = { ...pkt, dst: m.local, port: m.localPort ?? pkt.port };
    } else if (pubs.length && pkt.protocol === 'icmp') {
      return unknown(`${label(d)} peut répondre lui-même au ping de ${formatIp(pkt.dst)} : seuls des ports de cette adresse sont traduits.`);
    } else if (pubs.length) {
      return stopAt(c, d, 'nat', 'nat-port', `${label(d)} : aucun NAT statique ne traduit ce port de ${formatIp(pkt.dst)}.`);
    }
  } else if (pubs.length && (pkt.protocol !== 'icmp' || !ownIp(net, d, pkt.dst))) {
    return stopAt(c, d, 'nat', 'nat-hairpin', `${label(d)} : le NAT statique ne traduit ${formatIp(pkt.dst)} que pour ce qui arrive de l'extérieur. Depuis l'intérieur, utilise l'adresse privée du serveur.`);
  }
  if (ownIp(net, d, pkt.dst)) {
    describe(c, d, `${label(d)} reçoit le paquet.`);
    return { kind: 'device', d, pkt };
  }
  if (d.kind === 'switch' && !l3Active(d)) {
    return stopAt(c, d, 'fault', 'routing-off', `${label(d)} est la passerelle, mais ne route pas entre les réseaux (« ip routing » absent).`, 'l3.ipRouting');
  }
  return forward(net, c, d, i, pkt, tables(p, net.cables).get(d.id) ?? []);
}

const ownIp = (net: Net, d: Device, ip: number): boolean => ifacesOf(net.p, net.cables, d).some((i) => i.ip === ip && i.state !== 'down');

/** inn : interface d'arrivée, null si l'équipement émet lui-même. */
function forward(net: Net, c: Ctx, d: Device, inn: Iface | null, pkt: Packet, table: Route[]): End {
  if (++c.hops > MAX_HOPS) return stopAt(c, d, 'fault', 'loop', `Le paquet tourne en rond : ${label(d)} le renvoie vers un équipement déjà traversé.`);
  if (--c.walk.left < 0) return unknown('trop de chemins aussi courts se croisent.');
  let routes = lookup(table, pkt.dst);
  // Sans « ip routing », un switch joint quand même les réseaux de ses propres interfaces.
  if (!inn && d.kind === 'switch' && !l3Active(d)) {
    const near = ifacesOf(net.p, net.cables, d).filter((i) => i.state !== 'down' && within(pkt.dst, i));
    if (near.length) routes = near.map((iface) => ({ ip: networkOf(iface.ip, iface.prefix), prefix: iface.prefix, from: 'C', via: null, iface, metric: 0, sure: true }));
  }
  if (!routes.length) return stopAt(c, d, 'fault', 'no-route', `${label(d)} n'a aucune route vers ${say(pkt.dst)}.`);
  // Chemins à égalité : chacun est suivi, sur sa propre copie.
  const tries = routes.map((r) => {
    const own: Ctx = routes.length === 1 ? c : { ...c, steps: c.steps.map((s) => ({ ...s })), sessions: [...c.sessions], notes: new Set(c.notes) };
    return { own, end: out(net, own, d, inn, pkt, r) };
  });
  const [{ own, end }] = tries;
  if (tries.length === 1) return end;
  Object.assign(c, own);
  // Même arrivée, mais une autre sortie ou une autre adresse traduite : la réponse peut changer, ce n'est pas le même résultat.
  const sort = (e: End): string => (e.kind === 'stop' ? `${e.stop.kind} ${e.stop.at}` : e.kind === 'unknown' ? e.kind
    : `${e.kind} ${e.pkt.src}${e.kind === 'exit' ? ` ${e.d.id} ${e.iface.name}` : ''}`);
  if (tries.some((t) => sort(t.end) !== sort(end))) return unknown(`${label(d)} a plusieurs chemins aussi courts vers ${say(pkt.dst)}, et ils ne donnent pas le même résultat.`);
  c.doubt ??= tries.find((t) => t.own.doubt)?.own.doubt ?? null;
  c.notes.add('Plusieurs chemins sont aussi courts : celui-ci est un des chemins possibles.');
  return end;
}

function out(net: Net, c: Ctx, d: Device, inn: Iface | null, got: Packet, r: Route): End {
  let pkt = got;
  if (!r.sure) c.doubt ??= `${label(d)} n'aura peut-être pas sa route vers ${say(pkt.dst)} : elle dépend d'un lien, d'un voisin ou d'un prochain saut que Koala ne peut pas garantir (par exemple, un prochain saut joint seulement par la route par défaut).`;
  const to = r.iface;
  const leaving = roleOf(d, to) === 'outside';
  describe(c, d, r.via === null
    ? `${label(d)} est relié à ce réseau : il envoie par ${to.name}.`
    : `${label(d)} envoie vers ${formatIp(r.via)} par ${to.name}${r.from === 'R' ? ' (route apprise par RIP)' : r.prefix === 0 ? ' (route par défaut)' : ' (route statique)'}.`);
  if (d.kind === 'router' && inn && roleOf(d, inn) === 'inside' && leaving) {
    const known = c.sessions.find((s) => s.device === d.id && s.local === pkt.src);
    const pub = known?.pub ?? translated(d, pkt.src);
    if (pub !== null) {
      if (!known && to.name !== natOutsideIface(d)?.iface) c.doubt ??= `${label(d)} a plusieurs interfaces « outside », et le PAT n'en sert qu'une.`;
      if (!known) c.sessions.push({ device: d.id, local: pkt.src, pub });
      describe(c, d, `Il remplace ${formatIp(pkt.src)} par ${formatIp(pub)} (NAT).`);
      pkt = { ...pkt, src: pub };
    }
  }
  // Réponse d'un serveur publié par un port, visé par son adresse privée : l'IOS la traduit peut-être quand même.
  if (c.way === 'back' && inn && leaving && pkt === got && mappings(d).some((m) => m.local === pkt.src && m.protocol === pkt.protocol)) {
    c.doubt ??= `${label(d)} peut traduire la réponse de ${formatIp(pkt.src)}, visé ici par son adresse privée.`;
  }
  // L'IOS ne filtre pas en sortie ce qu'il émet lui-même.
  const refused = inn ? filter(net, d, to, 'out', pkt, c.way) : null;
  if (refused) {
    describe(c, d, 'Le paquet s\'arrête ici.');
    return { kind: 'stop', stop: refused };
  }
  const next = r.via ?? pkt.dst;
  const lan = lanOf(net.p, net.cables, { kind: 'iface', iface: to });
  const end = deliver(net, c, lan, next, pkt, d);
  if (end) return end;
  const cut = breakOf(net, lan, next);
  if (cut) return stopAt(c, d, 'fault', cut.code, cut.text);
  // Rien de dessiné en face : le paquet quitte le projet.
  if ((leaving && !lan.ifaces.length && !lan.hosts.length) || (r.via !== null && to.state === 'assumed')) {
    if (isPrivateIp(pkt.dst) || net.hosts.has(pkt.dst)) {
      return stopAt(c, d, 'fault', 'leaks', `${label(d)} n'a pas de route précise vers ${say(pkt.dst)} : il l'envoie vers l'extérieur, où elle est introuvable.`);
    }
    return { kind: 'exit', d, iface: to, pkt };
  }
  return stopAt(c, d, 'fault', 'nobody', `Aucune machine ni aucun équipement dessiné ne porte l'adresse ${say(next)} derrière ${to.name} de ${label(d)}.`);
}

/* Départ d'une machine */

const routing = (p: Project): boolean => p.devices.some((d) => d.kind === 'router' || l3Active(d));

function leave(net: Net, c: Ctx, h: Host, pkt: Packet): End {
  const { p, cables } = net;
  const n = hostNet(p, h);
  const lan = lanOf(p, cables, { kind: 'host', id: h.id });
  step(c, h.id, `${h.name} envoie le paquet.`);
  const stop = (kind: Stop['kind'], code: string, text: string, at: string | null = h.id): End => ({ kind: 'stop', stop: { kind, way: c.way, at, code, text } });
  const local = within(pkt.dst, n.net!);
  if (!local && n.gateway === null) return stop('isolation', 'no-gateway', `${h.name} n'a pas de passerelle : il ne peut joindre que son propre réseau.`);
  const next = local ? pkt.dst : n.gateway!;
  const end = deliver(net, c, lan, next, pkt, null);
  if (end) return end;
  const cut = breakOf(net, lan, next);
  if (cut) return stop('fault', cut.code, cut.text, cut.device);
  if (local) return stop('fault', 'nobody', `Aucune machine ni aucun équipement dessiné ne porte l'adresse ${say(next)} dans le réseau de ${h.name}.`);
  return routing(p)
    ? stop('fault', 'gateway-missing', `Aucun équipement joignable ne porte la passerelle ${formatIp(next)} de ${h.name}.`)
    : stop('isolation', 'no-router', 'Aucun équipement ne route entre les réseaux de ce projet.');
}

/* Adresse d'une machine */

const fresh = (way: Ctx['way'], walk: Ctx['walk'], sessions: Session[] = [], notes = new Set<string>()): Ctx => ({ way, steps: [], notes, sessions, hops: 0, walk, doubt: null });
const DISCOVERED = new Map<number, Host[]>();

/** Une machine en DHCP n'a d'adresse que si sa demande atteint un pool, directement ou par un relais. */
const addressOf = ofCables((p, cables) => {
  const known = new Map<string, Address>();
  return (h: Host): Address => {
    let a = known.get(h.id);
    if (!a) known.set(h.id, a = findAddress(p, cables, h));
    return a;
  };
});

function findAddress(p: Project, cables: Cable[], h: Host): Address {
  const n = hostNet(p, h);
  const fault = (code: string, text: string, at = h.id): Address => ({ stop: { kind: 'fault', at, code, text } });
  if (n.why !== null || !n.net) return fault(n.cause ?? 'host-no-network', `${h.name} n'a pas de réseau : ${n.why ?? 'aucun réseau sur ce port'}.`);
  if (!h.dhcp) {
    const ip = parseIp(h.ip);
    if (ip === null) return fault('host-no-ip', `${h.name} n'a pas d'adresse IP.`);
    if (!within(ip, n.net) || !isHostAddress(ip, n.net.prefix)) return fault('host-ip-outside', `L'adresse ${formatIp(ip)} de ${h.name} n'est pas utilisable dans le réseau de son port.`);
    const twin = p.hosts?.some((x) => x.id !== h.id && !x.dhcp && parseIp(x.ip) === ip) || p.devices.some((d) => ifacesOf(p, cables, d).some((i) => i.ip === ip));
    return twin ? fault('host-ip-taken', `L'adresse ${formatIp(ip)} de ${h.name} est déjà prise.`) : { ranges: [{ from: ip, to: ip }] };
  }
  const net: Net = { p, cables, hosts: DISCOVERED };
  const lan = lanOf(p, cables, { kind: 'host', id: h.id });
  let refusal: Address | null = null;
  let doubt: string | null = null;
  for (const { iface, sure } of lan.ifaces) {
    const d = deviceOf(p, iface.device)!;
    if (iface.state === 'down') continue;
    const pool = (of: Device) => writtenRanges(p).find(({ e, ranges }) => {
      const c = parseCidr(e.vlan?.network ?? '');
      return e.r.id === of.id && ranges.length > 0 && c !== null && within(iface.ip, c);
    });
    const relay = relays(p).find((x) => x.d.id === d.id && iface.vlan !== null && x.vlans.includes(iface.vlan));
    const here = pool(d);
    if (!here && !relay) continue;
    const refused = filter(net, d, iface, 'in', DHCP, 'out');
    if (refused) { refusal ??= { stop: { ...refused, text: `${h.name} n'obtient pas d'adresse. ${refused.text}` } }; continue; }
    if (here) {
      if (sure) return { ranges: here.ranges };
      doubt ??= `${h.name} n'obtient peut-être pas d'adresse : des ports sur le chemin ne sont pas réglés de la même façon.`;
      continue;
    }
    const answer = askRelay(net, d, iface, relay!.helper);
    if (answer.kind === 'device') {
      const far = pool(answer.d);
      if (far && !sure) doubt ??= `${h.name} n'obtient peut-être pas d'adresse : des ports sur le chemin ne sont pas réglés de la même façon.`;
      else if (far) return { ranges: far.ranges };
    } else if (answer.kind === 'stop') refusal ??= { stop: { ...answer.stop, text: `${h.name} n'obtient pas d'adresse. ${answer.stop.text}` } };
    else doubt ??= `le serveur DHCP ${formatIp(relay!.helper)} n'est pas un équipement du projet : Koala ne sait pas s'il donne une adresse à ${h.name}.`;
  }
  if (doubt) return { why: doubt };
  return refusal ?? fault('dhcp-none', `${h.name} attend une adresse DHCP, mais aucun pool ne sert son réseau.`);
}

/** Demande relayée jusqu'au pool, puis réponse jusqu'au relais. */
function askRelay(net: Net, d: Device, iface: Iface, helper: number): End {
  const table = (x: Device) => tables(net.p, net.cables).get(x.id) ?? [];
  if (ownIp(net, d, helper)) return { kind: 'device', d, pkt: DHCP };
  const go = fresh('out', { left: MAX_WALK });
  const there = forward(net, go, d, null, { src: iface.ip, dst: helper, protocol: 'udp', port: 67 }, table(d));
  if (there.kind !== 'device') return there.kind === 'stop' && there.stop.code === 'nobody' ? unknown('') : there;
  const answer = fresh('back', go.walk, go.sessions);
  const back = forward(net, answer, there.d, null, { src: helper, dst: iface.ip, protocol: 'udp', port: 67 }, table(there.d));
  return back.kind === 'device' && back.d.id === d.id && !go.doubt && !answer.doubt ? there : back.kind === 'stop' ? back : unknown('');
}

/** Réseaux des tables de routage, une fois chacun. */
const routed = ofCables((p, cables) => [...new Map([...tables(p, cables).values()].flat().map((r) => [`${r.ip} ${r.prefix}`, r])).values()]);

/** Morceaux de plage que les ACL, le NAT et les routes ne distinguent pas : une adresse de chacun suffit. taken : adresses déjà prises, que le DHCP ne donne pas. */
function pieces(p: Project, cables: Cable[], ranges: Range[], taken: Set<number>): Range[] {
  const nets = [...routed(p, cables), ...p.devices.flatMap((d) => [
    ...deviceAcls(d).flatMap(({ acl }) => acl.rules.flatMap((r) => [netOf(r.src), netOf(r.dst)])),
    ...(d.kind === 'router' ? [...(d.nat?.sources ?? []).map(parseCidr), ...mappings(d).map((m) => ({ ip: m.local, prefix: 32 }))] : []),
  ])];
  const cuts = nets.flatMap((n) => { if (!n) return []; const at = networkOf(n.ip, n.prefix); return [at, broadcastOf(at, n.prefix) + 1]; });
  for (const ip of taken) cuts.push(ip, ip + 1);
  return ranges.flatMap((r) => {
    const starts = [...new Set([r.from, ...cuts.filter((x) => x > r.from && x <= r.to)])].sort((a, b) => a - b);
    return starts.map((from, i) => ({ from, to: (starts[i + 1] ?? r.to + 1) - 1 })).filter((x) => !taken.has(x.from));
  });
}

/* Aller et retour */

function once(net: Net, flow: Flow, from: Host | null, src: number, dst: number, target: Host | null, walk: Ctx['walk']): Trace {
  const { p, cables } = net;
  const go = fresh('out', walk);
  let back = fresh('back', walk);
  const walked = () => ({ out: go.steps, back: back.steps, notes: [...go.notes] });
  const finish = (end: End): Trace => (end.kind === 'stop' ? { ...walked(), verdict: 'blocked', stop: end.stop }
    : { ...walked(), verdict: 'unknown', why: end.kind === 'unknown' ? end.why : 'le trajet ne se termine pas comme prévu.' });
  /** Un doute sur le chemin l'emporte sur tout verdict. */
  const doubtful = (): Trace | null => { const why = go.doubt ?? back.doubt; return why ? { ...walked(), verdict: 'unknown', why } : null; };

  const pkt: Packet = { src, dst, protocol: flow.protocol, port: flow.port };
  let there: End;
  if (from) there = leave(net, go, from, pkt);
  else {
    const door = p.devices.flatMap((d) => ifacesOf(p, cables, d).filter((i) => i.state !== 'down' && roleOf(d, i) === 'outside').map((i) => ({ d, i })))
      .find(({ d, i }) => i.ip === dst || mappings(d).some((m) => m.pub === dst));
    if (!door) return finish(isPrivateIp(dst)
      ? { kind: 'stop', stop: { kind: 'nat', way: 'out', at: target?.id ?? null, code: 'private', text: `${formatIp(dst)} est une adresse privée : elle n'est pas joignable depuis Internet.` } }
      : unknown(`aucun équipement du projet ne porte l'adresse publique ${formatIp(dst)}.`));
    step(go, null, 'Le paquet arrive d\'Internet.');
    there = enter(net, go, door.d, door.i, pkt);
  }
  if (there.kind === 'stop' || there.kind === 'unknown') return doubtful() ?? finish(there);
  if (there.kind === 'host' && target && there.host.id !== target.id) return finish(unknown('le paquet arrive sur une autre machine.'));
  if (there.kind === 'device' && flow.protocol !== 'icmp') {
    return finish(unknown(`le paquet arrive à ${label(there.d)}, mais Koala ne calcule que le ping vers un équipement.`));
  }

  // La réponse vise le port du client, pris au hasard : aucune règle « eq » ne le vise.
  back = fresh('back', walk, go.sessions, go.notes);
  const reply: Packet = { src: there.pkt.dst, dst: there.pkt.src, protocol: flow.protocol, port: null };
  let home: End;
  if (there.kind === 'host') home = leave(net, back, there.host, reply);
  else if (there.kind === 'device') home = forward(net, back, there.d, null, reply, tables(p, cables).get(there.d.id) ?? []);
  else {
    if (roleOf(there.d, there.iface) !== 'outside') return finish(unknown(`le paquet sort par ${there.iface.name} de ${label(there.d)}, vers un réseau qui n'est pas dessiné.`));
    if (isPrivateIp(reply.dst)) return doubtful() ?? finish({ kind: 'stop', stop: { kind: 'nat', way: 'back', at: there.d.id, code: 'nat-missing',
      text: `${label(there.d)} laisse sortir l'adresse privée ${formatIp(reply.dst)} sans la traduire : aucune réponse ne peut revenir d'Internet.`, path: 'nat.sources' } });
    step(back, null, 'La réponse arrive d\'Internet.');
    home = enter(net, back, there.d, there.iface, reply);
  }
  const unsure = doubtful();
  if (unsure) return unsure;
  if (home.kind === 'stop' || home.kind === 'unknown') return finish(home);
  const arrived = from ? home.kind === 'host' && home.host.id === from.id : home.kind === 'exit';
  if (!arrived) return finish(unknown('la réponse n\'arrive pas à la machine de départ.'));
  if (home.kind === 'exit' && roleOf(home.d, home.iface) !== 'outside') {
    return finish({ kind: 'stop', stop: { kind: 'fault', way: 'back', at: home.d.id, code: 'reply-side', text: `${label(home.d)} envoie la réponse par ${home.iface.name}, qui n'est pas le côté Internet (NAT outside).` } });
  }
  if ((home as { pkt: Packet }).pkt.src !== dst) {
    return finish({ kind: 'stop', stop: { kind: 'nat', way: 'back', at: null, code: 'nat-reply', text: `La réponse revient d'une autre adresse que ${formatIp(dst)} : la machine de départ la refuse.` } });
  }
  return { ...walked(), verdict: 'pass', leaves: there.kind === 'exit' || !from };
}

/** Prévoit ce que devient ce trajet dans le réseau dessiné, avec les câbles donnés. */
export function trace(p: Project, cables: Cable[], flow: Flow): Trace {
  return during(p, () => {
    const empty = { out: [], back: [], notes: [] };
    const hostOf = (id: string) => p.hosts?.find((h) => h.id === id) ?? null;
    const from = flow.from.kind === 'host' ? hostOf(flow.from.id) : null;
    const target = flow.to.kind === 'host' ? hostOf(flow.to.id) : null;
    if ((flow.from.kind === 'host' && !from) || (flow.to.kind === 'host' && !target)) return { ...empty, verdict: 'unknown', why: 'une des deux machines n\'existe plus.' };
    if (flow.from.kind === 'ip' || (!from && flow.to.kind === 'internet')) return { ...empty, verdict: 'unknown', why: 'un test part d\'une machine du projet ou d\'Internet.' };
    if (from && from.id === target?.id) return { ...empty, verdict: 'unknown', why: 'le départ et l\'arrivée sont la même machine.' };

    const fixed = (p.hosts ?? []).flatMap((h) => { const ip = h.dhcp ? null : parseIp(h.ip); return ip === null ? [] : [[ip, h] as const]; });
    const taken = new Set([...fixed.map(([ip]) => ip), ...p.devices.flatMap((d) => ifacesOf(p, cables, d).map((i) => i.ip))]);
    const spots: Range[][] = [];
    for (const [h, known] of [[from, INTERNET], [target, flow.to.kind === 'ip' ? flow.to.ip : INTERNET]] as const) {
      const a: Address = h ? addressOf(p, cables)(h) : { ranges: [{ from: known, to: known }] };
      if ('stop' in a) return { ...empty, verdict: 'blocked', stop: { ...a.stop, way: 'out' } };
      if ('why' in a) return { ...empty, verdict: 'unknown', why: a.why };
      spots.push(h?.dhcp ? pieces(p, cables, a.ranges, taken) : a.ranges);
    }
    const [sources, targets] = spots;
    if (!sources.length || !targets.length) return { ...empty, verdict: 'unknown', why: 'toutes les adresses que le DHCP peut donner sont déjà prises.' };
    if (sources.length * targets.length > MAX_CASES) return { ...empty, verdict: 'unknown', why: 'les règles découpent trop finement les adresses distribuées par le DHCP.' };
    const known = new Map<number, Host[]>();
    for (const [ip, h] of fixed) known.set(ip, [...known.get(ip) ?? [], h]);
    let first: Trace | null = null;
    const walk = { left: MAX_WALK };
    const sort = (t: Trace): string => (t.verdict === 'blocked' ? `${t.stop.kind} ${t.stop.way}` : t.verdict);
    // Un bout de chaque côté : deux machines en DHCP n'ont jamais la même adresse.
    for (const { from: src } of sources) for (const { to: dst } of targets) {
      if (src === dst) continue;
      const hosts = new Map(known);
      if (from) hosts.set(src, [from]);
      if (target) hosts.set(dst, [target]);
      const t = once({ p, cables, hosts }, flow, from, src, dst, target, walk);
      if (t.verdict === 'unknown') return t;
      if (first && sort(t) !== sort(first)) return { ...empty, verdict: 'unknown', why: 'le résultat dépend de l\'adresse que le DHCP donnera.' };
      first ??= t;
    }
    return first ?? { ...empty, verdict: 'unknown', why: 'aucune adresse à essayer.' };
  });
}
