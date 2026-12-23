import { formatIp, inNetwork, networkOf, overlaps, parseCidr, parseIp } from '../../addressing/ip';
import { routedPorts } from '../../generators/cisco-ios/l3';
import { parkNameWritten, vlanName } from '../../generators/cisco-ios/switch';
import type { Project } from '../../model/types';
import { isBuiltinVlan, isUsableVlanId } from '../../model/vlan';
import type { Alert } from '../types';
import { checkIp, error, hostLabel, label, vlanNo, warning, writtenMgmtCidr } from '../util';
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
    return !isUsableVlanId(v.id)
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
  // Les machines d'abord : l'alerte se place sur la première, souvent celle à corriger.
  for (const h of p.hosts ?? []) if (!h.dhcp) add(parseIp(h.ip), { owner: hostLabel(h), deviceId: h.id, field: 'ip' });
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
    // Passerelle du VLAN portée par une seule interface, mais avec un autre masque : c'est le masque qu'il faut corriger.
    const gw = list.find((u) => u.gatewayPrefix !== undefined);
    const itf = list.find((u) => u.ifacePrefix !== undefined);
    if (list.length === 2 && gw && itf && itf.ifacePrefix !== gw.gatewayPrefix) {
      out.push(error('gateway-mask-mismatch',
        `${itf.owner[0].toUpperCase()}${itf.owner.slice(1)} porte ${gw.owner} (${formatIp(ip)}), mais avec le masque /${itf.ifacePrefix} au lieu du /${gw.gatewayPrefix} du plan : les postes du VLAN ne la joindront pas. Mets /${gw.gatewayPrefix}.`,
        itf.deviceId, itf.field));
      continue;
    }
    const first = list.find((u) => u.deviceId) ?? list[0];
    out.push(error('ip-duplicate',
      `L'adresse ${formatIp(ip)} est utilisée plusieurs fois : ${list.map((u) => u.owner).join(', ')}.`, first.deviceId, first.field));
  }
  return out;
}

/** Réseau du plan saisi avec des bits d'hôte (192.168.10.7/24) : il est écrit avec l'adresse du réseau (pool DHCP, RIP…). */
function networkMisaligned(p: Project): Alert[] {
  return p.vlans.flatMap((v, i) => {
    const c = parseCidr(v.network);
    if (!c || networkOf(c.ip, c.prefix) === c.ip) return [];
    return [warning('network-misaligned',
      `VLAN ${vlanNo(v.id)} : le réseau ${v.network.trim()} n'est pas une adresse de réseau (bits d'hôte) : il sera écrit ${formatIp(networkOf(c.ip, c.prefix))}/${c.prefix}. Saisis l'adresse du réseau.`,
      undefined, `vlans[${i}].network`)];
  });
}

const NAME_RULES = "l'IOS n'accepte ni espace, ni accent, ni caractère spécial, et coupe le nom à 32 caractères";

/**
 * Nom de VLAN écrit autrement qu'il n'est saisi : plan (sauf VLAN 1 et réservés) et VLAN des ports inutilisés.
 * Nom du plan : seulement si un switch crée ce VLAN avec ce nom, c'est-à-dire l'a dans sa liste de VLAN (comme le
 * générateur, vlansPlan) ; sinon le nom n'est écrit nulle part.
 */
function vlanNameChanged(p: Project): Alert[] {
  const changed = (typed: string): string | null => {
    const written = vlanName(typed);
    if (!typed.trim() || written === typed.trim()) return null;
    return written
      ? `le nom « ${typed.trim()} » sera écrit « ${written} » (${NAME_RULES}).`
      : `le nom « ${typed.trim()} » ne garde aucun caractère accepté (${NAME_RULES}) : le VLAN sera créé sans nom.`;
  };
  const plan = p.vlans.flatMap((v, i) => {
    const written = p.devices.some((d) => d.kind === 'switch' && d.vlanIds.includes(v.id));
    const text = isBuiltinVlan(v.id) || !written ? null : changed(v.name);
    return text ? [warning('vlan-name-changed', `VLAN ${vlanNo(v.id)} : ${text}`, undefined, `vlans[${i}].name`)] : [];
  });
  const park = p.devices.flatMap((d) => {
    const text = d.kind === 'switch' && d.parkUnused && parkNameWritten(p, d) ? changed(d.parkUnused.name) : null;
    return text ? [warning('vlan-name-changed', `${label(d)} : VLAN des ports inutilisés, ${text}`, d.id, 'parkUnused.name')] : [];
  });
  return [...plan, ...park];
}

export const planRules: Rule[] = [
  { name: 'ip-invalid (plan)', run: ipInvalid },
  { name: 'vlan-id-invalid', run: vlanIdInvalid },
  { name: 'vlan-duplicate', run: vlanDuplicate },
  { name: 'vlan1-rename', run: vlan1Rename },
  { name: 'network-overlap', run: networkOverlap },
  { name: 'gateway-outside-network', run: gatewayOutsideNetwork },
  { name: 'ip-duplicate', run: ipDuplicate },
  { name: 'network-misaligned (plan)', run: networkMisaligned },
  { name: 'vlan-name-changed', run: vlanNameChanged },
];
