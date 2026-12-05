import { formatIp, inNetwork, networkOf, overlaps, parseCidr, parseIp } from '../../addressing/ip';
import { routedPorts } from '../../generators/cisco-ios/l3';
import type { Project } from '../../model/types';
import type { Alert } from '../types';
import { checkIp, error, label, vlanNo, warning, writtenMgmtCidr } from '../util';
import type { Rule } from '../util';

function ipInvalid(p: Project): Alert[] {
  const out: Alert[] = [];
  p.vlans.forEach((v, i) => {
    const subject = `VLAN ${vlanNo(v.id)}`;
    checkIp(out, subject, undefined, v.network, 'cidr', `vlans[${i}].network`, 'le réseau');
    checkIp(out, subject, undefined, v.gateway, 'ip', `vlans[${i}].gateway`, 'la passerelle');
  });
  return out;
}

function vlanIdInvalid(p: Project): Alert[] {
  return p.vlans.flatMap((v, i) => {
    const bad = !Number.isInteger(v.id) || v.id < 1 || v.id > 4094 || (v.id >= 1002 && v.id <= 1005);
    return bad
      ? [error('vlan-id-invalid',
        `Le numéro de VLAN ${Number.isNaN(v.id) ? 'illisible' : `« ${v.id} »`} n'est pas utilisable : il doit être compris entre 1 et 4094, hors 1002 à 1005 (réservés).`,
        undefined, `vlans[${i}].id`)]
      : [];
  });
}

function vlan1Rename(p: Project): Alert[] {
  return p.vlans.flatMap((v, i) => v.id === 1 && v.name.trim()
    ? [warning('vlan1-rename', 'Le VLAN 1 existe toujours et ne peut pas être renommé : son nom ne sera pas écrit.', undefined, `vlans[${i}].name`)]
    : []);
}

function vlanDuplicate(p: Project): Alert[] {
  const seen = new Set<number>();
  const reported = new Set<number>();
  const out: Alert[] = [];
  p.vlans.forEach((v, i) => {
    if (Number.isNaN(v.id)) return; // vlan-id-invalid
    if (seen.has(v.id) && !reported.has(v.id)) {
      reported.add(v.id);
      out.push(error('vlan-duplicate', `Le VLAN ${vlanNo(v.id)} apparaît deux fois dans le plan d'adressage.`, undefined, `vlans[${i}].id`));
    }
    seen.add(v.id);
  });
  return out;
}

function networkOverlap(p: Project): Alert[] {
  const nets = p.vlans.flatMap((v, i) => {
    const c = v.network.trim() ? parseCidr(v.network) : null;
    return c ? [{ i, id: v.id, network: networkOf(c.ip, c.prefix), prefix: c.prefix }] : [];
  });
  const out: Alert[] = [];
  for (let a = 0; a < nets.length; a++) {
    for (let b = a + 1; b < nets.length; b++) {
      if (!overlaps(nets[a], nets[b])) continue;
      out.push(error('network-overlap',
        `Les réseaux des VLAN ${vlanNo(nets[a].id)} et ${vlanNo(nets[b].id)} se chevauchent (${formatIp(nets[a].network)}/${nets[a].prefix} et ${formatIp(nets[b].network)}/${nets[b].prefix}).`,
        undefined, `vlans[${nets[b].i}].network`));
    }
  }
  return out;
}

function gatewayOutsideNetwork(p: Project): Alert[] {
  return p.vlans.flatMap((v, i) => {
    const c = v.network.trim() ? parseCidr(v.network) : null;
    const gw = v.gateway?.trim() ? parseIp(v.gateway) : null;
    return c && gw !== null && !inNetwork(gw, c.ip, c.prefix)
      ? [error('gateway-outside-network', `VLAN ${vlanNo(v.id)} : la passerelle ${formatIp(gw)} n'est pas dans le réseau ${v.network}.`, undefined, `vlans[${i}].gateway`)]
      : [];
  });
}

/**
 * gatewayPrefix : passerelle d'un VLAN dans son réseau (préfixe du VLAN) ;
 * ifacePrefix : interface physique d'un routeur ou port routé d'un 3560 (son préfixe).
 */
type Use = { owner: string; deviceId?: string; field: string; gatewayPrefix?: number; ifacePrefix?: number };

function ipDuplicate(p: Project): Alert[] {
  const uses = new Map<number, Use[]>();
  const add = (ip: number | null, use: Use): void => {
    if (ip !== null) uses.set(ip, [...(uses.get(ip) ?? []), use]);
  };
  p.vlans.forEach((v, i) => {
    const gw = v.gateway?.trim() ? parseIp(v.gateway) : null;
    const net = v.network.trim() ? parseCidr(v.network) : null;
    const gatewayPrefix = gw !== null && net !== null && inNetwork(gw, net.ip, net.prefix) ? net.prefix : undefined;
    add(gw, { owner: `la passerelle du VLAN ${vlanNo(v.id)}`, field: `vlans[${i}].gateway`, gatewayPrefix });
  });
  for (const d of p.devices) {
    if (d.kind === 'switch') {
      add(writtenMgmtCidr(p, d)?.ip ?? null, { owner: `l'administration de ${label(d)}`, deviceId: d.id, field: 'mgmt.ip' });
      // Les SVI de routage portent la passerelle du VLAN : seules les adresses des ports routés s'ajoutent.
      for (const { rp, index } of routedPorts(d)) {
        const c = rp.ip.trim() ? parseCidr(rp.ip) : null;
        add(c ? c.ip : null, { owner: `le port routé ${rp.iface} de ${label(d)}`, deviceId: d.id, field: `l3.routedPorts[${index}].ip`, ifacePrefix: c?.prefix });
      }
    } else {
      d.interfaces.forEach((itf, i) => {
        const c = itf.ip.trim() ? parseCidr(itf.ip) : null;
        add(c ? c.ip : null, { owner: `l'interface ${itf.iface} de ${label(d)}`, deviceId: d.id, field: `interfaces[${i}].ip`, ifacePrefix: c?.prefix });
      });
    }
  }
  const out: Alert[] = [];
  for (const [ip, all] of uses) {
    // Une interface de routeur qui porte la passerelle d'un VLAN, avec le préfixe du VLAN, la dessert : pas un doublon.
    const list = all.filter((u) => u.gatewayPrefix === undefined || !all.some((x) => x.ifacePrefix === u.gatewayPrefix));
    if (list.length < 2) continue;
    const first = list.find((u) => u.deviceId) ?? list[0];
    out.push(error('ip-duplicate',
      `L'adresse ${formatIp(ip)} est utilisée plusieurs fois : ${list.map((u) => u.owner).join(', ')}.`, first.deviceId, first.field));
  }
  return out;
}

export const planRules: Rule[] = [
  { name: 'ip-invalid (plan)', run: ipInvalid },
  { name: 'vlan-id-invalid', run: vlanIdInvalid },
  { name: 'vlan-duplicate', run: vlanDuplicate },
  { name: 'vlan1-rename', run: vlan1Rename },
  { name: 'network-overlap', run: networkOverlap },
  { name: 'gateway-outside-network', run: gatewayOutsideNetwork },
  { name: 'ip-duplicate', run: ipDuplicate },
];
