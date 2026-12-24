import { formatIp, networkOf, parseCidr, parseIp, prefixToWildcard } from '../../addressing/ip';
import { isLayer3 } from '../../catalog/models';
import type { Acl, AclAddr, AclRule, Device, Project } from '../../model/types';
import { ofDevice, ofDeviceAndPlan } from '../../model/memo';
import { toIosText, toIosWord } from '../sanitize';
import { switchAclTargets } from './l3';
import { natAclValid, natAclWritten, roasSubInterfaces, validIface, validPort } from './router-ifaces';

/** Plage des numéros d'ACL : standard 1 à 99, étendue 100 à 199 ; type illisible : l'une ou l'autre. */
export const inRange = (acl: Acl, n: number): boolean =>
  (acl.type !== 'standard' && Number.isInteger(n) && n >= 100 && n <= 199) || (acl.type !== 'extended' && natAclValid(n));

/** Référence affichée d'une ACL, telle que saisie : « 10 », « FILTRE », « sans nom », « sans numéro ». */
export function aclShortRef(acl: Pick<Acl, 'naming' | 'number' | 'name'>): string {
  if (acl.naming === 'named') return acl.name.trim() || 'sans nom';
  return Number.isFinite(acl.number) ? String(acl.number) : 'sans numéro';
}

/** Référence IOS de l'ACL : son numéro (dans la plage de son type) ou son nom nettoyé, qui doit commencer par une lettre ; null si inutilisable. */
export function aclRef(acl: Acl): string | null {
  if (acl.naming === 'named') {
    const name = toIosWord(acl.name, 64);
    return /^[A-Za-z]/.test(name) ? name : null;
  }
  return inRange(acl, acl.number) ? String(acl.number) : null;
}

/** ACL réellement écrites : référence utilisable et pas de conflit avec l'ACL du NAT. */
function writtenAcls(acls: Acl[], natNumber?: number): { acl: Acl; ref: string }[] {
  const out: { acl: Acl; ref: string }[] = [];
  for (const acl of acls) {
    const ref = aclRef(acl);
    if (ref === null) continue;
    if (acl.naming !== 'named' && natNumber !== undefined && acl.number === natNumber) continue;
    out.push({ acl, ref });
  }
  return out;
}

/** ACL écrite comme étendue : de type étendue, ou de type illisible numérotée 100 à 199 (son refus de tout est étendu). */
export const writtenAsExtended = (a: Acl): boolean =>
  a.type === 'extended' || (a.type === '' && a.naming !== 'named' && a.number >= 100);

/** ACL que l'équipement écrit : toutes sur un routeur ou un switch de niveau 3, pas les étendues sur un 2960. */
export const deviceAcls = ofDevice((d: Device): { acl: Acl; ref: string }[] => {
  if (d.kind === 'switch') {
    return writtenAcls(isLayer3(d.model) ? d.acls ?? [] : (d.acls ?? []).filter((a) => !writtenAsExtended(a)));
  }
  // L'ACL réellement écrite par le NAT l'emporte sur une ACL de même numéro.
  return writtenAcls(d.acls ?? [], natAclWritten(d) ?? undefined);
});

/** ACL qui restent sur l'équipement après le collage : à référence égale, une seule. */
export const liveAcls = ofDevice((d: Device): Set<Acl> => {
  const live = new Map<string, Acl>();
  const kind = (a: Acl) => a.type === 'extended';
  for (const { acl, ref } of deviceAcls(d)) {
    const first = live.get(ref);
    // Nom déjà pris par l'autre type : l'IOS refuse la seconde. Sinon le « no » écrit avant elle efface la première.
    if (!first || first.naming !== 'named' || kind(first) === kind(acl)) live.set(ref, acl);
  }
  return new Set(live.values());
});

export function addrText(a: AclAddr): string | null {
  if (a.kind === 'any') return 'any';
  if (a.kind === 'host') {
    const ip = parseIp(a.ip);
    return ip === null ? null : `host ${formatIp(ip)}`;
  }
  const cidr = parseCidr(a.cidr);
  if (!cidr) return null;
  if (cidr.prefix === 32) return `host ${formatIp(cidr.ip)}`;
  return `${formatIp(networkOf(cidr.ip, cidr.prefix))} ${prefixToWildcard(cidr.prefix)}`;
}

/** Longueur maximale d'une remarque d'ACL sur l'IOS. */
export const REMARK_MAX = 100;

/** Corps de la règle (« permit … ») ; null si elle ne peut pas être écrite. */
export function ruleText(acl: Acl, rule: AclRule): string | null {
  // Type illisible : aucune règle écrite, seulement un refus de tout (definitionLines).
  if (acl.type === '' || (rule.action !== 'permit' && rule.action !== 'deny')) return null;
  const src = addrText(rule.src);
  if (src === null) return null;
  if (acl.type !== 'extended') return `${rule.action} ${src}`;
  if (!['ip', 'tcp', 'udp', 'icmp'].includes(rule.protocol)) return null;
  const dst = addrText(rule.dst);
  if (dst === null) return null;
  let port = '';
  if (rule.port !== null && rule.port !== undefined) {
    if ((rule.protocol !== 'tcp' && rule.protocol !== 'udp') || !validPort(rule.port)) return null;
    port = ` eq ${rule.port}`;
  }
  return `${rule.action} ${rule.protocol} ${src} ${dst}${port}`;
}

function definitionLines(acl: Acl, ref: string): string[] {
  const named = acl.naming === 'named';
  const kind = acl.type === 'extended' ? 'extended' : 'standard';
  const prefix = named ? ' ' : `access-list ${ref} `;
  const lines = named
    ? [`no ip access-list ${kind} ${ref}`, `ip access-list ${kind} ${ref}`]
    : [`no access-list ${ref}`];
  if (acl.type === '') lines.push(`${prefix}deny ${writtenAsExtended(acl) ? 'ip any any' : 'any'}`);
  for (const rule of acl.rules) {
    const text = ruleText(acl, rule);
    if (text === null) continue;
    const remark = toIosText(rule.remark ?? '').slice(0, REMARK_MAX).trim();
    if (remark) lines.push(`${prefix}remark ${remark}`);
    lines.push(`${prefix}${text}`);
  }
  if (named) lines.push(' exit');
  return lines;
}

/** Lignes du bloc acl de l'équipement : définitions des ACL écrites, chacune remise à zéro avant d'être redéfinie. */
export function deviceAclLines(d: Device): string[] {
  return deviceAcls(d).flatMap(({ acl, ref }) => definitionLines(acl, ref));
}

/**
 * Noms courts des interfaces où une ACL peut être appliquée. Routeur : interfaces physiques valides,
 * puis « Parent.VLAN » pour chaque sous-interface ROAS générée (native comprise).
 * Switch de niveau 3 : ports routés écrits puis « VlanN » pour chaque SVI de routage écrite ; 2960 : aucune.
 */
export const aclTargets = ofDeviceAndPlan((project: Project, d: Device): string[] => {
  if (d.kind === 'switch') return switchAclTargets(project, d);
  const out: string[] = [];
  for (const i of d.interfaces) {
    if (validIface(d, i.iface) && !out.includes(i.iface)) out.push(i.iface);
  }
  for (const id of roasSubInterfaces(project, d)) {
    const name = `${d.roas!.iface}.${id}`;
    if (!out.includes(name)) out.push(name);
  }
  return out;
});

/** Fabrique des lignes « ip access-group » d'une interface (nom court), dans l'ordre des applications. */
export function accessGroupWriter(project: Project, d: Device): (iface: string) => string[] {
  const refs = new Map(deviceAcls(d).map(({ acl, ref }) => [acl.id, ref]));
  const targets = new Set(aclTargets(project, d));
  return (iface) => {
    if (!targets.has(iface)) return [];
    const lines: string[] = [];
    for (const b of d.aclBindings ?? []) {
      const ref = refs.get(b.aclId);
      if (b.iface !== iface || ref === undefined || (b.direction !== 'in' && b.direction !== 'out')) continue;
      lines.push(` ip access-group ${ref} ${b.direction}`);
    }
    return lines;
  };
}

/** Référence de l'ACL des lignes VTY, si elle désigne une ACL écrite. */
export function vtyAclRef(d: Device): string | null {
  if (!d.vtyAcl) return null;
  return deviceAcls(d).find(({ acl }) => acl.id === d.vtyAcl)?.ref ?? null;
}
