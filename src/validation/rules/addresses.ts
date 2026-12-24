import { formatIp, inNetwork, isHostAddress, networkOf, parseCidr, parseIp } from '../../addressing/ip';
import { l3Subnets, routedPorts } from '../../generators/cisco-ios/l3';
import { subnetConflicts } from '../../generators/cisco-ios/router-ifaces';
import type { Subnet } from '../../generators/cisco-ios/router-ifaces';
import type { Device, Project } from '../../model/types';
import type { Alert } from '../types';
import { error, label, vlanNo, whyNotUnicast, writtenMgmtCidr } from '../util';
import type { Rule } from '../util';

/** Pourquoi l'IOS refuse cette adresse sur une interface ; null si elle est acceptée. */
export function whyNotHost(ip: number, prefix: number): string | null {
  if (isHostAddress(ip, prefix)) return null;
  if (prefix < 1 || prefix > 30) return `le préfixe /${prefix} ne laisse aucune adresse d'hôte sur une interface Ethernet`;
  const why = whyNotUnicast(ip);
  if (why) return why;
  const net = networkOf(ip, prefix);
  const where = `du réseau ${formatIp(net)}/${prefix}`;
  return ip === net ? `c'est l'adresse ${where}` : `c'est l'adresse de diffusion ${where}`;
}

const refused = (subject: string, what: string, ip: number, why: string): string =>
  `${subject} : ${what} ${formatIp(ip)} est refusée par l'IOS (${why}) ; elle ne sera pas écrite.`;

/** Adresses d'interface, d'administration ou de passerelle que l'IOS refuse : réseau, diffusion, /0, /31, /32, premier octet 0, 127 ou à partir de 224. */
function ipNotHost(p: Project): Alert[] {
  const out: Alert[] = [];
  p.vlans.forEach((v, i) => {
    const net = v.network.trim() ? parseCidr(v.network) : null;
    const gw = v.gateway?.trim() ? parseIp(v.gateway) : null;
    // Une passerelle hors du réseau est déjà signalée par gateway-outside-network.
    if (!net || gw === null || !inNetwork(gw, net.ip, net.prefix)) return;
    const why = whyNotHost(gw, net.prefix);
    if (why) out.push(error('ip-not-host', refused(`VLAN ${vlanNo(v.id)}`, 'la passerelle', gw, why)
      + ' Sans elle, ni l\'interface de routage de ce VLAN (sous-interface ou SVI) ni son pool DHCP ne seront écrits.', undefined, `vlans[${i}].gateway`));
  });
  return out;
}

function deviceIpNotHost(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const d of p.devices) {
    if (d.kind === 'switch') {
      const c = writtenMgmtCidr(p, d);
      const why = c && whyNotHost(c.ip, c.prefix);
      if (c && why) out.push(error('ip-not-host', refused(label(d), "l'adresse d'administration", c.ip, why), d.id, 'mgmt.ip'));
      for (const { rp, index } of routedPorts(d)) {
        const r = rp.ip.trim() ? parseCidr(rp.ip) : null;
        const whyRp = r && whyNotHost(r.ip, r.prefix);
        if (r && whyRp) {
          out.push(error('ip-not-host', refused(label(d), `l'adresse du port routé ${rp.iface}`, r.ip, whyRp), d.id, `l3.routedPorts[${index}].ip`));
        }
      }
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

/** Champ de la saisie d'où vient une adresse candidate. */
function sourceField(d: Device, s: Subnet): string {
  switch (s.source.kind) {
    case 'iface': return `interfaces[${s.source.index}].ip`;
    case 'roas': return 'roas.vlanIds';
    case 'mgmt': return 'mgmt.ip';
    case 'routed': return `l3.routedPorts[${s.source.index}].ip`;
    case 'svi': {
      const id = s.source.vlanId;
      const i = d.kind === 'switch' ? d.l3?.svis.findIndex((x) => x.vlanId === id) ?? -1 : -1;
      return `l3.svis[${Math.max(i, 0)}].vlanId`;
    }
  }
}

/**
 * Deux réseaux qui se chevauchent sur un même équipement de niveau 3 : interfaces et sous-interfaces ROAS d'un routeur ;
 * SVI d'administration, SVI de routage et ports routés d'un 3560.
 */
function ifaceOverlap(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const d of p.devices) {
    for (const [s, other] of subnetConflicts(l3Subnets(p, d))) {
      const dropped = s.source.kind === 'svi' ? 'la SVI de routage ne sera pas écrite' : 'cette adresse ne sera pas écrite';
      out.push(error('iface-overlap',
        `${label(d)} : le réseau de ${s.what} (${shown(s)}) chevauche celui de ${other.what} (${shown(other)}) : l'IOS refuse deux interfaces dans le même réseau, ${dropped}.`,
        d.id, sourceField(d, s)));
    }
  }
  return out;
}

export const addressRules: Rule[] = [
  { name: 'ip-not-host', run: ipNotHost },
  { name: 'ip-not-host (équipements)', run: deviceIpNotHost, each: true },
  { name: 'iface-overlap', run: ifaceOverlap, each: true },
];
