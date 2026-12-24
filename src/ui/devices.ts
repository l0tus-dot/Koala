import { getModel, isLayer3 } from '../catalog/models';
import { newSwitchL3 } from '../model/factories';
import type { Device, Host, Project, RouterDevice } from '../model/types';
import type { Alert } from '../validation/types';

/**
 * Types d'équipement que l'on peut ajouter : le menu de gauche, le schéma et ses filtres lisent tous cette liste. Un type
 * ajouté au modèle sans ligne ici ne compile pas.
 */
const KINDS: Record<Device['kind'], { label: string; plural: string; one: string }> = {
  switch: { label: 'Switch', plural: 'Switchs', one: 'un switch' },
  router: { label: 'Routeur', plural: 'Routeurs', one: 'un routeur' },
};
export const DEVICE_KINDS = (Object.keys(KINDS) as Device['kind'][]).map((kind) => ({ kind, ...KINDS[kind] }));
/** Postes et serveurs, ajoutés depuis le schéma seulement. */
const HOSTS: Record<Host['kind'], { label: string; plural: string; one: string }> = {
  pc: { label: 'Poste', plural: 'Postes', one: 'un poste' },
  server: { label: 'Serveur', plural: 'Serveurs', one: 'un serveur' },
};
export const HOST_KINDS = (Object.keys(HOSTS) as Host['kind'][]).map((kind) => ({ kind, ...HOSTS[kind] }));
export const kindOf = (d: Device | Host): string => ({ ...KINDS, ...HOSTS })[d.kind].label;

export const plural = (n: number, word: string): string => `${n} ${word}${n > 1 ? 's' : ''}`;
/** « 3 équipements », « 3 machines », ou « 3 éléments » s'ils sont mêlés. */
export const countThings = (n: number, machines: number): string => plural(n, !machines ? 'équipement' : machines === n ? 'machine' : 'élément');

/** Nom affiché d'un équipement (cartes, en-tête, listes). */
export const deviceName = (d: Pick<Device, 'hostname'>): string => d.hostname || '(sans nom)';

/** Nom affiché d'un équipement ou d'une machine. */
export const thingName = (x: Device | Host): string => ('hostname' in x ? deviceName(x) : hostName(x));
export const hostName = (h: Pick<Host, 'name'>): string => h.name || '(sans nom)';

/** « Switch 2960-24TT » : tous les modèles sont des Cisco. */
export const modelName = (key: string): string => getModel(key)?.label.replace(' Cisco', '') ?? key;

/** Nombre d'erreurs et d'avertissements d'une liste d'alertes. */
export function countLevels(list: Alert[]): { errors: number; warnings: number } {
  const errors = list.filter((a) => a.level === 'error').length;
  return { errors, warnings: list.length - errors };
}

export type DeviceStatus = { level: 'ok' | 'warning' | 'error'; text: string; errors: number; warnings: number };

const byDevice = new WeakMap<Alert[], Map<string | undefined, Alert[]>>();
/** Alertes d'un équipement ou d'une machine, dans l'ordre. La liste est rangée une fois : chaque carte y cherche les siennes. */
export function alertsOf(list: Alert[], id: string): Alert[] {
  let map = byDevice.get(list);
  if (!map) {
    map = new Map();
    for (const a of list) {
      const group = map.get(a.deviceId);
      if (group) group.push(a);
      else map.set(a.deviceId, [a]);
    }
    byDevice.set(list, map);
  }
  return map.get(id) ?? [];
}

/** État d'un équipement d'après les alertes du projet : « Prêt », « N avertissement(s) » ou « N erreur(s) ». */
export function deviceStatus(list: Alert[], deviceId: string): DeviceStatus {
  const { errors, warnings } = countLevels(alertsOf(list, deviceId));
  if (errors) return { level: 'error', text: plural(errors, 'erreur'), errors, warnings };
  if (warnings) return { level: 'warning', text: plural(warnings, 'avertissement'), errors, warnings };
  return { level: 'ok', text: 'Prêt', errors, warnings };
}

export type SectionKey =
  | 'general' | 'passwords' | 'ssh' | 'vlans' | 'access' | 'trunks' | 'mgmt' | 'park'
  | 'interfaces' | 'roas' | 'routing' | 'routes' | 'rip' | 'dhcp' | 'acl' | 'nat';

/** Nom de chaque catégorie, dans la navigation et en tête de son panneau. */
export const SECTION_TITLES: Record<SectionKey, string> = {
  general: 'Général', passwords: 'Mots de passe', ssh: 'SSH', vlans: 'VLANs', access: "Ports d'accès", trunks: 'Trunks',
  mgmt: 'Administration', park: 'Ports inutilisés', interfaces: 'Interfaces', roas: 'Router-on-a-stick', routing: 'Routage IP',
  routes: 'Routage statique', rip: 'RIPv2', dhcp: 'Pools DHCP', acl: 'ACL', nat: 'NAT / PAT',
};

/** Contexte fourni par DeviceForm aux sections : seule la catégorie ouverte est rendue (null : réglages d'un port). */
export type SectionContext = { tab: () => SectionKey | null };

/** Ordre d'affichage des sections du formulaire, par type d'équipement (switch : routing, routes, rip et dhcp sur un 3560 seulement). */
export const SECTION_ORDER: Record<Device['kind'], SectionKey[]> = {
  switch: ['general', 'passwords', 'ssh', 'vlans', 'access', 'trunks', 'mgmt', 'park', 'routing', 'routes', 'rip', 'dhcp', 'acl'],
  router: ['general', 'passwords', 'ssh', 'interfaces', 'roas', 'vlans', 'routes', 'rip', 'dhcp', 'acl', 'nat'],
};

const PREFIXES: [string, SectionKey][] = [
  ['model', 'general'], ['hostname', 'general'], ['motd', 'general'],
  ['security.ssh', 'ssh'], ['security', 'passwords'],
  ['vlanIds', 'vlans'], ['access', 'access'], ['trunks', 'trunks'], ['mgmt', 'mgmt'], ['parkUnused', 'park'],
  ['interfaces', 'interfaces'], ['roas', 'roas'], ['staticRoutes', 'routes'], ['defaultRoute', 'routes'], ['rip', 'rip'], ['dhcp', 'dhcp'],
  ['nat', 'nat'], ['acls', 'acl'], ['aclBindings', 'acl'], ['vtyAcl', 'acl'],
  // Champs du 3560 : les préfixes précis avant « l3 ».
  ['l3.svis', 'routing'], ['l3.routedPorts', 'routing'], ['l3.ipRouting', 'routing'],
  ['l3.staticRoutes', 'routes'], ['l3.defaultRoute', 'routes'], ['l3.rip', 'rip'], ['l3.dhcp', 'dhcp'], ['l3', 'routing'],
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

/** Switch : routing sur un 3560 ; routes, rip et dhcp sur un 3560 qui a sa partie L3. */
function switchHides(d: Device, k: SectionKey): boolean {
  if (k === 'routing') return !isLayer3(d.model);
  if (k === 'routes' || k === 'rip' || k === 'dhcp') return !(d.kind === 'switch' && isLayer3(d.model) && d.l3);
  return false;
}

/** Sections réellement affichées par le formulaire de cet équipement, dans l'ordre. */
export function renderedSections(device: Device, project: Project): SectionKey[] {
  const order = SECTION_ORDER[device.kind];
  if (device.kind === 'switch') return order.filter((k) => !switchHides(device, k));
  return showsPlanVlans(device, project) ? order : order.filter((k) => k !== 'vlans');
}

/**
 * Changement de modèle. Switch passé en 3560 : sa partie L3 est créée si elle manque ;
 * repassé en 2960, elle est gardée (ignorée, avec un avertissement).
 */
export function changeModel(d: Device, key: string): void {
  d.model = key;
  if (d.kind === 'switch' && isLayer3(key) && !d.l3) d.l3 = newSwitchL3();
}

/** Retire la partie L3 d'un switch et ses applications d'ACL sur interface. */
export function removeL3(d: Device): void {
  if (d.kind !== 'switch') return;
  delete d.l3;
  delete d.aclBindings;
}

/**
 * Section qui affiche une alerte. Sans champ, avec un champ inconnu ou dans une section absente du formulaire,
 * l'alerte est comptée dans « Général » : toute alerte comptée sur la carte apparaît dans une section.
 */
export function sectionFor(a: Alert, shown: readonly SectionKey[]): SectionKey {
  const key = sectionOf(a.field);
  return key && shown.includes(key) ? key : 'general';
}

/**
 * Alertes d'un équipement rangées par section, en un seul passage (au lieu d'un filtre par section).
 */
export function alertsBySection(list: Alert[], device: Device, project: Project): Map<SectionKey, Alert[]> {
  const shown = renderedSections(device, project);
  const map = new Map<SectionKey, Alert[]>();
  for (const a of alertsOf(list, device.id)) {
    const key = sectionFor(a, shown);
    const group = map.get(key);
    if (group) group.push(a);
    else map.set(key, [a]);
  }
  return map;
}

/** Alertes des champs des lignes du plan (« vlans[2].network »), rangées par index de ligne, en un seul passage. */
export function alertsByVlanRow(list: Alert[]): Map<number, Alert[]> {
  const map = new Map<number, Alert[]>();
  for (const a of list) {
    const m = /^vlans\[(\d+)\]\./.exec(a.field ?? '');
    if (!m) continue;
    const i = Number(m[1]);
    const group = map.get(i);
    if (group) group.push(a);
    else map.set(i, [a]);
  }
  return map;
}

/** Catégorie ouverte à l'arrivée sur un équipement : la première contenant une erreur, sinon Général. */
export function defaultSection(list: Alert[], device: Device, project: Project): SectionKey {
  const groups = alertsBySection(list, device, project);
  return renderedSections(device, project).find((k) => groups.get(k)?.some((a) => a.level === 'error')) ?? 'general';
}

/** La catégorie contient-elle quelque chose ? (pastille « configuré » ou « vide » de la navigation) */
export function sectionFilled(d: Device, project: Project, key: SectionKey): boolean {
  const s = d.security;
  const l3 = d.kind === 'switch' ? d.l3 : d;
  switch (key) {
    case 'general': return d.hostname !== '';
    case 'passwords': return s.passwordsEnabled && !!(s.enableSecret || s.consolePassword || s.vtyPassword);
    case 'ssh': return s.ssh.enabled;
    case 'vlans': return d.kind === 'switch' ? d.vlanIds.length > 0 : project.vlans.length > 0;
    case 'routes': return !!l3 && (l3.staticRoutes.length > 0 || l3.defaultRoute !== '');
    case 'rip': return !!l3?.rip;
    case 'dhcp': return !!l3?.dhcp.length;
    case 'acl': return !!d.acls?.length;
  }
  if (d.kind === 'router') return key === 'interfaces' ? d.interfaces.length > 0 : key === 'roas' ? !!d.roas : !!d.nat;
  switch (key) {
    case 'access': return d.access.length > 0;
    case 'trunks': return d.trunks.length > 0;
    case 'mgmt': return !!d.mgmt;
    case 'park': return !!d.parkUnused;
    default: return !!d.l3 && (d.l3.ipRouting || d.l3.svis.length > 0 || d.l3.routedPorts.length > 0);
  }
}
