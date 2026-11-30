import type { Device, Project, RouterDevice } from '../model/types';
import type { Alert } from '../validation/types';

export const plural = (n: number, word: string): string => `${n} ${word}${n > 1 ? 's' : ''}`;

/** Nom affiché d'un équipement (cartes, en-tête, listes). */
export const deviceName = (d: Pick<Device, 'hostname'>): string => d.hostname || '(sans nom)';

/** Nombre d'erreurs et d'avertissements d'une liste d'alertes. */
export function countLevels(list: Alert[]): { errors: number; warnings: number } {
  const errors = list.filter((a) => a.level === 'error').length;
  return { errors, warnings: list.length - errors };
}

export type DeviceStatus = { level: 'ok' | 'warning' | 'error'; text: string; errors: number; warnings: number };

/** État d'un équipement d'après les alertes du projet : « Prêt », « N avertissement(s) » ou « N erreur(s) ». */
export function deviceStatus(list: Alert[], deviceId: string): DeviceStatus {
  const { errors, warnings } = countLevels(list.filter((a) => a.deviceId === deviceId));
  if (errors) return { level: 'error', text: plural(errors, 'erreur'), errors, warnings };
  if (warnings) return { level: 'warning', text: plural(warnings, 'avertissement'), errors, warnings };
  return { level: 'ok', text: 'Prêt', errors, warnings };
}

export type SectionKey =
  | 'general' | 'passwords' | 'ssh' | 'vlans' | 'access' | 'trunks' | 'mgmt' | 'park'
  | 'interfaces' | 'roas' | 'routes' | 'dhcp' | 'acl' | 'nat';

/** Contexte fourni par DeviceForm aux sections : équipement et projet affichés, sections ouvertes par défaut. */
export type SectionContext = { device: () => Device; project: () => Project; defaults: Set<SectionKey> };

/** Ordre d'affichage des sections du formulaire, par type d'équipement. */
export const SECTION_ORDER: Record<Device['kind'], SectionKey[]> = {
  switch: ['general', 'passwords', 'ssh', 'vlans', 'access', 'trunks', 'mgmt', 'park', 'acl'],
  router: ['general', 'passwords', 'ssh', 'interfaces', 'roas', 'vlans', 'routes', 'dhcp', 'acl', 'nat'],
};

const PREFIXES: [string, SectionKey][] = [
  ['hostname', 'general'], ['motd', 'general'],
  ['security.ssh', 'ssh'], ['security', 'passwords'],
  ['vlanIds', 'vlans'], ['access', 'access'], ['trunks', 'trunks'], ['mgmt', 'mgmt'], ['parkUnused', 'park'],
  ['interfaces', 'interfaces'], ['roas', 'roas'], ['staticRoutes', 'routes'], ['defaultRoute', 'routes'], ['dhcp', 'dhcp'],
  ['nat', 'nat'], ['acls', 'acl'], ['aclBindings', 'acl'], ['vtyAcl', 'acl'],
];

/** Section du formulaire qui affiche le champ d'une alerte (« trunks[0].iface » → trunks). */
export function sectionOf(field: string | undefined): SectionKey | undefined {
  if (!field) return undefined;
  return PREFIXES.find(([p]) => field === p || field.startsWith(`${p}.`) || field.startsWith(`${p}[`))?.[1];
}

/** Routeur : la section « VLANs du plan » n'existe qu'en mode équipement seul, sans ROAS, avec des VLAN au plan. */
export function showsPlanVlans(r: RouterDevice, project: Project): boolean {
  return project.mode === 'single' && !r.roas && project.vlans.length > 0;
}

/** Sections réellement affichées par le formulaire de cet équipement, dans l'ordre. */
export function renderedSections(device: Device, project: Project): SectionKey[] {
  const order = SECTION_ORDER[device.kind];
  return device.kind === 'router' && !showsPlanVlans(device, project) ? order.filter((k) => k !== 'vlans') : order;
}

/**
 * Section qui affiche une alerte. Sans champ, avec un champ inconnu ou dans une section absente du formulaire,
 * l'alerte est comptée dans « Général » : toute alerte comptée sur la carte apparaît dans une section.
 */
export function sectionFor(a: Alert, shown: readonly SectionKey[]): SectionKey {
  const key = sectionOf(a.field);
  return key && shown.includes(key) ? key : 'general';
}

/** Alertes d'un équipement rangées dans une section. */
export function sectionAlerts(list: Alert[], device: Device, project: Project, key: SectionKey): Alert[] {
  const shown = renderedSections(device, project);
  return list.filter((a) => a.deviceId === device.id && sectionFor(a, shown) === key);
}

/** Sections ouvertes par défaut : Général et la première section (dans l'ordre du formulaire) contenant une erreur. */
export function defaultOpenSections(list: Alert[], device: Device, project: Project): Set<SectionKey> {
  const open = new Set<SectionKey>(['general']);
  const first = renderedSections(device, project).find((k) =>
    sectionAlerts(list, device, project, k).some((a) => a.level === 'error'));
  if (first) open.add(first);
  return open;
}
