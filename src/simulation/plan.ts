import { formatIp, inNetwork, parseIp } from '../addressing/ip';
import { liveAcls, ruleText } from '../generators/cisco-ios/acl';
import { natOutsideIface, staticLine } from '../generators/cisco-ios/router';
import { newId } from '../model/factories';
import { during } from '../model/memo';
import type { Host, NetTest, Project, TestEnd } from '../model/types';
import { aims, decide, netOf } from '../validation/acl-match';
import { hostNet } from '../validation/host-net';
import { bindingsOf } from '../validation/rules/acl';
import { hostLabel } from '../validation/util';
import type { End, Flow, Service, Trace } from './types';

/* Plan de tests : ce que l'étudiant attend, comparé au trajet calculé. Rien n'est essayé : les textes disent « prévu ». */

export type Outcome = { state: 'ok' | 'ko' | 'fault' | 'unknown' | 'todo'; text: string };

/** Résultat d'un test ; trace : null si le trajet ne peut pas être demandé (flowOf). */
export function outcome(test: NetTest, trace: Trace | null): Outcome {
  if (!trace || test.expect === '') return { state: 'todo', text: 'à compléter' };
  if (trace.verdict === 'unknown') return { state: 'unknown', text: 'impossible à dire' };
  const block = test.expect === 'block';
  if (trace.verdict === 'pass') return { state: block ? 'ko' : 'ok', text: trace.leaves && test.from.kind !== 'internet' ? 'prévu : sort du réseau' : 'prévu : passe' };
  const { kind, way } = trace.stop;
  if (block && kind === 'fault') return { state: 'fault', text: 'prévu : bloqué, mais par une panne' };
  return { state: block ? 'ok' : 'ko', text: way === 'back' ? 'prévu : la demande arrive, la réponse est bloquée' : 'prévu : bloqué' };
}

/** Machine encore au projet que désigne ce bout. */
const hostAt = (p: Project, e: TestEnd): Host | undefined => (e.kind === 'host' ? p.hosts?.find((h) => h.id === e.id) : undefined);

function endOf(p: Project, e: TestEnd): End | null {
  if (e.kind === 'internet') return { kind: 'internet' };
  if (e.kind === 'host') return hostAt(p, e) ? { kind: 'host', id: e.id } : null;
  const ip = parseIp(e.ip);
  return ip === null ? null : { kind: 'ip', ip };
}

/** Trajet à demander au moteur ; null si une machine n'existe plus, ou si une adresse ou un port manque. */
export function flowOf(project: Project, { from, to, protocol, port }: NetTest): Flow | null {
  const [a, b] = [endOf(project, from), endOf(project, to)];
  return a && b && (protocol === 'icmp' || port !== null) ? { from: a, to: b, protocol, port } : null;
}

const MAX_SUGGESTIONS = 10;
/** Pings entre VLAN proposés d'abord ; les autres viennent après les ports ouverts, le NAT et Internet. */
const MAX_PINGS = 5;
/** Règles d'ACL lues au plus : sur un très gros projet, mieux vaut moins de propositions qu'un écran figé. */
const MAX_READS = 50_000;
const PING: Service = { protocol: 'icmp', port: null };
const INTERNET: TestEnd = { kind: 'internet' };
const hostEnd = (h: Host): TestEnd => ({ kind: 'host', id: h.id, name: h.name });

/** Même question, quel que soit le nom enregistré de la machine. */
const keyOf = ({ from, to, protocol, port }: Omit<NetTest, 'id' | 'expect'>): string =>
  JSON.stringify([...[from, to].map((e) => (e.kind === 'host' ? ['host', e.id] : e.kind === 'ip' ? ['ip', parseIp(e.ip) ?? e.ip] : [e.kind])), protocol, port]);

/** Questions à poser, sans réponse : cocher « doit passer » reviendrait à valider sa propre configuration. */
export function suggestions(project: Project): NetTest[] {
  return project.mode === 'single' ? [] : during(project, () => suggest(project));
}

function suggest(p: Project): NetTest[] {
  const seen = new Set((p.tests ?? []).map(keyOf));
  const out: NetTest[] = [];
  const ask = (from: TestEnd, to: TestEnd, { protocol, port }: Service): void => {
    const key = keyOf({ from, to, protocol, port });
    if (out.length >= MAX_SUGGESTIONS || seen.has(key)) return;
    seen.add(key);
    out.push({ id: newId(), from, to, protocol, port, expect: '' });
  };

  const placed = (p.hosts ?? []).flatMap((h) => {
    const { vlan, net, ranges } = hostNet(p, h);
    return net ? [{ h, vlan, net, ip: h.dhcp ? ranges[0]?.from ?? null : parseIp(h.ip) }] : [];
  });

  const first = placed.filter((x, i) => x.vlan && placed.findIndex((y) => y.vlan === x.vlan) === i);
  const askPings = (max: number): void => first.forEach((a, i) => first.slice(i + 1).forEach((b) => {
    if (out.length < max) ask(hostEnd(a.h), hostEnd(b.h), PING);
  }));
  askPings(MAX_PINGS);
  let reads = 0;

  const opened = p.devices.flatMap((d) => [...liveAcls(d)]
    .filter((acl) => acl.type === 'extended' && bindingsOf(d).some((b) => b.aclId === acl.id))
    .flatMap((acl) => acl.rules.filter((r) => r.action === 'permit' && r.port !== null && ruleText(acl, r) !== null).map((r) => ({ acl, r }))));
  for (const s of placed) {
    if (s.h.kind !== 'server' || s.h.dhcp || s.ip === null) continue;
    for (const { acl, r } of opened) {
      if (out.length >= MAX_SUGGESTIONS || ++reads > MAX_READS) break;
      if (r.protocol !== 'tcp' && r.protocol !== 'udp') continue;
      const service = { protocol: r.protocol, port: r.port };
      if (!aims(acl, r, { dst: s.ip, ...service })) continue;
      // Au départ : une machine d'un autre réseau que cette règle, et aucune avant elle, laisse passer.
      const src = netOf(r.src);
      const from = src && placed.find((x) => {
        if (x.ip === null || x.net.ip === s.net.ip || !inNetwork(x.ip, src.ip, src.prefix) || reads > MAX_READS) return false;
        reads += acl.rules.length;
        const v = decide(acl, { src: x.ip, dst: s.ip!, ...service });
        return v.kind === 'rule' && acl.rules[v.k] === r;
      });
      if (from) ask(hostEnd(from.h), hostEnd(s.h), service);
    }
  }

  const routers = p.devices.filter((d) => d.kind === 'router');
  for (const s of routers.flatMap((d) => d.nat?.statics ?? [])) {
    if (staticLine(s) !== null) ask(INTERNET, { kind: 'ip', ip: s.publicIp.trim() }, s.protocol === 'ip' ? PING : { protocol: s.protocol, port: s.publicPort });
  }
  if (placed.length && routers.some(natOutsideIface)) ask(hostEnd(placed[0].h), INTERNET, PING);
  askPings(MAX_SUGGESTIONS);
  return out;
}

/** Ce qu'on tape sur la machine de départ ; '' si le test est incomplet. */
export function command(project: Project, test: NetTest): string {
  const flow = flowOf(project, test);
  if (!flow || test.expect === '') return '';
  const ip = addressOf(project, test.to);
  if (flow.protocol === 'icmp') return `ping ${ip}`;
  if (flow.protocol === 'udp') return `Le port UDP ${flow.port} se vérifie avec le service lui-même.`;
  if (flow.port === 80 || flow.port === 443) return `navigateur : ${flow.port === 80 ? 'http' : 'https'}://${ip}`;
  if (flow.port === 22) return `ssh -l <utilisateur> ${ip}`;
  return flow.port === 23 ? `telnet ${ip}` : `telnet ${ip} ${flow.port}`;
}

/** Adresse à taper, ou ce qu'il faut chercher quand Koala ne la connaît pas. */
function addressOf(p: Project, to: TestEnd): string {
  const h = hostAt(p, to);
  const ip = to.kind === 'ip' ? parseIp(to.ip) : h && !h.dhcp ? parseIp(h.ip) : null;
  if (ip !== null) return formatIp(ip);
  // Nom venu d'un fichier : rien qu'un terminal comprendrait comme une autre commande.
  return h ? `<adresse de ${hostLabel(h).replace(/[^\p{L}\p{N}_.-]+/gu, ' ').trim()}>` : '<adresse sur Internet>';
}
