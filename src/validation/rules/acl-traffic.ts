import { inNetwork, networkOf, overlaps, parseCidr, parseIp } from '../../addressing/ip';
import { aclTargets, deviceAcls, ruleText } from '../../generators/cisco-ios/acl';
import { l3WrittenSubnets, poolLines, switchL3 } from '../../generators/cisco-ios/l3';
import { ripActive, ripIfaces } from '../../generators/cisco-ios/rip';
import type { Subnet } from '../../generators/cisco-ios/router-ifaces';
import type { Acl, AclAddr, Device, Project } from '../../model/types';
import type { Alert } from '../types';
import { label, warning } from '../util';
import type { Rule } from '../util';
import { aclName, bindingsOf } from './acl';
import { pools } from './dhcp';

/* ACL en entrée qui rejette un trafic dont l'équipement a besoin : demandes DHCP des postes, mises à jour RIP des voisins. */

type Net = { ip: number; prefix: number };
/** Trafic UDP reçu ; `src` : toutes les sources possibles. */
type Traffic = { src: Net; dst: number; port: number };

const netOf = (a: AclAddr): Net | null => {
  if (a.kind === 'any') return { ip: 0, prefix: 0 };
  if (a.kind === 'net') return parseCidr(a.cidr);
  const ip = parseIp(a.ip);
  return ip === null ? null : { ip, prefix: 32 };
};
const covers = (a: Net, b: Net): boolean => a.prefix <= b.prefix && inNetwork(b.ip, a.ip, a.prefix);
const meets = (a: Net, b: Net): boolean => overlaps({ network: a.ip, prefix: a.prefix }, { network: b.ip, prefix: b.prefix });

/** Rien de ce trafic ne passe. Une ACL sans « permit » écrit (acl-no-permit, acl-empty) n'est pas examinée. */
function drops(acl: Acl, t: Traffic): boolean {
  const rules = acl.rules.filter((r) => ruleText(acl, r) !== null);
  if (!rules.some((r) => r.action === 'permit')) return false;
  for (const r of rules) {
    if (acl.type === 'extended') {
      const dst = netOf(r.dst);
      const udp = r.protocol === 'ip' || (r.protocol === 'udp' && (r.port ?? t.port) === t.port);
      if (!udp || !dst || !inNetwork(t.dst, dst.ip, dst.prefix)) continue;
    }
    const src = netOf(r.src);
    if (src && r.action === 'permit' && meets(src, t.src)) return false;
    if (src && r.action === 'deny' && covers(src, t.src)) return true;
  }
  return true;
}

/** ACL en entrée par interface (la dernière l'emporte, comme sur l'IOS), avec l'index de son application. */
function inbound(p: Project, d: Device): Map<string, { acl: Acl; j: number }> {
  const acls = new Map(deviceAcls(d).map(({ acl }) => [acl.id, acl]));
  const targets = new Set(aclTargets(p, d));
  const out = new Map<string, { acl: Acl; j: number }>();
  bindingsOf(d).forEach((b, j) => {
    const acl = acls.get(b.aclId);
    if (acl && b.direction === 'in' && targets.has(b.iface)) out.set(b.iface, { acl, j });
  });
  return out;
}

/** Interface d'une adresse écrite, telle qu'une application d'ACL la désigne. */
function targetOf(d: Device, { source }: Subnet): string {
  if (source.kind === 'iface') return d.kind === 'router' ? d.interfaces[source.index].iface : '';
  if (source.kind === 'routed') return d.kind === 'switch' ? d.l3?.routedPorts[source.index].iface ?? '' : '';
  if (source.kind === 'roas') return d.kind === 'router' ? `${d.roas?.iface}.${source.vlanId}` : '';
  return `Vlan${source.vlanId}`;
}

/** Réseaux des pools DHCP que l'équipement écrit : calculés une fois par équipement. */
function writtenPoolNets(p: Project, d: Device): Net[] {
  return pools(p).flatMap(({ r, pool, vlan }) => {
    const c = r === d && vlan ? parseCidr(vlan.network) : null;
    return c !== null && poolLines(p, pool).length > 0 ? [c] : [];
  });
}

/** L'interface de cette adresse sert le DHCP : relais, ou pool écrit pour son réseau. */
function servesDhcp(d: Device, s: Subnet, poolNets: Net[]): boolean {
  const source = s.source;
  let helper = '';
  if (source.kind === 'roas' && d.kind === 'router') helper = d.roas?.helperAddress ?? '';
  if (source.kind === 'svi' && d.kind === 'switch') helper = switchL3(d)?.svis.find((x) => x.vlanId === source.vlanId)?.helperAddress ?? '';
  if (parseIp(helper) !== null) return true;
  return poolNets.some((c) => c.prefix === s.prefix && inNetwork(c.ip, s.ip, s.prefix));
}

function blocksDhcp(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const acls = inbound(p, d);
    let poolNets: Net[] | null = null;
    return l3WrittenSubnets(p, d).flatMap((s) => {
      const iface = targetOf(d, s);
      const on = acls.get(iface);
      if (!on || !servesDhcp(d, s, poolNets ??= writtenPoolNets(p, d)) || !drops(on.acl, { src: { ip: 0, prefix: 32 }, dst: 0xffffffff, port: 67 })) return [];
      const add = on.acl.type === 'extended' ? 'permit udp any any eq 67' : 'permit host 0.0.0.0';
      return [warning('acl-blocks-dhcp',
        `${label(d)} : ${aclName(on.acl)}, en entrée sur ${iface}, rejette les demandes DHCP des postes (de 0.0.0.0 vers 255.255.255.255, port UDP 67) : ils ne recevront pas d'adresse. Ajoute en tête « ${add} ».`,
        d.id, `aclBindings[${on.j}]`)];
    });
  });
}

/** Adresses des voisins qui émettent en RIP dans ce réseau ; tout le réseau si aucun n'est connu. */
function ripSources(p: Project, d: Device, s: Subnet): Net[] {
  const known = p.devices.filter((o) => o !== d && ripActive(o)).flatMap((o) => ripIfaces(p, o))
    .filter((i) => i.announced && !i.passive && inNetwork(i.subnet.ip, s.ip, s.prefix))
    .map((i): Net => ({ ip: i.subnet.ip, prefix: 32 }));
  return known.length ? known : [{ ip: networkOf(s.ip, s.prefix), prefix: s.prefix }];
}

function blocksRip(p: Project): Alert[] {
  return p.devices.filter(ripActive).flatMap((d) => {
    const acls = inbound(p, d);
    return ripIfaces(p, d).filter((i) => i.announced && !i.passive).flatMap(({ subnet }) => {
      const iface = targetOf(d, subnet);
      const on = acls.get(iface);
      // 224.0.0.9 : destination des mises à jour RIPv2.
      if (!on || !ripSources(p, d, subnet).some((src) => drops(on.acl, { src, dst: 0xe0000009, port: 520 }))) return [];
      const add = on.acl.type === 'extended' ? '« permit udp any any eq 520 »' : "une règle « permit » pour l'adresse du voisin";
      return [warning('acl-blocks-rip',
        `${label(d)} : ${aclName(on.acl)}, en entrée sur ${iface}, rejette les mises à jour RIP reçues (vers 224.0.0.9, port UDP 520) : leurs routes ne seront pas apprises par cette interface. Ajoute en tête ${add}, ou rends l'interface passive s'il n'y a pas de routeur de ce côté.`,
        d.id, `aclBindings[${on.j}]`)];
    });
  });
}

export const aclTrafficRules: Rule[] = [
  { name: 'acl-blocks-dhcp', run: blocksDhcp },
  { name: 'acl-blocks-rip', run: blocksRip },
];
