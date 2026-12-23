import { formatIp, inNetwork, isHostAddress, parseIp } from '../../addressing/ip';
import { modelPorts } from '../../catalog/ports';
import type { LinkRef, Project } from '../../model/types';
import { hostNet } from '../host-net';
import type { Alert } from '../types';
import { checkIp, error, hostLabel, label, warning, whyNotUnicast } from '../util';
import type { Rule } from '../util';
import { whyNotHost } from './addresses';
import { freeRanges, notExcluded, relays, writtenPools } from './dhcp';
import { linksOf } from './links';

/** Postes et serveurs : branchement, adresse, DHCP. */
function hosts(p: Project): Alert[] {
  if (!p.hosts?.length) return [];
  const out: Alert[] = [];
  const models = new Map(p.devices.map((d) => [d.id, d.model]));
  const key = (l: LinkRef) => `${l.deviceId} ${modelPorts(models.get(l.deviceId) ?? '', l.iface)?.[0] ?? l.iface.trim()}`;
  const taken = new Map<string, string>();
  for (const d of p.devices) {
    for (const { iface, link } of linksOf(d)) {
      const other = p.devices.find((x) => x.id === link.deviceId);
      if (!other) continue;
      taken.set(key({ deviceId: d.id, iface }), `le câble vers ${label(other)}`);
      taken.set(key(link), `le câble vers ${label(d)}`);
    }
  }
  const relayed = new Set(relays(p).flatMap((r) => r.vlans));
  const pools = writtenPools(p).map((e, _, all) => ({ e, ranges: freeRanges(e, all) }));
  const servers = p.hosts.filter((h) => h.kind === 'server' && !h.dhcp).map((h) => ({ name: hostLabel(h), ip: parseIp(h.ip) }));
  for (const h of p.hosts) {
    const name = hostLabel(h);
    const n = hostNet(p, h);
    const by = h.link && taken.get(key(h.link));
    if (h.link && !by) taken.set(key(h.link), name);
    if (by) out.push(error('host-port', `${name} : le port ${h.link!.iface.trim()} est déjà pris par ${by}.`, h.id, 'link'));
    else if (n.cause) out.push((n.cause === 'host-unplugged' ? warning : error)(n.cause, `${name} : ${n.why}.`, h.id, 'link'));

    checkIp(out, name, h.id, h.dns, 'ip', 'dns', "l'adresse du serveur DNS");
    if (h.dhcp) {
      // Relais vers un serveur : c'est lui qui distribue ; un relais vers un équipement sans pool a déjà son alerte.
      if (n.net && !n.pool && !(n.vlan && relayed.has(n.vlan.id))) {
        const { net, vlan } = n;
        const server = servers.find((s) => s.ip !== null && isHostAddress(s.ip, net.prefix) && inNetwork(s.ip, net.ip, net.prefix));
        const asks = `${name} : elle demande son adresse en DHCP, mais aucun pool DHCP ne sert ${vlan ? `le VLAN ${vlan.id}` : 'son réseau'}`;
        out.push(server ? warning('host-no-dhcp', `${asks}. Vérifie que ${server.name} distribue les adresses.`, h.id, 'dhcp')
          : error('host-no-dhcp', `${asks}. ${vlan ? 'Ajoute un pool' : "Ajoute ce réseau au plan d'adressage, puis son pool"}, ou donne-lui une adresse fixe.`, h.id, 'dhcp'));
      }
      continue;
    }
    checkIp(out, name, h.id, h.ip, 'ip', 'ip', "l'adresse IP");
    const ip = parseIp(h.ip);
    if (!h.ip.trim()) out.push(error('host-ip', `${name} : son adresse IP est à remplir, ou à demander en DHCP.`, h.id, 'ip'));
    if (ip === null) continue;
    const why = !n.net ? whyNotUnicast(ip)
      : inNetwork(ip, n.net.ip, n.net.prefix) ? whyNotHost(ip, n.net.prefix)
        : `elle n'est pas dans le réseau ${formatIp(n.net.ip)}/${n.net.prefix}${n.vlan ? ` du VLAN ${n.vlan.id}` : ''}`;
    if (why) out.push(error('host-ip', `${name} : l'adresse ${formatIp(ip)} ne convient pas (${why}).`, h.id, 'ip'));
    else for (const { e, ranges } of pools) {
      if (e.vlan === n.vlan && ranges.some((r) => ip >= r.from && ip <= r.to)) out.push(notExcluded(e, ranges, ip, `l'adresse fixe de ${name} (${formatIp(ip)})`));
    }
  }
  return out;
}

export const hostRules: Rule[] = [{ name: 'machines', run: hosts }];
