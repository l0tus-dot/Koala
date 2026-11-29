import { formatIp, inNetwork, networkOf, overlaps, parseCidr, parseIp } from '../../addressing/ip';
import type { Project } from '../../model/types';
import type { Alert } from '../types';
import { error, label } from '../util';

function idAlerts(p: Project): Alert[] {
  const out: Alert[] = [];
  const seen = new Set<number>();
  const reported = new Set<number>();
  p.vlans.forEach((v, i) => {
    const bad = !Number.isInteger(v.id) || v.id < 1 || v.id > 4094 || (v.id >= 1002 && v.id <= 1005);
    if (bad) {
      out.push(error('vlan-id-invalid',
        `Le numéro de VLAN « ${v.id} » n'est pas utilisable : il doit être compris entre 1 et 4094, hors 1002 à 1005 (réservés).`,
        undefined, `vlans[${i}].id`));
    }
    if (seen.has(v.id) && !reported.has(v.id)) {
      reported.add(v.id);
      out.push(error('vlan-duplicate', `Le VLAN ${v.id} apparaît deux fois dans le plan d'adressage.`, undefined, `vlans[${i}].id`));
    }
    seen.add(v.id);
  });
  return out;
}

function networkAlerts(p: Project): Alert[] {
  const out: Alert[] = [];
  const nets: { i: number; id: number; network: number; prefix: number }[] = [];
  p.vlans.forEach((v, i) => {
    const cidr = v.network.trim() ? parseCidr(v.network) : null;
    if (v.network.trim() && !cidr) {
      out.push(error('ip-invalid', `VLAN ${v.id} : le réseau « ${v.network} » est illisible (attendu : 192.168.10.0/24).`, undefined, `vlans[${i}].network`));
    }
    if (cidr) nets.push({ i, id: v.id, network: networkOf(cidr.ip, cidr.prefix), prefix: cidr.prefix });
    const gwText = v.gateway?.trim() ?? '';
    const gw = gwText ? parseIp(gwText) : null;
    if (gwText && gw === null) {
      out.push(error('ip-invalid', `VLAN ${v.id} : la passerelle « ${v.gateway} » est illisible.`, undefined, `vlans[${i}].gateway`));
    }
    if (cidr && gw !== null && !inNetwork(gw, cidr.ip, cidr.prefix)) {
      out.push(error('gateway-outside-network',
        `VLAN ${v.id} : la passerelle ${formatIp(gw)} n'est pas dans le réseau ${v.network}.`, undefined, `vlans[${i}].gateway`));
    }
  });
  for (let a = 0; a < nets.length; a++) {
    for (let b = a + 1; b < nets.length; b++) {
      if (overlaps(nets[a], nets[b])) {
        out.push(error('network-overlap',
          `Les réseaux des VLAN ${nets[a].id} et ${nets[b].id} se chevauchent (${formatIp(nets[a].network)}/${nets[a].prefix} et ${formatIp(nets[b].network)}/${nets[b].prefix}).`,
          undefined, `vlans[${nets[b].i}].network`));
      }
    }
  }
  return out;
}

type Use = { owner: string; deviceId?: string; field: string };

function duplicateIpAlerts(p: Project): Alert[] {
  const uses = new Map<number, Use[]>();
  const add = (ip: number | null, use: Use): void => {
    if (ip !== null) uses.set(ip, [...(uses.get(ip) ?? []), use]);
  };
  p.vlans.forEach((v, i) => {
    add(v.gateway?.trim() ? parseIp(v.gateway) : null, { owner: `la passerelle du VLAN ${v.id}`, field: `vlans[${i}].gateway` });
  });
  for (const d of p.devices) {
    if (d.kind === 'switch') {
      const c = d.mgmt?.ip.trim() ? parseCidr(d.mgmt.ip) : null;
      add(c ? c.ip : null, { owner: `l'administration de ${label(d)}`, deviceId: d.id, field: 'mgmt.ip' });
    } else {
      d.interfaces.forEach((itf, i) => {
        const c = itf.ip.trim() ? parseCidr(itf.ip) : null;
        add(c ? c.ip : null, { owner: `l'interface ${itf.iface} de ${label(d)}`, deviceId: d.id, field: `interfaces[${i}].ip` });
      });
    }
  }
  const out: Alert[] = [];
  for (const [ip, list] of uses) {
    if (list.length < 2) continue;
    const first = list.find((u) => u.deviceId) ?? list[0];
    out.push(error('ip-duplicate',
      `L'adresse ${formatIp(ip)} est utilisée plusieurs fois : ${list.map((u) => u.owner).join(', ')}.`, first.deviceId, first.field));
  }
  return out;
}

export function planRules(p: Project): Alert[] {
  return [...idAlerts(p), ...networkAlerts(p), ...duplicateIpAlerts(p)];
}
