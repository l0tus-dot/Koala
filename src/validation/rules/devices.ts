import { formatIp, inNetwork, parseCidr, parseIp } from '../../addressing/ip';
import type { Device, Project, RouterDevice, SwitchDevice } from '../../model/types';
import { toIosWord } from '../../generators/sanitize';
import type { Alert } from '../types';
import { error, label, portList, singlePort, warning } from '../util';

type Kind = 'ip' | 'cidr';

/** Ajoute une alerte ip-invalid si la valeur est non vide mais illisible. */
function checkIp(out: Alert[], d: Device, value: string, kind: Kind, field: string, what: string): void {
  const text = value.trim();
  if (!text) return;
  const ok = kind === 'ip' ? parseIp(text) !== null : parseCidr(text) !== null;
  if (!ok) {
    const hint = kind === 'cidr' ? ' (attendu : 192.168.10.2/24)' : '';
    out.push(error('ip-invalid', `${label(d)} : ${what} « ${value} » est illisible${hint}.`, d.id, field));
  }
}

function addressAlerts(d: Device): Alert[] {
  const out: Alert[] = [];
  if (d.kind === 'switch') {
    if (d.mgmt) {
      checkIp(out, d, d.mgmt.ip, 'cidr', 'mgmt.ip', "l'adresse d'administration");
      checkIp(out, d, d.mgmt.defaultGateway, 'ip', 'mgmt.defaultGateway', "la passerelle par défaut d'administration");
    }
    return out;
  }
  d.interfaces.forEach((itf, i) => {
    checkIp(out, d, itf.ip, 'cidr', `interfaces[${i}].ip`, `l'adresse de l'interface ${itf.iface}`);
  });
  if (d.roas) checkIp(out, d, d.roas.helperAddress, 'ip', 'roas.helperAddress', "l'adresse du serveur DHCP (helper)");
  d.staticRoutes.forEach((r, i) => {
    checkIp(out, d, r.network, 'cidr', `staticRoutes[${i}].network`, `le réseau de la route statique ${i + 1}`);
    checkIp(out, d, r.nextHop, 'ip', `staticRoutes[${i}].nextHop`, `le prochain saut de la route statique ${i + 1}`);
  });
  checkIp(out, d, d.defaultRoute, 'ip', 'defaultRoute', 'la route par défaut');
  d.dhcp.forEach((pool, i) => {
    checkIp(out, d, pool.dns, 'ip', `dhcp[${i}].dns`, `le serveur DNS du pool VLAN ${pool.vlanId}`);
    pool.excluded.forEach((e, j) => {
      checkIp(out, d, e.from, 'ip', `dhcp[${i}].excluded[${j}].from`, `le début de l'exclusion ${j + 1} du pool VLAN ${pool.vlanId}`);
      checkIp(out, d, e.to, 'ip', `dhcp[${i}].excluded[${j}].to`, `la fin de l'exclusion ${j + 1} du pool VLAN ${pool.vlanId}`);
    });
  });
  return out;
}

function hostnameAlerts(d: Device): Alert[] {
  if (!d.hostname.trim()) {
    return [warning('hostname-invalid', "Un équipement n'a pas de nom : la commande « hostname » sera omise.", d.id, 'hostname')];
  }
  if (toIosWord(d.hostname, 63) !== d.hostname || !/^[A-Za-z]/.test(d.hostname)) {
    return [warning('hostname-invalid',
      `${label(d)} : le nom doit commencer par une lettre et ne contenir ni espace ni accent (« ${toIosWord(d.hostname, 63) || '...'} » sera utilisé).`,
      d.id, 'hostname')];
  }
  return [];
}

function usedTwice(d: Device, uses: { iface: string; owner: string }[]): Alert[] {
  const byIface = new Map<string, string[]>();
  for (const u of uses) byIface.set(u.iface, [...(byIface.get(u.iface) ?? []), u.owner]);
  const out: Alert[] = [];
  for (const [iface, owners] of byIface) {
    if (owners.length > 1) {
      out.push(error('iface-used-twice', `${label(d)} : l'interface ${iface} est utilisée plusieurs fois (${owners.join(', ')}).`, d.id));
    }
  }
  return out;
}

function switchAlerts(p: Project, sw: SwitchDevice): Alert[] {
  const out: Alert[] = [];
  const plan = new Set(p.vlans.map((v) => v.id));
  const uses: { iface: string; owner: string }[] = [];
  sw.access.forEach((a, i) => {
    const ports = portList(sw, a.ports);
    if (ports) ports.forEach((x) => uses.push({ iface: x, owner: 'port d\'accès' }));
    else out.push(error('iface-unknown', `${label(sw)} : les ports d'accès « ${a.ports} » n'existent pas sur ce modèle.`, sw.id, `access[${i}].ports`));
    if (!plan.has(a.vlanId)) {
      out.push(error('vlan-not-in-plan', `${label(sw)} : les ports « ${a.ports} » sont dans le VLAN ${a.vlanId}, absent du plan d'adressage.`, sw.id, `access[${i}].vlanId`));
    } else if (!sw.vlanIds.includes(a.vlanId)) {
      out.push(error('vlan-not-on-switch', `${label(sw)} : les ports « ${a.ports} » sont dans le VLAN ${a.vlanId}, qui n'est pas créé sur ce switch.`, sw.id, `access[${i}].vlanId`));
    }
  });
  sw.trunks.forEach((t, i) => {
    const port = singlePort(sw, t.iface);
    if (port) uses.push({ iface: port, owner: 'trunk' });
    else out.push(error('iface-unknown', `${label(sw)} : l'interface trunk « ${t.iface} » n'existe pas sur ce modèle.`, sw.id, `trunks[${i}].iface`));
    for (const id of new Set(t.allowedVlans)) {
      if (!plan.has(id)) {
        out.push(error('vlan-not-in-plan', `${label(sw)} : le trunk ${t.iface} autorise le VLAN ${id}, absent du plan d'adressage.`, sw.id, `trunks[${i}].allowedVlans`));
      }
    }
  });
  if (sw.mgmt) {
    if (!plan.has(sw.mgmt.vlanId)) {
      out.push(error('vlan-not-in-plan', `${label(sw)} : le VLAN d'administration ${sw.mgmt.vlanId} est absent du plan d'adressage.`, sw.id, 'mgmt.vlanId'));
    }
    const ip = parseCidr(sw.mgmt.ip);
    const gw = parseIp(sw.mgmt.defaultGateway);
    if (ip && gw !== null && !inNetwork(gw, ip.ip, ip.prefix)) {
      out.push(error('mgmt-gateway-outside',
        `${label(sw)} : la passerelle par défaut ${formatIp(gw)} n'est pas dans le réseau de l'adresse d'administration ${sw.mgmt.ip}.`,
        sw.id, 'mgmt.defaultGateway'));
    }
  }
  return [...out, ...usedTwice(sw, uses)];
}

function routerAlerts(p: Project, r: RouterDevice): Alert[] {
  const out: Alert[] = [];
  const plan = new Set(p.vlans.map((v) => v.id));
  const uses: { iface: string; owner: string }[] = [];
  r.interfaces.forEach((itf, i) => {
    const port = singlePort(r, itf.iface);
    if (port) uses.push({ iface: port, owner: 'adresse IP' });
    else out.push(error('iface-unknown', `${label(r)} : l'interface « ${itf.iface} » n'existe pas sur ce modèle.`, r.id, `interfaces[${i}].iface`));
  });
  if (r.roas) {
    const port = singlePort(r, r.roas.iface);
    if (port) uses.push({ iface: port, owner: 'routeur sur un tronc (ROAS)' });
    else out.push(error('iface-unknown', `${label(r)} : l'interface ROAS « ${r.roas.iface} » n'existe pas sur ce modèle.`, r.id, 'roas.iface'));
    for (const id of new Set(r.roas.vlanIds)) {
      if (!plan.has(id)) out.push(error('vlan-not-in-plan', `${label(r)} : le ROAS dessert le VLAN ${id}, absent du plan d'adressage.`, r.id, 'roas.vlanIds'));
    }
    const native = r.roas.nativeVlan;
    if (native !== undefined && !plan.has(native)) {
      out.push(error('vlan-not-in-plan', `${label(r)} : le VLAN natif ${native} du ROAS est absent du plan d'adressage.`, r.id, 'roas.nativeVlan'));
    }
  }
  return [...out, ...usedTwice(r, uses)];
}

export function deviceRules(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const d of p.devices) {
    out.push(...addressAlerts(d), ...hostnameAlerts(d));
    out.push(...(d.kind === 'switch' ? switchAlerts(p, d) : routerAlerts(p, d)));
  }
  return out;
}
