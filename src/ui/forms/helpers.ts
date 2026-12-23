import { tick } from 'svelte';
import { broadcastOf, formatIp, inNetwork, networkInfo, networkOf, parseCidr, parseIp } from '../../addressing/ip';
import { getModel, isUplink } from '../../catalog/models';
import { inRange } from '../../generators/cisco-ios/acl';
import { l3Active, poolExclusions, switchL3 } from '../../generators/cisco-ios/l3';
import { vlanGateway } from '../../generators/cisco-ios/router-ifaces';
import { firstFreeAclNumber } from '../../model/factories';
import { MAX_PORT_ROWS } from '../../persistence/file';
import { toast } from '../motion/toasts.svelte';
import type { Acl, Project, SwitchDevice, Vlan } from '../../model/types';
import type { Alert } from '../../validation/types';

/** « 10 – Admin », ou « 10 » sans nom ; numéro illisible dans le fichier : « sans numéro ». */
export function vlanLabel(v: Vlan): string {
  const id = Number.isNaN(v.id) ? 'sans numéro' : `${v.id}`;
  return v.name ? `${id} – ${v.name}` : id;
}

/** Numéro du VLAN d'une interface (« Vlan10 », « Gi0/0.10 »), pour data-vlan ; undefined sinon ou s'il y en a plusieurs. */
export const ifaceVlan = (iface: string): string | undefined => /^(?:Vlan|[^, ]+\.)(\d+)$/.exec(iface)?.[1];

/** Pourquoi un VLAN n'a pas de détails (networkInfo nul) ; where : où le corriger. */
export const networkHint = (v: Vlan, where = ''): string =>
  `${v.network.trim() ? 'Réseau illisible ou inutilisable pour un VLAN : à corriger' : 'Réseau à compléter'}${where}.`;

/**
 * Texte de la confirmation de suppression d'un VLAN (plan du projet et mode équipement seul), fidèle à
 * removeVlanUsages : ports d'accès et administration n'ont pas de VLAN de remplacement sûr, ils restent et sont signalés.
 */
export const VLAN_REMOVE_DETAIL = "Il sera retiré des switchs (VLAN créés et VLAN autorisés des trunks), du router-on-a-stick, "
  + "des SVI (avec les ACL qui leur étaient appliquées) et des pools DHCP. Un trunk qui n'autorisait que lui n'autorisera plus aucun VLAN. Les ports d'accès et l'administration qui l'utilisent ne changent pas : ils seront signalés en erreur.";

/**
 * Première adresse du VLAN que rien n'utilise ni ne vise dans le projet, avec son masque ; '' si aucune.
 * D'abord parmi les exclusions de ses pools DHCP : ailleurs, elle pourrait être distribuée à un poste.
 */
function firstFreeHost(project: Project, sw: SwitchDevice, vlanId: number, net: { ip: number; prefix: number }): string {
  const carriers = project.devices.flatMap((d) => (d.kind === 'router' ? d : switchL3(d)) ?? []);
  const pools = carriers.flatMap((c) => c.dhcp);
  const taken = new Set([
    ...project.vlans.map((v) => parseIp(v.gateway ?? '')),
    ...project.devices.flatMap((d) => (d.kind === 'switch'
      ? [...(d.id === sw.id ? [] : [d.mgmt?.ip ?? '']), ...(d.l3?.routedPorts ?? []).map((x) => x.ip)]
      : d.interfaces.map((x) => x.ip))).map((t) => parseCidr(t)?.ip),
    ...[
      ...pools.map((x) => x.dns),
      ...(project.hosts ?? []).map((h) => (h.dhcp ? '' : h.ip)),
      ...carriers.flatMap((c) => [c.defaultRoute, ...c.staticRoutes.map((x) => x.nextHop), ...('svis' in c ? c.svis.map((x) => x.helperAddress) : [])]),
      ...project.devices.flatMap((d) => (d.kind === 'router' ? [d.roas?.helperAddress ?? '', ...(d.nat?.statics ?? []).map((x) => x.localIp)] : [])),
    ].map(parseIp),
  ]);
  const first = networkOf(net.ip, net.prefix) + 1;
  const last = broadcastOf(first, net.prefix) - 1;
  const excluded = pools.filter((x) => x.vlanId === vlanId).flatMap(poolExclusions);
  for (const { from, to } of [...excluded, { from: first, to: last }]) {
    for (let ip = Math.max(from, first); ip <= Math.min(to, last); ip++) if (!taken.has(ip)) return `${formatIp(ip)}/${net.prefix}`;
  }
  return '';
}

type MgmtAddresses = { ip: string; defaultGateway: string };

/**
 * Adresse et passerelle d'administration pour le VLAN to : une valeur déjà dans son réseau est gardée, les autres
 * viennent du plan. VLAN sans réseau utilisable : seules les valeurs du VLAN quitté (from) sont vidées.
 */
export function mgmtAddresses(project: Project, sw: SwitchDevice, current: MgmtAddresses, to: number, from?: number): MgmtAddresses {
  const vlan = project.vlans.find((v) => v.id === to);
  const netOf = (v?: Vlan) => (v && networkInfo(v.network) ? parseCidr(v.network) : null);
  const net = netOf(vlan);
  const left = netOf(project.vlans.find((v) => v.id === from));
  const inside = (ip: number | undefined | null, n: typeof net) => ip != null && !!n && inNetwork(ip, n.ip, n.prefix);
  const keep = (ip: number | undefined | null) => (net ? inside(ip, net) : !inside(ip, left));
  // Routage actif : la passerelle par défaut serait ignorée (l3-mgmt-gateway-ignored).
  const gw = l3Active(sw) ? null : vlanGateway(vlan);
  return {
    ip: keep(parseCidr(current.ip)?.ip) ? current.ip : net ? firstFreeHost(project, sw, to, net) : '',
    defaultGateway: keep(parseIp(current.defaultGateway)) ? current.defaultGateway : gw && inside(gw.ip, net) ? formatIp(gw.ip) : '',
  };
}

/** Ajoute id au tableau (modifié sur place) s'il n'y est pas, puis trie. */
export function addSorted(arr: number[], id: number): void {
  if (arr.includes(id)) return;
  arr.push(id);
  // Un numéro illisible (NaN) va à la fin.
  arr.sort((a, b) => (Number.isNaN(a) ? 1 : Number.isNaN(b) ? -1 : a - b));
}

/** Première interface du modèle non utilisée, de préférence un port de liaison si uplinkFirst ; '' si aucune. */
export function firstFreeIface(modelKey: string, used: Iterable<string | undefined>, uplinkFirst = false): string {
  const taken = new Set(used);
  const free = (getModel(modelKey)?.interfaces ?? []).filter((n) => !taken.has(n));
  return (uplinkFirst ? free.find((n) => isUplink(modelKey, n)) : undefined) ?? free[0] ?? '';
}

/** Plusieurs identifiants pour aria-describedby (aide visible, bloc d'alertes) ; undefined s'il n'y en a aucun. */
export function joinIds(...ids: (string | undefined)[]): string | undefined {
  return ids.filter(Boolean).join(' ') || undefined;
}

/** Valeur d'aria-describedby : l'id du bloc d'alertes s'il en contient. */
export function describedBy(list: Alert[], id: string): string | undefined {
  return list.length ? id : undefined;
}

/**
 * Après ajout ou retrait d'une ligne (enfant « .entry » ou « [data-row] » du conteneur) : focus sur
 * le premier champ de la ligne index, ou sur fallback s'il n'y en a pas.
 */
export async function focusRow(container: HTMLElement | undefined, index: number, fallback?: HTMLElement | (() => HTMLElement | undefined),
  selector = 'input, select, button:not(.help-btn)'): Promise<void> {
  await tick();
  const rows = container ? container.querySelectorAll<HTMLElement>(':scope > .entry, :scope > [data-row]') : [];
  const row = rows[index];
  // Repli lu après la mise à jour : un bouton d'ajout peut n'apparaître qu'une fois la ligne retirée.
  const target = row?.querySelector<HTMLElement>(selector) ?? (typeof fallback === 'function' ? fallback() : fallback);
  target?.focus();
}

export { aclShortRef } from '../../generators/cisco-ios/acl';

/** Numérotée hors de la plage de son type : premier numéro libre parmi les autres ACL de l'équipement et les numéros réservés. */
function renumberIfOutOfRange(acl: Acl, siblings: Acl[], reserved: number[]): void {
  if (acl.naming === 'numbered' && !inRange(acl, acl.number)) {
    acl.number = firstFreeAclNumber(acl.type || 'standard', siblings.filter((a) => a.id !== acl.id), reserved);
  }
}

/** Change le type d'une ACL, en la renumérotant si son numéro sort de la nouvelle plage. */
export function changeAclType(acl: Acl, type: Acl['type'], siblings: Acl[], reserved: number[] = []): void {
  acl.type = type;
  renumberIfOutOfRange(acl, siblings, reserved);
}

/** Change l'identification d'une ACL ; passée en numérotée avec un numéro hors plage : renumérotée. */
export function changeAclNaming(acl: Acl, naming: Acl['naming'], siblings: Acl[], reserved: number[] = []): void {
  acl.naming = naming;
  renumberIfOutOfRange(acl, siblings, reserved);
}

/** Encore une ligne de ports possible ? Au-delà, Koala refuserait de rouvrir le fichier. Le dit. */
export function roomFor(rows: unknown[]): boolean {
  if (rows.length < MAX_PORT_ROWS) return true;
  toast(`${MAX_PORT_ROWS} lignes au plus : regroupe des ports sur une même ligne (Fa0/1-10).`);
  return false;
}
