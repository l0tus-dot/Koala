import { tick } from 'svelte';
import { getModel } from '../../catalog/models';
import { inRange } from '../../generators/cisco-ios/acl';
import { firstFreeAclNumber } from '../../model/factories';
import type { Acl, Vlan } from '../../model/types';
import type { Alert } from '../../validation/types';

/** « 10 – Admin », ou « 10 » sans nom ; numéro illisible dans le fichier : « sans numéro ». */
export function vlanLabel(v: Vlan): string {
  const id = Number.isNaN(v.id) ? 'sans numéro' : `${v.id}`;
  return v.name ? `${id} – ${v.name}` : id;
}

/** Numéro du VLAN d'une interface (« Vlan10 », « Gi0/0.10 »), pour data-vlan ; undefined sinon ou s'il y en a plusieurs. */
export const ifaceVlan = (iface: string): string | undefined => /^(?:Vlan|[^, ]+\.)(\d+)$/.exec(iface)?.[1];

/** Pourquoi un VLAN n'a pas de détails (networkInfo nul). */
export const networkHint = (v: Vlan): string =>
  v.network.trim() ? 'Réseau illisible ou inutilisable pour un VLAN : à corriger.' : 'Réseau à compléter.';

/**
 * Texte de la confirmation de suppression d'un VLAN (plan du projet et mode équipement seul), fidèle à
 * removeVlanUsages : ports d'accès et administration n'ont pas de VLAN de remplacement sûr, ils restent et sont signalés.
 */
export const VLAN_REMOVE_DETAIL = "Il sera retiré des switchs (VLAN créés et VLAN autorisés des trunks), du router-on-a-stick, "
  + "des SVI (avec les ACL qui leur étaient appliquées) et des pools DHCP. Un trunk qui n'autorisait que lui n'autorisera plus aucun VLAN. Les ports d'accès et l'administration qui l'utilisent ne changent pas : ils seront signalés en erreur.";

/** Ajoute id au tableau (modifié sur place) s'il n'y est pas, puis trie. */
export function addSorted(arr: number[], id: number): void {
  if (arr.includes(id)) return;
  arr.push(id);
  // Un numéro illisible (NaN) va à la fin.
  arr.sort((a, b) => (Number.isNaN(a) ? 1 : Number.isNaN(b) ? -1 : a - b));
}

/** Première interface du modèle non utilisée, de préférence commençant par prefer ; '' si aucune. */
export function firstFreeIface(modelKey: string, used: Iterable<string | undefined>, prefer?: string): string {
  const taken = new Set(used);
  const free = (getModel(modelKey)?.interfaces ?? []).filter((n) => !taken.has(n));
  return (prefer ? free.find((n) => n.startsWith(prefer)) : undefined) ?? free[0] ?? '';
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
export async function focusRow(container: HTMLElement | undefined, index: number, fallback?: HTMLElement,
  selector = 'input, select, button:not(.help-btn)'): Promise<void> {
  await tick();
  const rows = container ? container.querySelectorAll<HTMLElement>(':scope > .entry, :scope > [data-row]') : [];
  const row = rows[index];
  const target = row?.querySelector<HTMLElement>(selector) ?? fallback;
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
