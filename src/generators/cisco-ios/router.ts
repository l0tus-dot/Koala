import { fullIfaceName, modelPorts } from '../../catalog/ports';
import { broadcastOf, formatIp, networkOf, parseCidr, parseIp, prefixToMask } from '../../addressing/ip';
import type { DhcpPool, Project, RouterDevice, Vlan } from '../../model/types';
import { isVlanId } from '../../model/vlan';
import { oneLine, toDomainName } from '../sanitize';
import type { Block } from '../types';
import { block, commonBlocks } from './common';


/** Nom complet d'une interface valide (un seul port, présent dans le modèle connu) ; null sinon. */
function validIface(r: RouterDevice, iface: string): string | null {
  const ports = modelPorts(r.model, iface);
  return ports?.length === 1 ? fullIfaceName(ports[0]) : null;
}

function interfaceLines(r: RouterDevice): string[] {
  const lines: string[] = [];
  for (const i of r.interfaces) {
    const name = validIface(r, i.iface);
    if (!name) continue;
    lines.push(`interface ${name}`);
    const desc = oneLine(i.description).trim();
    if (desc) lines.push(` description ${desc}`);
    const cidr = parseCidr(i.ip);
    if (cidr) lines.push(` ip address ${formatIp(cidr.ip)} ${prefixToMask(cidr.prefix)}`);
    lines.push(' no shutdown', ' exit');
  }
  return lines;
}

function roasLines(project: Project, r: RouterDevice): string[] {
  const roas = r.roas;
  const parent = roas && validIface(r, roas.iface);
  if (!roas || !parent) return [];
  const helper = parseIp(roas.helperAddress);
  const lines = [`interface ${parent}`, ' no shutdown', ' exit'];
  const nativeVlan = isVlanId(roas.nativeVlan) ? roas.nativeVlan : undefined;
  const tagged = [...new Set(roas.vlanIds)].filter((id) => isVlanId(id) && id !== nativeVlan);
  const ids = nativeVlan === undefined ? tagged : [...tagged, nativeVlan];
  for (const id of ids) {
    const vlan = project.vlans.find((v) => v.id === id);
    const native = id === nativeVlan;
    if (!vlan && !native) continue;
    const cidr = vlan ? parseCidr(vlan.network) : null;
    const gw = vlan?.gateway ? parseIp(vlan.gateway) : null;
    const ip = cidr && gw !== null ? ` ip address ${formatIp(gw)} ${prefixToMask(cidr.prefix)}` : null;
    if (!native && !ip) continue;
    lines.push(
      `interface ${parent}.${id}`,
      ` description VLAN ${id}${native ? ' natif' : ''}`,
      ` encapsulation dot1Q ${id}${native ? ' native' : ''}`,
    );
    if (ip) lines.push(ip);
    if (ip && helper !== null) lines.push(` ip helper-address ${formatIp(helper)}`);
    lines.push(' exit');
  }
  return lines;
}

/** Exclusions par défaut : 10 premières adresses utilisables, plus la passerelle si elle est ailleurs. */
export function defaultExclusions(vlan: Vlan): { from: string; to: string }[] {
  const cidr = parseCidr(vlan.network);
  if (!cidr || cidr.prefix > 30) return [];
  const net = networkOf(cidr.ip, cidr.prefix);
  const first = net + 1;
  const last = broadcastOf(net, cidr.prefix) - 1;
  const to = Math.min(first + 9, last);
  const out = [{ from: formatIp(first), to: formatIp(to) }];
  const gw = vlan.gateway ? parseIp(vlan.gateway) : null;
  if (gw !== null && gw > to && gw <= last) out.push({ from: formatIp(gw), to: formatIp(gw) });
  return out;
}

function poolLines(project: Project, pool: DhcpPool): string[] {
  if (!isVlanId(pool.vlanId)) return [];
  const vlan = project.vlans.find((v) => v.id === pool.vlanId);
  const cidr = vlan && parseCidr(vlan.network);
  const gw = vlan?.gateway ? parseIp(vlan.gateway) : null;
  if (!vlan || !cidr || gw === null) return [];
  const lines: string[] = [];
  for (const e of pool.excluded) {
    const from = parseIp(e.from);
    const to = parseIp(e.to);
    if (from === null || to === null || from > to) continue;
    lines.push(`ip dhcp excluded-address ${formatIp(from)}${from === to ? '' : ` ${formatIp(to)}`}`);
  }
  lines.push(
    `ip dhcp pool VLAN${vlan.id}`,
    ` network ${formatIp(networkOf(cidr.ip, cidr.prefix))} ${prefixToMask(cidr.prefix)}`,
    ` default-router ${formatIp(gw)}`,
  );
  const dns = parseIp(pool.dns);
  if (dns !== null) lines.push(` dns-server ${formatIp(dns)}`);
  const domain = toDomainName(pool.domainName);
  if (domain) lines.push(` domain-name ${domain}`);
  lines.push(' exit');
  return lines;
}

function routeLines(r: RouterDevice): string[] {
  const lines: string[] = [];
  for (const route of r.staticRoutes) {
    const cidr = parseCidr(route.network);
    const hop = parseIp(route.nextHop);
    if (!cidr || hop === null) continue;
    lines.push(`ip route ${formatIp(networkOf(cidr.ip, cidr.prefix))} ${prefixToMask(cidr.prefix)} ${formatIp(hop)}`);
  }
  const def = parseIp(r.defaultRoute);
  if (def !== null) lines.push(`ip route 0.0.0.0 0.0.0.0 ${formatIp(def)}`);
  return lines;
}

export function generateRouter(project: Project, r: RouterDevice): Block[] {
  const { head, vty, save } = commonBlocks(r);
  return [
    ...head,
    block('interfaces', interfaceLines(r)),
    block('roas', roasLines(project, r)),
    block('dhcp', r.dhcp.flatMap((p) => poolLines(project, p))),
    block('routes', routeLines(r)),
    vty,
    ...(save ? [save] : []),
  ];
}
