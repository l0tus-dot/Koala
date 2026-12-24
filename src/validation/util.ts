import { broadcastOf, classfulNetwork, isPrivateIp, networkOf, overlaps, parseCidr, parseIp } from '../addressing/ip';
import { l3Subnets, l3WrittenSubnets, routingSviVlans, switchL3, writtenRoute } from '../generators/cisco-ios/l3';
import { ofPlan, ofProject } from '../model/memo';
import type { Device, Host, Project, SwitchDevice } from '../model/types';
import type { Alert, AlertCode, Fix } from './types';

/**
 * Un contrôle : une fonction pure qui renvoie ses alertes. each : il regarde chaque équipement à part, avec le plan d'adressage
 * seulement (jamais un autre équipement, une machine ou le nom du projet) : ses alertes sont gardées tant que cet équipement ne change pas.
 */
export type Rule = { name: string; run: (p: Project) => Alert[]; each?: true };

function make(level: Alert['level'], code: AlertCode, message: string, deviceId?: string, field?: string, fix?: Fix): Alert {
  const a: Alert = { level, code, message };
  if (deviceId !== undefined) a.deviceId = deviceId;
  if (field !== undefined) a.field = field;
  if (fix) a.fix = fix;
  return a;
}

export const error = (code: AlertCode, message: string, deviceId?: string, field?: string, fix?: Fix): Alert =>
  make('error', code, message, deviceId, field, fix);
export const warning = (code: AlertCode, message: string, deviceId?: string, field?: string, fix?: Fix): Alert =>
  make('warning', code, message, deviceId, field, fix);

/** Nom lisible d'un équipement pour les messages. */
export const label = (d: Device): string => d.hostname.trim() || '(équipement sans nom)';
export const hostLabel = (h: Host): string => h.name.trim() || '(machine sans nom)';

/** Numéro de VLAN dans un message : illisible dans le fichier (NaN), il s'affiche « sans numéro ». */
export const vlanNo = (id: number): string => (Number.isNaN(id) ? 'sans numéro' : String(id));

/** Identifiants de VLAN du plan. */
export const planIds = ofPlan((vlans): Set<number> => new Set(vlans.map((v) => v.id)));

/** Équipements qui portent chaque adresse écrite, dans l'ordre du projet. */
export const addressOwners = ofProject((p: Project) => {
  const out = new Map<number, Device[]>();
  for (const d of p.devices) for (const { ip } of l3WrittenSubnets(p, d)) {
    const list = out.get(ip);
    if (!list) out.set(ip, [d]);
    else if (!list.includes(d)) list.push(d);
  }
  return out;
});

/** Rang de chaque équipement dans le projet. */
export const ranks = ofProject((p: Project) => new Map(p.devices.map((d, i) => [d, i])));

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
  // Un réseau s'écrit avec son adresse de réseau, une interface avec une adresse d'hôte.
  const example = field.endsWith('.network') ? '192.168.10.0/24' : '192.168.10.2/24';
  const hint = kind === 'cidr' ? ` (attendu : ${example})` : '';
  out.push(error('ip-invalid', `${subject} : ${what} « ${value} » est illisible${hint}.`, deviceId, field));
}

/**
 * Réseaux connus du projet : plan, adresses des équipements et routes statiques (route par défaut exclue).
 * null si l'un d'eux est illisible (ip-invalid) : on ne peut rien en conclure.
 */
const knownNets = ofProject((p: Project): { network: number; prefix: number }[] | null => {
  const texts = [...p.vlans.map((v) => v.network), ...p.devices.flatMap((d) => (d.kind === 'switch'
    ? [d.mgmt?.ip ?? '', ...(switchL3(d)?.routedPorts ?? []).map((x) => x.ip)]
    : d.interfaces.map((x) => x.ip)))].filter((t) => t.trim());
  const entered = texts.map(parseCidr);
  if (entered.includes(null)) return null;
  const routes = p.devices.flatMap((d) => (d.kind === 'switch' ? switchL3(d) : d)?.staticRoutes ?? []).flatMap((r) => writtenRoute(r) ?? []);
  return [...entered.flatMap((c) => c ?? []), ...p.devices.flatMap((d) => l3Subnets(p, d)), ...routes.filter((r) => r.prefix > 0)]
    .map((c) => ({ network: networkOf(c.ip, c.prefix), prefix: c.prefix }));
});

/** Les adresses du réseau sont toutes privées. */
export const isPrivateNet = (ip: number, prefix: number): boolean =>
  isPrivateIp(networkOf(ip, prefix)) && isPrivateIp(broadcastOf(networkOf(ip, prefix), prefix));

/** Test « réseau privé qui ne touche aucun réseau connu du projet » ; toujours faux si les réseaux du projet sont illisibles ou absents. */
export function unknownPrivateNet(p: Project): (ip: number, prefix: number) => boolean {
  const known = knownNets(p) ?? [];
  return (ip, prefix) => known.length > 0 && isPrivateNet(ip, prefix) && !known.some((k) => overlaps(k, { network: ip, prefix }));
}

/** « A », « A et B », « A, B et C ». */
export const enumerate = (names: string[]): string =>
  (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`);
