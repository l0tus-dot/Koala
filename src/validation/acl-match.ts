import { inNetwork, parseCidr, parseIp } from '../addressing/ip';
import { ruleText } from '../generators/cisco-ios/acl';
import type { Acl, AclAddr, AclRule } from '../model/types';

/* Lecture d'une ACL comme le fait l'IOS : de haut en bas, la première règle qui correspond décide. */

export type Net = { ip: number; prefix: number };
/** Paquet testé ; port : celui de destination, null pour un ping. */
export type Packet = { src: number; dst: number; protocol: 'tcp' | 'udp' | 'icmp'; port: number | null };
/** end : aucune règle ne correspond, refus invisible de la fin ; empty : aucune règle écrite, tout passe ; unreadable : type illisible, refus de tout. */
export type Verdict = { kind: 'rule'; k: number } | { kind: 'end' } | { kind: 'empty' } | { kind: 'unreadable' };

export const netOf = (a: AclAddr): Net | null => {
  if (a.kind === 'any') return { ip: 0, prefix: 0 };
  if (a.kind === 'net') return parseCidr(a.cidr);
  const ip = parseIp(a.ip);
  return ip === null ? null : { ip, prefix: 32 };
};
export const covers = (a: Net, b: Net): boolean => a.prefix <= b.prefix && inNetwork(b.ip, a.ip, a.prefix);

/** La règle vise ce trafic, source mise à part ; toujours vrai pour une ACL standard. */
export function aims(acl: Acl, r: AclRule, t: Omit<Packet, 'src'>): boolean {
  if (acl.type !== 'extended') return true;
  const dst = netOf(r.dst);
  return (r.protocol === 'ip' || (r.protocol === t.protocol && (r.port ?? t.port) === t.port))
    && dst !== null && inNetwork(t.dst, dst.ip, dst.prefix);
}

/** Au moins une règle écrite ; sinon tout passe, sans refus à la fin. */
export const hasRules = (acl: Acl): boolean => acl.rules.some((r) => ruleText(acl, r) !== null);

/** Ce que l'ACL fait de ce paquet. Les règles que Koala n'écrit pas sont sautées. */
export function decide(acl: Acl, t: Packet): Verdict {
  if (acl.type === '') return { kind: 'unreadable' };
  if (!hasRules(acl)) return { kind: 'empty' };
  const k = acl.rules.findIndex((r) => {
    const src = ruleText(acl, r) === null ? null : netOf(r.src);
    return src !== null && inNetwork(t.src, src.ip, src.prefix) && aims(acl, r, t);
  });
  return k < 0 ? { kind: 'end' } : { kind: 'rule', k };
}

/** Tout ce que vise b, a le vise aussi. */
export function swallows(acl: Acl, a: AclRule, b: AclRule): boolean {
  const within = (x: AclAddr, y: AclAddr): boolean => {
    const [n, m] = [netOf(x), netOf(y)];
    return n !== null && m !== null && covers(n, m);
  };
  if (!within(a.src, b.src)) return false;
  if (acl.type !== 'extended') return true;
  return (a.protocol === 'ip' || (a.protocol === b.protocol && (a.port ?? b.port) === b.port)) && within(a.dst, b.dst);
}

/** Règle précédente qui décide toujours avant la règle k ; null si aucune. */
export function shadowedBy(acl: Acl, k: number): number | null {
  if (ruleText(acl, acl.rules[k]) === null) return null;
  // shortcut: une seule règle à la fois, plusieurs règles réunies ne sont pas vues ; à revoir si des TP en ont besoin.
  const j = acl.rules.slice(0, k).findIndex((r) => ruleText(acl, r) !== null && swallows(acl, r, acl.rules[k]));
  return j < 0 ? null : j;
}
