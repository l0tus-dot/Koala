import type { Device, LinkRef, Project } from '../../model/types';
import type { Alert } from '../types';
import { error, label, singlePort, warning } from '../util';

type Link = { iface: string; link: LinkRef; field: string };
type Endpoint = { native: number; allowed: number[]; kind: 'trunk' | 'roas' };

function linksOf(d: Device): Link[] {
  const out: Link[] = [];
  if (d.kind === 'switch') {
    d.trunks.forEach((t, i) => { if (t.link) out.push({ iface: t.iface, link: t.link, field: `trunks[${i}].link` }); });
  } else {
    d.interfaces.forEach((x, i) => { if (x.link) out.push({ iface: x.iface, link: x.link, field: `interfaces[${i}].link` }); });
    if (d.roas?.link) out.push({ iface: d.roas.iface, link: d.roas.link, field: 'roas.link' });
  }
  return out;
}

/** Réglages trunk d'une interface : trunk d'un switch, ou ROAS d'un routeur (sans natif = VLAN 1). */
function endpoint(d: Device, iface: string): Endpoint | null {
  if (d.kind === 'switch') {
    const t = d.trunks.find((x) => x.iface === iface);
    return t ? { native: t.nativeVlan, allowed: t.allowedVlans, kind: 'trunk' } : null;
  }
  return d.roas && d.roas.iface === iface
    ? { native: d.roas.nativeVlan ?? 1, allowed: d.roas.vlanIds, kind: 'roas' }
    : null;
}

const sameSet = (a: number[], b: number[]): boolean => {
  const x = [...new Set(a)].sort((m, n) => m - n);
  const y = [...new Set(b)].sort((m, n) => m - n);
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

export function linkRules(p: Project): Alert[] {
  const out: Alert[] = [];
  const checkedPairs = new Set<string>();
  for (const a of p.devices) {
    for (const { iface, link, field } of linksOf(a)) {
      const b = p.devices.find((d) => d.id === link.deviceId);
      if (!b) {
        out.push(error('link-target-missing', `${label(a)} : le lien de ${iface} pointe vers un équipement qui n'existe plus.`, a.id, field));
        continue;
      }
      if (!singlePort(b, link.iface)) {
        out.push(error('link-target-missing', `${label(a)} : le lien de ${iface} pointe vers l'interface « ${link.iface} », absente de ${label(b)}.`, a.id, field));
        continue;
      }
      if (!linksOf(b).some((l) => l.link.deviceId === a.id && l.link.iface === iface)) {
        out.push(warning('link-not-reciprocal',
          `${label(a)} ${iface} est relié à ${label(b)} ${link.iface}, mais ${label(b)} ne pointe pas vers ${label(a)}.`, a.id, field));
      }

      const pair = [`${a.id}|${iface}`, `${b.id}|${link.iface}`].sort().join('~');
      if (checkedPairs.has(pair)) continue;
      checkedPairs.add(pair);
      const ea = endpoint(a, iface);
      const eb = endpoint(b, link.iface);
      if (!ea || !eb) continue;
      const what = `${label(a)} ${iface} et ${label(b)} ${link.iface}`;
      if (ea.native !== eb.native) {
        out.push(error('link-native-mismatch', `${what} : le VLAN natif diffère (${ea.native} et ${eb.native}).`, a.id, field));
      }
      if (ea.kind === 'trunk' && eb.kind === 'trunk' && !sameSet(ea.allowed, eb.allowed)) {
        out.push(warning('link-allowed-mismatch', `${what} : les VLAN autorisés diffèrent entre les deux trunks.`, a.id, field));
      }
    }
  }
  return out;
}
