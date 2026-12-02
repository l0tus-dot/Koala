import { modelPorts } from '../../catalog/ports';
import { formatIp } from '../../addressing/ip';
import { l3WrittenSubnets, switchL3 } from '../../generators/cisco-ios/l3';
import { configuredTrunks } from '../../generators/cisco-ios/switch';
import { validIface } from '../../generators/cisco-ios/router-ifaces';
import type { Device, LinkRef, Project } from '../../model/types';
import type { Alert } from '../types';
import { error, label, warning } from '../util';
import type { Rule } from '../util';

type Link = { iface: string; link: LinkRef; field: string };
type Endpoint = { native: number; allowed: number[]; kind: 'trunk' | 'roas' };
type Pair = { a: Device; b: Device; l: Link; ea: Endpoint; eb: Endpoint };

function linksOf(d: Device): Link[] {
  const out: Link[] = [];
  if (d.kind === 'switch') {
    d.trunks.forEach((t, i) => { if (t.link) out.push({ iface: t.iface, link: t.link, field: `trunks[${i}].link` }); });
    switchL3(d)?.routedPorts.forEach((rp, i) => { if (rp.link) out.push({ iface: rp.iface, link: rp.link, field: `l3.routedPorts[${i}].link` }); });
  } else {
    d.interfaces.forEach((x, i) => { if (x.link) out.push({ iface: x.iface, link: x.link, field: `interfaces[${i}].link` }); });
    if (d.roas?.link) out.push({ iface: d.roas.iface, link: d.roas.link, field: 'roas.link' });
  }
  return out;
}

/** Réglages trunk d'une interface : trunk écrit d'un switch, ou ROAS d'un routeur (sans natif = VLAN 1). */
function endpoint(d: Device, iface: string): Endpoint | null {
  if (d.kind === 'switch') {
    const t = configuredTrunks(d).find((x) => x.trunk.iface === iface)?.trunk;
    return t ? { native: t.nativeVlan, allowed: t.allowedVlans, kind: 'trunk' } : null;
  }
  return d.roas && d.roas.iface === iface
    ? { native: d.roas.nativeVlan ?? 1, allowed: d.roas.vlanIds, kind: 'roas' }
    : null;
}

const portUsable = (d: Device, iface: string): boolean => modelPorts(d.model, iface)?.length === 1;

/** Liens dont la cible existe et dont l'interface est utilisable. */
export function resolved(p: Project): { a: Device; b: Device; l: Link }[] {
  return p.devices.flatMap((a) => linksOf(a).flatMap((l) => {
    const b = p.devices.find((d) => d.id === l.link.deviceId);
    return b && portUsable(b, l.link.iface) ? [{ a, b, l }] : [];
  }));
}

function linkTargetMissing(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const a of p.devices) {
    for (const { iface, link, field } of linksOf(a)) {
      const b = p.devices.find((d) => d.id === link.deviceId);
      if (!b) {
        out.push(error('link-target-missing', `${label(a)} : le lien de ${iface} pointe vers un équipement qui n'existe plus.`, a.id, field));
      } else if (!portUsable(b, link.iface)) {
        out.push(error('link-target-missing', `${label(a)} : le lien de ${iface} pointe vers l'interface « ${link.iface} », absente de ${label(b)}.`, a.id, field));
      }
    }
  }
  return out;
}

function linkNotReciprocal(p: Project): Alert[] {
  return resolved(p)
    .filter(({ a, b, l }) => !linksOf(b).some((x) => x.link.deviceId === a.id && x.link.iface === l.iface))
    .map(({ a, b, l }) => warning('link-not-reciprocal',
      `${label(a)} ${l.iface} est relié à ${label(b)} ${l.link.iface}, mais ${label(b)} ne pointe pas vers ${label(a)}.`, a.id, l.field));
}

/** Liens trunk (ou ROAS) dont les deux extrémités sont configurées, une fois par paire. */
function trunkPairs(p: Project): Pair[] {
  const done = new Set<string>();
  const out: Pair[] = [];
  for (const { a, b, l } of resolved(p)) {
    const key = [`${a.id}|${l.iface}`, `${b.id}|${l.link.iface}`].sort().join('~');
    if (done.has(key)) continue;
    done.add(key);
    const ea = endpoint(a, l.iface);
    const eb = endpoint(b, l.link.iface);
    if (ea && eb) out.push({ a, b, l, ea, eb });
  }
  return out;
}

const names = (a: Device, b: Device, l: Link): string => `${label(a)} ${l.iface} et ${label(b)} ${l.link.iface}`;

function linkNativeMismatch(p: Project): Alert[] {
  return trunkPairs(p)
    // Un natif illisible est déjà signalé (vlan-id-invalid).
    .filter(({ ea, eb }) => ea.native !== eb.native && !Number.isNaN(ea.native) && !Number.isNaN(eb.native))
    .map(({ a, b, l, ea, eb }) => error('link-native-mismatch',
      `${names(a, b, l)} : le VLAN natif diffère (${ea.native} et ${eb.native}).`, a.id, l.field));
}

const sameSet = (a: number[], b: number[]): boolean => {
  const x = [...new Set(a)].sort((m, n) => m - n);
  const y = [...new Set(b)].sort((m, n) => m - n);
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

function linkAllowedMismatch(p: Project): Alert[] {
  return trunkPairs(p)
    .filter(({ ea, eb }) => ea.kind === 'trunk' && eb.kind === 'trunk' && !sameSet(ea.allowed, eb.allowed))
    .map(({ a, b, l }) => warning('link-allowed-mismatch', `${names(a, b, l)} : les VLAN autorisés diffèrent entre les deux trunks.`, a.id, l.field));
}

/** Adresse écrite sur une interface physique ou un port routé, avec son champ ; null sinon, ou si l'interface est saisie deux fois (iface-used-twice). */
function written(p: Project, d: Device, iface: string): { cidr: string; prefix: number; field: string } | null {
  const name = validIface(d, iface);
  const on = (entered: string | undefined) => name !== null && entered !== undefined && validIface(d, entered) === name;
  const entries = d.kind === 'router' ? d.interfaces : d.l3?.routedPorts ?? [];
  if (entries.filter((x) => on(x.iface)).length > 1) return null;
  for (const { ip, prefix, source } of l3WrittenSubnets(p, d)) {
    const found = { cidr: `${formatIp(ip)}/${prefix}`, prefix };
    if (source.kind === 'iface' && d.kind === 'router' && on(d.interfaces[source.index]?.iface)) {
      return { ...found, field: `interfaces[${source.index}].ip` };
    }
    if (source.kind === 'routed' && d.kind === 'switch' && on(d.l3?.routedPorts[source.index]?.iface)) {
      return { ...found, field: `l3.routedPorts[${source.index}].ip` };
    }
  }
  return null;
}

/** Les deux bouts d'un lien n'ont pas le même masque ; une alerte par lien, sur le premier équipement du projet. */
function linkMaskMismatch(p: Project): Alert[] {
  const done = new Set<string>();
  return resolved(p).flatMap(({ a, b, l }) => {
    const ends = [{ d: a, iface: l.iface }, { d: b, iface: l.link.iface }]
      .sort((x, y) => p.devices.indexOf(x.d) - p.devices.indexOf(y.d));
    const key = ends.map(({ d, iface }) => `${d.id}|${validIface(d, iface)}`).join('~');
    if (a === b || done.has(key)) return [];
    done.add(key);
    const [x, y] = ends.map(({ d, iface }) => written(p, d, iface));
    if (!x || !y || x.prefix === y.prefix) return [];
    return [warning('link-mask-mismatch',
      `${ends.map(({ d, iface }) => `${label(d)} ${iface}`).join(' et ')} : les masques diffèrent (${x.cidr} et ${y.cidr}). Vérifie l'adresse et le masque des deux côtés.`,
      ends[0].d.id, x.field)];
  });
}

export const linkRules: Rule[] = [
  { name: 'link-target-missing', run: linkTargetMissing },
  { name: 'link-not-reciprocal', run: linkNotReciprocal },
  { name: 'link-mask-mismatch', run: linkMaskMismatch },
  { name: 'link-native-mismatch', run: linkNativeMismatch },
  { name: 'link-allowed-mismatch', run: linkAllowedMismatch },
];
