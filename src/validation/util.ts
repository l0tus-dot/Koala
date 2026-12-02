import { classfulNetwork, parseCidr, parseIp } from '../addressing/ip';
import { routingSviVlans } from '../generators/cisco-ios/l3';
import type { Device, Project, SwitchDevice } from '../model/types';
import type { Alert, AlertCode } from './types';

/** Un contrôle : une fonction pure qui renvoie ses alertes. */
export type Rule = { name: string; run: (p: Project) => Alert[] };

function make(level: Alert['level'], code: AlertCode, message: string, deviceId?: string, field?: string): Alert {
  const a: Alert = { level, code, message };
  if (deviceId !== undefined) a.deviceId = deviceId;
  if (field !== undefined) a.field = field;
  return a;
}

export const error = (code: AlertCode, message: string, deviceId?: string, field?: string): Alert =>
  make('error', code, message, deviceId, field);
export const warning = (code: AlertCode, message: string, deviceId?: string, field?: string): Alert =>
  make('warning', code, message, deviceId, field);

/** Nom lisible d'un équipement pour les messages. */
export const label = (d: Device): string => d.hostname.trim() || '(équipement sans nom)';

/** Numéro de VLAN dans un message : illisible dans le fichier (NaN), il s'affiche « sans numéro ». */
export const vlanNo = (id: number): string => (Number.isNaN(id) ? 'sans numéro' : String(id));

/** Identifiants de VLAN du plan. */
export const planIds = (p: Project): Set<number> => new Set(p.vlans.map((v) => v.id));

/** Adresse de gestion d'un switch lue en CIDR ; null si absente ou illisible. */
export const mgmtCidr = (sw: SwitchDevice): { ip: number; prefix: number } | null =>
  sw.mgmt?.ip.trim() ? parseCidr(sw.mgmt.ip) : null;

/** Adresse de gestion réellement écrite : null aussi si son VLAN porte une SVI de routage qui la remplace (l3-svi-mgmt). */
export const writtenMgmtCidr = (p: Project, sw: SwitchDevice): { ip: number; prefix: number } | null =>
  sw.mgmt && routingSviVlans(p, sw).includes(sw.mgmt.vlanId) ? null : mgmtCidr(sw);

/** Pourquoi une adresse ne peut être celle d'aucun équipement (premier octet) ; null si elle est utilisable. */
export function whyNotUnicast(ip: number): string | null {
  if (classfulNetwork(ip) !== null) return null;
  const first = ip >>> 24;
  if (first === 0) return 'une adresse qui commence par 0 ne désigne aucun équipement';
  if (first === 127) return "127.x.x.x est la boucle locale de l'équipement";
  return first < 240 ? "c'est une adresse multicast (224 à 239)" : "c'est une adresse réservée (240 à 255)";
}

/** Ajoute une alerte ip-invalid si la valeur est non vide mais illisible. */
export function checkIp(
  out: Alert[], subject: string, deviceId: string | undefined,
  value: string | undefined, kind: 'ip' | 'cidr', field: string, what: string,
): void {
  const text = value?.trim() ?? '';
  if (!text) return;
  const ok = kind === 'ip' ? parseIp(text) !== null : parseCidr(text) !== null;
  if (ok) return;
  const hint = kind === 'cidr' ? ' (attendu : 192.168.10.2/24)' : '';
  out.push(error('ip-invalid', `${subject} : ${what} « ${value} » est illisible${hint}.`, deviceId, field));
}
