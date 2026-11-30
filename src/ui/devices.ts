import type { Device } from '../model/types';
import type { Alert } from '../validation/types';

export const plural = (n: number, word: string): string => `${n} ${word}${n > 1 ? 's' : ''}`;

export type DeviceStatus = { level: 'ok' | 'warning' | 'error'; text: string; errors: number; warnings: number };

/** État d'un équipement d'après les alertes du projet : « Prêt », « N avertissement(s) » ou « N erreur(s) ». */
export function deviceStatus(list: Alert[], deviceId: string): DeviceStatus {
  const mine = list.filter((a) => a.deviceId === deviceId);
  const errors = mine.filter((a) => a.level === 'error').length;
  const warnings = mine.length - errors;
  if (errors) return { level: 'error', text: plural(errors, 'erreur'), errors, warnings };
  if (warnings) return { level: 'warning', text: plural(warnings, 'avertissement'), errors, warnings };
  return { level: 'ok', text: 'Prêt', errors, warnings };
}

export type SectionKey =
  | 'general' | 'passwords' | 'ssh' | 'vlans' | 'access' | 'trunks' | 'mgmt' | 'park'
  | 'interfaces' | 'roas' | 'routes' | 'dhcp';

/** Contexte fourni par DeviceForm aux sections : équipement affiché et sections ouvertes par défaut. */
export type SectionContext = { deviceId: string; defaults: Set<SectionKey> };

/** Ordre d'affichage des sections du formulaire, par type d'équipement. */
export const SECTION_ORDER: Record<Device['kind'], SectionKey[]> = {
  switch: ['general', 'passwords', 'ssh', 'vlans', 'access', 'trunks', 'mgmt', 'park'],
  router: ['general', 'passwords', 'ssh', 'interfaces', 'roas', 'vlans', 'routes', 'dhcp'],
};

const PREFIXES: [string, SectionKey][] = [
  ['hostname', 'general'], ['motd', 'general'],
  ['security.ssh', 'ssh'], ['security', 'passwords'],
  ['vlanIds', 'vlans'], ['access', 'access'], ['trunks', 'trunks'], ['mgmt', 'mgmt'], ['parkUnused', 'park'],
  ['interfaces', 'interfaces'], ['roas', 'roas'], ['staticRoutes', 'routes'], ['defaultRoute', 'routes'], ['dhcp', 'dhcp'],
];

/** Section du formulaire qui affiche le champ d'une alerte (« trunks[0].iface » → trunks). */
export function sectionOf(field: string | undefined): SectionKey | undefined {
  if (!field) return undefined;
  return PREFIXES.find(([p]) => field === p || field.startsWith(`${p}.`) || field.startsWith(`${p}[`))?.[1];
}

/** Alertes d'un équipement rangées dans une section. */
export function sectionAlerts(list: Alert[], deviceId: string, key: SectionKey): Alert[] {
  return list.filter((a) => a.deviceId === deviceId && sectionOf(a.field) === key);
}

/** Sections ouvertes par défaut : Général et la première section (dans l'ordre du formulaire) contenant une erreur. */
export function defaultOpenSections(list: Alert[], device: Device): Set<SectionKey> {
  const open = new Set<SectionKey>(['general']);
  const first = SECTION_ORDER[device.kind].find((k) =>
    sectionAlerts(list, device.id, k).some((a) => a.level === 'error'));
  if (first) open.add(first);
  return open;
}
