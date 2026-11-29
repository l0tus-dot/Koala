import { formatIp, inNetwork, isHostAddress, networkOf, parseCidr, parseIp } from '../../addressing/ip';
import { routerSubnets, subnetConflicts } from '../../generators/cisco-ios/router';
import type { Subnet } from '../../generators/cisco-ios/router';
import type { Project } from '../../model/types';
import type { Alert } from '../types';
import { error, label, mgmtCidr } from '../util';
import type { Rule } from '../util';

/** Pourquoi l'IOS refuse cette adresse sur une interface ; null si elle est acceptée. */
function whyNotHost(ip: number, prefix: number): string | null {
  if (isHostAddress(ip, prefix)) return null;
  if (prefix < 1 || prefix > 30) return `le préfixe /${prefix} ne laisse aucune adresse d'hôte sur une interface Ethernet`;
  const net = networkOf(ip, prefix);
  const where = `du réseau ${formatIp(net)}/${prefix}`;
  return ip === net ? `c'est l'adresse ${where}` : `c'est l'adresse de diffusion ${where}`;
}

const refused = (subject: string, what: string, ip: number, why: string): string =>
  `${subject} : ${what} ${formatIp(ip)} est refusée par l'IOS (${why}) ; elle ne sera pas écrite.`;

/** Adresses d'interface, d'administration ou de passerelle que l'IOS refuse : réseau, diffusion, /0, /31, /32. */
function ipNotHost(p: Project): Alert[] {
  const out: Alert[] = [];
  p.vlans.forEach((v, i) => {
    const net = v.network.trim() ? parseCidr(v.network) : null;
    const gw = v.gateway?.trim() ? parseIp(v.gateway) : null;
    // Une passerelle hors du réseau est déjà signalée par gateway-outside-network.
    if (!net || gw === null || !inNetwork(gw, net.ip, net.prefix)) return;
    const why = whyNotHost(gw, net.prefix);
    if (why) out.push(error('ip-not-host', refused(`VLAN ${v.id}`, 'la passerelle', gw, why), undefined, `vlans[${i}].gateway`));
  });
  for (const d of p.devices) {
    if (d.kind === 'switch') {
      const c = mgmtCidr(d);
      const why = c && whyNotHost(c.ip, c.prefix);
      if (c && why) out.push(error('ip-not-host', refused(label(d), "l'adresse d'administration", c.ip, why), d.id, 'mgmt.ip'));
      continue;
    }
    d.interfaces.forEach((itf, i) => {
      const c = itf.ip.trim() ? parseCidr(itf.ip) : null;
      const why = c && whyNotHost(c.ip, c.prefix);
      if (c && why) {
        out.push(error('ip-not-host', refused(label(d), `l'adresse de l'interface ${itf.iface}`, c.ip, why), d.id, `interfaces[${i}].ip`));
      }
    });
  }
  return out;
}

const shown = (s: Subnet): string => `${formatIp(networkOf(s.ip, s.prefix))}/${s.prefix}`;

/** Deux réseaux qui se chevauchent sur un même routeur (interfaces physiques et sous-interfaces ROAS). */
function ifaceOverlap(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const d of p.devices) {
    if (d.kind !== 'router') continue;
    for (const [s, other] of subnetConflicts(routerSubnets(p, d))) {
      const field = s.source.kind === 'iface' ? `interfaces[${s.source.index}].ip` : 'roas.vlanIds';
      out.push(error('iface-overlap',
        `${label(d)} : le réseau de ${s.what} (${shown(s)}) chevauche celui de ${other.what} (${shown(other)}) : l'IOS refuse deux interfaces dans le même réseau, cette adresse ne sera pas écrite.`,
        d.id, field));
    }
  }
  return out;
}

export const addressRules: Rule[] = [
  { name: 'ip-not-host', run: ipNotHost },
  { name: 'iface-overlap', run: ifaceOverlap },
];
