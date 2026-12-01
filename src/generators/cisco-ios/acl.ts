import { formatIp, networkOf, parseCidr, parseIp, prefixToWildcard } from '../../addressing/ip';
import type { Acl, AclAddr, AclRule, Device, Project, RouterDevice } from '../../model/types';
import { toIosText, toIosWord } from '../sanitize';
import { natAclWritten, roasSubInterfaces, validIface } from './router-ifaces';

/** Plage des numéros d'ACL : standard 1 à 99, étendue 100 à 199. */
export const inRange = (acl: Acl, n: number): boolean =>
  Number.isInteger(n) && (acl.type === 'extended' ? n >= 100 && n <= 199 : n >= 1 && n <= 99);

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
export function writtenAcls(acls: Acl[], natNumber?: number): { acl: Acl; ref: string }[] {
  const out: { acl: Acl; ref: string }[] = [];
  for (const acl of acls) {
    const ref = aclRef(acl);
    if (ref === null) continue;
    if (acl.naming !== 'named' && natNumber !== undefined && acl.number === natNumber) continue;
    out.push({ acl, ref });
  }
  return out;
}

/** ACL que l'équipement écrit : toutes sur un routeur, les standard seulement sur un switch. */
export function deviceAcls(d: Device): { acl: Acl; ref: string }[] {
  if (d.kind === 'switch') return writtenAcls((d.acls ?? []).filter((a) => a.type === 'standard'));
  // L'ACL réellement écrite par le NAT l'emporte sur une ACL de même numéro.
  return writtenAcls(d.acls ?? [], natAclWritten(d) ?? undefined);
}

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
const REMARK_MAX = 100;

export const validPort = (p: unknown): p is number => typeof p === 'number' && Number.isInteger(p) && p >= 1 && p <= 65535;

/** Corps de la règle (« permit … ») ; null si elle ne peut pas être écrite. */
export function ruleText(acl: Acl, rule: AclRule): string | null {
  if (rule.action !== 'permit' && rule.action !== 'deny') return null;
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

/** Définitions de toutes les ACL écrites, chacune remise à zéro avant d'être redéfinie. */
export function aclLines(acls: Acl[], natNumber?: number): string[] {
  return writtenAcls(acls, natNumber).flatMap(({ acl, ref }) => definitionLines(acl, ref));
}

/** Lignes du bloc acl de l'équipement. */
export function deviceAclLines(d: Device): string[] {
  return deviceAcls(d).flatMap(({ acl, ref }) => definitionLines(acl, ref));
}

/**
 * Noms courts des interfaces où une ACL peut être appliquée : interfaces physiques valides,
 * puis « Parent.VLAN » pour chaque sous-interface ROAS générée (native comprise).
 */
export function aclTargets(project: Project, r: RouterDevice): string[] {
  const out: string[] = [];
  for (const i of r.interfaces) {
    if (validIface(r, i.iface) && !out.includes(i.iface)) out.push(i.iface);
  }
  for (const id of roasSubInterfaces(project, r)) {
    const name = `${r.roas!.iface}.${id}`;
    if (!out.includes(name)) out.push(name);
  }
  return out;
}

/** Fabrique des lignes « ip access-group » d'une interface (nom court), dans l'ordre des applications. */
export function accessGroupWriter(project: Project, r: RouterDevice): (iface: string) => string[] {
  const refs = new Map(deviceAcls(r).map(({ acl, ref }) => [acl.id, ref]));
  const targets = new Set(aclTargets(project, r));
  return (iface) => {
    if (!targets.has(iface)) return [];
    const lines: string[] = [];
    for (const b of r.aclBindings ?? []) {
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
