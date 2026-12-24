import { getModel, isLayer3, isUplink, type DeviceModel } from '../catalog/models';
import { expandPortSpec, groupContiguous, modelPorts, normalizePortSpec } from '../catalog/ports';
import { newSwitchL3 } from '../model/factories';
import { ofDevice, ofDeviceAndPlan } from '../model/memo';
import type { AclBinding, Device, LinkRef, Project, RouterDevice, RouterIface, RoutedPort, SwitchDevice, TrunkPort } from '../model/types';
import { isVlanId } from '../model/vlan';
import { cabledElsewhere, linksOf } from '../validation/rules/links';
import type { Alert } from '../validation/types';
import { changeModel, plural } from './devices';
import { portVlans } from './fibres';
import { roomFor } from './forms/helpers';

/**
 * Ports d'un équipement vus depuis sa façade. Rien n'est enregistré par port : lire et modifier un port, c'est lire
 * et modifier les lignes du projet (access, trunks, routedPorts, interfaces, roas), au format des fichiers existants.
 */

/** Usage d'un port. Routeur : routed = adresse IP, trunk = router-on-a-stick, pas d'accès. */
export type PortMode = 'free' | 'access' | 'trunk' | 'routed';

export type FacePort = { name: string; kind: PortMode | 'park'; mark: string; said: string; vlan?: number };

const ifaceList = (d: Device): string[] => getModel(d.model)?.interfaces ?? [];
const isPort = (iface: string, port: string): boolean => normalizePortSpec(iface) === port;
/** Lignes à adresse IP : interfaces d'un routeur, ports routés d'un 3560 (ignorés sur un 2960). */
const routedRows = (d: Device): (RoutedPort | RouterIface)[] =>
  d.kind === 'router' ? d.interfaces : isLayer3(d.model) ? (d.l3?.routedPorts ?? []) : [];

/** Ligne qui porte l'adresse d'un port, et son rang (les alertes le citent). */
export const routedRow = (d: Device, port: string): number => routedRows(d).findIndex((x) => isPort(x.iface, port));
export const trunkRow = (sw: SwitchDevice, port: string): number => sw.trunks.findIndex((t) => isPort(t.iface, port));
/** Port en double : la dernière ligne compte, comme dans la configuration générée. */
export const accessRow = (sw: SwitchDevice, port: string): number => sw.access.findLastIndex((a) => expandPortSpec(a.ports)?.includes(port));

/** Champs du projet qui citent ce port, tels que les alertes les nomment : plusieurs si le port est en double. */
export function portFields(d: Device, port: string): string[] {
  const at = (key: string, rows: string[]) => rows.flatMap((spec, i) => (expandPortSpec(spec)?.includes(port) ? [`${key}[${i}]`] : []));
  const ifaces = routedRows(d).map((x) => x.iface);
  if (d.kind === 'router') return [...(d.roas && isPort(d.roas.iface, port) ? ['roas'] : []), ...at('interfaces', ifaces)];
  return [...at('l3.routedPorts', ifaces), ...at('trunks', d.trunks.map((t) => t.iface)), ...at('access', d.access.map((a) => a.ports))];
}

/** Usage du port, avec les mêmes priorités que le générateur : port routé, trunk, puis accès. */
export function portMode(d: Device, port: string): PortMode {
  const known = modes(d);
  let mode = known.get(port);
  if (!mode) known.set(port, mode = readMode(d, port));
  return mode;
}
/** Usages déjà lus d'un équipement qui ne change plus ; une liste neuve pour un équipement en cours de saisie. */
const modes = ofDevice((_: Device) => new Map<string, PortMode>());

function readMode(d: Device, port: string): PortMode {
  if (d.kind === 'router' && d.roas && isPort(d.roas.iface, port)) return 'trunk';
  if (routedRow(d, port) >= 0) return 'routed';
  if (d.kind === 'router') return 'free';
  return trunkRow(d, port) >= 0 ? 'trunk' : accessRow(d, port) >= 0 ? 'access' : 'free';
}

/** VLAN proposé à un nouveau port d'accès. */
export const defaultAccessVlan = (project: Project, sw: SwitchDevice): number => sw.vlanIds.find(isVlanId) ?? project.vlans[0]?.id ?? 1;
/** Nouveau trunk : tous les VLAN du switch autorisés. */
export const newTrunk = (sw: SwitchDevice, iface: string): TrunkPort => ({ iface, allowedVlans: sw.vlanIds.filter(isVlanId), nativeVlan: 1 });

/** Retire sur place les lignes qui désignent un de ces ports. */
function dropRows(rows: { iface: string }[], gone: Set<string>): void {
  for (let i = rows.length - 1; i >= 0; i--) if (gone.has(normalizePortSpec(rows[i].iface))) rows.splice(i, 1);
}

/** Retire ces ports des ports d'accès : une plage est découpée autour d'eux. */
function dropAccess(sw: SwitchDevice, gone: Set<string>): void {
  for (let i = sw.access.length - 1; i >= 0; i--) {
    const row = sw.access[i];
    const all = expandPortSpec(row.ports);
    if (!all?.some((p) => gone.has(p))) continue;
    const [first, ...rest] = groupContiguous(all.filter((p) => !gone.has(p)));
    if (first === undefined) sw.access.splice(i, 1);
    else {
      row.ports = first;
      sw.access.splice(i + 1, 0, ...rest.map((ports) => ({ ports, vlanId: row.vlanId })));
    }
  }
}

/** Met ces ports dans un VLAN d'accès, regroupés avec leurs voisins du même VLAN. Les lignes illisibles ne bougent pas. */
export function setPortVlan(sw: SwitchDevice, ports: string[], vlanId: number): void {
  const moved = ports.filter((p) => sw.access.filter((a) => expandPortSpec(a.ports)?.includes(p)).some((a, i) => i > 0 || a.vlanId !== vlanId)
    || accessRow(sw, p) < 0);
  if (!moved.length) return;
  dropAccess(sw, new Set(moved));
  const rows = sw.access.filter((a) => a.vlanId === vlanId && modelPorts(sw.model, a.ports));
  const pool = new Set([...moved, ...rows.flatMap((a) => expandPortSpec(a.ports) ?? [])]);
  const specs = groupContiguous(ifaceList(sw).filter((p) => pool.has(p)));
  specs.forEach((spec, i) => {
    if (!rows[i]) sw.access.push({ ports: spec, vlanId });
    else if (rows[i].ports !== spec) rows[i].ports = spec;
  });
  for (const extra of rows.slice(specs.length)) sw.access.splice(sw.access.indexOf(extra), 1);
}

/** Réglages quittés, par port et usage : changer d'usage puis revenir les retrouve. Mémoire de session. */
export type Stash = Map<string, unknown>;

/** Copie sans lien avec la ligne d'origine, qui peut passer ensuite sur un autre port. */
const copy = <T>(v: T): T => (Array.isArray(v) ? v.map(copy) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)])) : v) as T;

/** Un routeur n'a qu'un router-on-a-stick : sa mémoire ne dépend pas du port. */
const stashKey = (d: Device, port: string, mode: PortMode): string => (d.kind === 'router' && mode === 'trunk' ? `${d.id} roas` : `${d.id} ${port} ${mode}`);

/** Port de départ du router-on-a-stick essayé sur d'autres ports : il y retourne. Retiré puis recréé, c'en est un autre. */
const homeKey = (r: RouterDevice): string => `${r.id} origine`;
function roasHome(r: RouterDevice, stash: Stash): string | undefined {
  const h = stash.get(homeKey(r)) as { port: string; roas: RouterDevice['roas'] } | undefined;
  return h && h.roas === r.roas ? h.port : undefined;
}

/** L'équipement d'en face décrit-il encore ce câble, de son port vers celui-ci ? */
const linkedBack = (p: Project, d: Device, port: string, link: { deviceId: string; iface: string }): boolean =>
  linksOf(p.devices.find((x) => x.id === link.deviceId) ?? d).some((l) => l.link.deviceId === d.id && normalizePortSpec(l.link.iface) === normalizePortSpec(port) && normalizePortSpec(l.iface) === normalizePortSpec(link.iface));

/** Retient tous les usages présents : un port peut en avoir deux, et garder celui que l'on choisit. */
function stashPort(p: Project, d: Device, port: string, stash: Stash): void {
  const keep = (mode: PortMode, v: unknown) => {
    if (v === undefined) return;
    const c = copy(v);
    const link = (c as { link?: { deviceId: string; iface: string } } | null)?.link;
    // Décrit des deux côtés : il ne revient que si l'autre bout le décrit encore (coupé entre-temps, il reste coupé).
    if (link && linkedBack(p, d, port, link)) stash.set(`${stashKey(d, port, mode)} both`, true);
    else stash.delete(`${stashKey(d, port, mode)} both`);
    stash.set(stashKey(d, port, mode), c);
  };
  keep('routed', routedRows(d)[routedRow(d, port)]);
  if (d.kind === 'router') keep('trunk', d.roas && isPort(d.roas.iface, port) ? d.roas : undefined);
  else {
    keep('trunk', d.trunks[trunkRow(d, port)]);
    keep('access', d.access[accessRow(d, port)]?.vlanId);
  }
}

/** Retire une ligne d'adresse ; ses ACL et son choix RIP partent avec elle, sauf si une autre ligne porte ce port. */
export function removeRoutedRow(d: Device, i: number): void {
  const rows = routedRows(d);
  const [gone] = rows.splice(i, 1);
  if (!gone) return;
  const port = normalizePortSpec(gone.iface);
  // Port illisible (fichier) : ses entrées illisibles restent, pour être signalées.
  if (!port || rows.some((x) => isPort(x.iface, port))) return;
  const rip = d.kind === 'router' ? d.rip : d.l3?.rip;
  if (rip) rip.passive = rip.passive.filter((x) => !isPort(x.iface, port));
  const next = d.aclBindings?.filter((b) => !isPort(b.iface, port));
  if (next?.length) d.aclBindings = next;
  else delete d.aclBindings;
}

/**
 * Change le port d'une ligne d'adresse : ses ACL et son choix RIP la suivent (un vieux choix RIP du port d'arrivée
 * ne l'emporte pas), sauf si une autre ligne garde l'ancien port ou porte déjà le nouveau.
 */
export function renameRoutedRow(d: Device, i: number, iface: string): void {
  const rows = routedRows(d);
  const row = rows[i];
  if (!row) return;
  const from = normalizePortSpec(row.iface);
  const to = normalizePortSpec(iface);
  row.iface = iface;
  const others = rows.filter((x) => x !== row);
  if (!from || from === to || others.some((x) => isPort(x.iface, from) || isPort(x.iface, to))) return;
  const rip = d.kind === 'router' ? d.rip : d.l3?.rip;
  if (rip) rip.passive = rip.passive.filter((x) => !isPort(x.iface, to));
  for (const x of [...(rip?.passive ?? []), ...(d.aclBindings ?? [])]) if (isPort(x.iface, from)) x.iface = to;
}

/** Déplace le router-on-a-stick : les choix RIP et les ACL de ses sous-interfaces (« Gi0/0.10 ») suivent. */
export function moveRoas(r: RouterDevice, port: string): void {
  if (!r.roas) return;
  const from = `${normalizePortSpec(r.roas.iface)}.`;
  // Un vieux choix RIP resté sur le port d'arrivée ne doit pas l'emporter (une ACL en trop, elle, est signalée).
  if (r.rip && from !== `${port}.`) r.rip.passive = r.rip.passive.filter((x) => !normalizePortSpec(x.iface).startsWith(`${port}.`));
  for (const x of [...(r.rip?.passive ?? []), ...(r.aclBindings ?? [])]) {
    const iface = normalizePortSpec(x.iface);
    if (iface.startsWith(from)) x.iface = `${port}.${iface.slice(from.length)}`;
  }
  r.roas.iface = port;
}

/**
 * La ligne change de port : l'autre bout de son câble suit, et lui seul (le port quitté peut servir à une autre ligne, que
 * d'autres équipements citent). À appeler avant le changement.
 */
export function followPort(p: Project, d: Device, owner: { iface: string; link?: LinkRef }, to: string): void {
  const from = normalizePortSpec(owner.iface);
  if (!from) return;
  const mine = owner.link;
  // Câble décrit en face seulement : il est à cette ligne si elle est seule sur ce port.
  if (!mine && portFields(d, from).length > 1) return;
  for (const x of p.devices) {
    if (x.id === d.id || (mine && mine.deviceId !== x.id)) continue;
    for (const { iface, link } of linksOf(x)) {
      if (link.deviceId !== d.id || normalizePortSpec(link.iface) !== from) continue;
      if (!mine?.iface.trim() || normalizePortSpec(mine.iface) === normalizePortSpec(iface)) link.iface = to;
    }
  }
}

/** Déménage le router-on-a-stick avec son câble : l'autre bout suit. Port d'arrivée déjà cité par un autre câble : le sien reste sur place, à compléter. */
function carryRoas(p: Project, r: RouterDevice, port: string): void {
  const link = r.roas?.link;
  if (!r.roas) return;
  if (cabledElsewhere(p, { id: r.id, port }, { id: link?.deviceId ?? '', port: link?.iface ?? '' })) delete r.roas.link;
  else followPort(p, r, r.roas, port);
  moveRoas(r, port);
}

/**
 * ACL appliquées à un port : retirées quand il perd son adresse (elles ne désigneraient plus aucune interface), rendues
 * quand il la retrouve, sauf si l'ACL a été supprimée ou remise à la main entre-temps.
 */
function moveBindings(d: Device, port: string, mode: PortMode, stash: Stash): void {
  const key = `${d.id} ${port} acl`;
  const all = d.aclBindings ?? [];
  let next = all;
  if (mode === 'routed') {
    const back = ((stash.get(key) as AclBinding[] | undefined) ?? []).filter((b) => d.acls?.some((a) => a.id === b.aclId)
      && !all.some((x) => x.aclId === b.aclId && x.direction === b.direction && isPort(x.iface, port)));
    stash.delete(key);
    if (back.length) next = [...all, ...back];
  } else if (routedRow(d, port) >= 0) {
    const gone = all.filter((b) => isPort(b.iface, port));
    stash.set(key, copy(gone));
    if (gone.length) next = all.filter((b) => !gone.includes(b));
  }
  if (next === all) return;
  if (next.length) d.aclBindings = next;
  else delete d.aclBindings;
}

/** Port de même position sur l'autre modèle : façade pour façade, liaison pour liaison. */
function samePlace(from: DeviceModel, to: DeviceModel): Map<string, string> {
  const split = (m: DeviceModel) => [false, true].map((up) => m.interfaces.filter((x) => isUplink(m.key, x) === up));
  const target = split(to);
  return new Map(split(from).flatMap((list, g) => list.slice(0, target[g].length).map((x, i) => [x, target[g][i]] as const)));
}

/**
 * Change le modèle d'un équipement et renomme ses ports par leur position, y compris au bout des câbles décrits en face.
 * Une ligne dont un port n'a pas d'équivalent reste entière, avec son alerte : la couper pourrait dépasser la limite de
 * lignes. Renvoie le nombre de ports renommés et de lignes que ce changement rend à revoir.
 */
export function convertModel(p: Project, d: Device, key: string, stash: Stash): { renamed: number; left: number } {
  const [from, to] = [getModel(d.model), getModel(key)];
  changeModel(d, key);
  if (!from || !to) return { renamed: 0, left: 0 };
  const map = samePlace(from, to);
  const renamed = new Set<string>();
  const next = (spec: string): string => {
    const ports = expandPortSpec(spec);
    const moved = ports?.map((x) => map.get(x));
    if (!ports || !moved?.every((x) => x !== undefined) || moved.every((x, i) => x === ports[i])) return spec;
    const specs = groupContiguous(moved);
    if (specs.length !== 1) return spec;
    for (const x of ports) renamed.add(x);
    return specs[0];
  };
  const wired = (x: Device): { iface: string; link?: LinkRef }[] => (x.kind === 'switch' ? [...x.trunks, ...(x.l3?.routedPorts ?? [])] : [...x.interfaces, ...(x.roas ? [x.roas] : [])]);
  for (const row of wired(d)) row.iface = next(row.iface);
  if (d.kind === 'switch') for (const row of d.access) row.ports = next(row.ports);
  // Bouts d'en face, partie L3 ignorée comprise : un câble peut n'être décrit que là.
  for (const { link } of p.devices.flatMap(wired)) if (link?.deviceId === d.id) link.iface = next(link.iface);
  for (const { link } of p.hosts ?? []) if (link?.deviceId === d.id) link.iface = next(link.iface);
  const rip = d.kind === 'router' ? d.rip : d.l3?.rip;
  for (const x of [...(rip?.passive ?? []), ...(d.aclBindings ?? [])]) {
    const [port, ...sub] = x.iface.split('.'); // « Gi0/0.10 » : sous-interface
    x.iface = [next(port), ...sub].join('.');
  }
  if (renamed.size) stash.clear(); // réglages mis de côté sous les anciens noms
  const specs = [...wired(d).map((x) => x.iface), ...(d.kind === 'switch' ? d.access.map((x) => x.ports) : [])];
  return { renamed: renamed.size, left: specs.filter((x) => modelPorts(from.key, x) && !modelPorts(key, x)).length };
}

/** Donne un usage à ces ports ; ceux qui l'ont déjà gardent leur ligne. */
export function setPortMode(project: Project, d: Device, ports: string[], mode: PortMode, stash: Stash): void {
  // Équipement déjà à la limite des lignes de ports : une de plus, et Koala ne rouvrirait plus le fichier.
  const rows = d.kind === 'switch' ? [d.trunks, d.access, d.l3?.routedPorts ?? []] : [d.interfaces];
  if (!rows.every(roomFor)) return;
  for (const port of ports) {
    const from = portMode(d, port);
    if (from === mode) continue;
    stashPort(project, d, port, stash);
    const kept = copy(stash.get(stashKey(d, port, mode)));
    const cable = (kept as { link?: { deviceId: string; iface: string } } | undefined)?.link;
    if (cable && ((stash.get(`${stashKey(d, port, mode)} both`) && !linkedBack(project, d, port, cable))
      // Un des deux ports relié depuis à autre chose : il ne reçoit qu'un câble.
      || cabledElsewhere(project, { id: cable.deviceId, port: cable.iface }, { id: d.id, port })
      || cabledElsewhere(project, { id: d.id, port }, { id: cable.deviceId, port: cable.iface }))) delete (kept as { link?: unknown }).link;
    moveBindings(d, port, mode, stash);
    const gone = new Set([port]);
    dropRows(routedRows(d), gone);
    if (d.kind === 'router') {
      if (mode === 'trunk') {
        // Un seul router-on-a-stick par routeur : déjà là sur un autre port, il déménage avec ses VLAN.
        const home = d.roas && (roasHome(d, stash) ?? normalizePortSpec(d.roas.iface));
        d.roas ??= (kept as RouterDevice['roas']) ?? { iface: port, vlanIds: [], helperAddress: '' };
        if (home) carryRoas(project, d, port);
        else moveRoas(d, port);
        if (home && home !== port) stash.set(homeKey(d), { port: home, roas: d.roas });
        else stash.delete(homeKey(d));
      } else if (from === 'trunk') {
        const home = roasHome(d, stash);
        stash.delete(homeKey(d));
        if (home && ifaceList(d).includes(home) && portMode(d, home) === 'free') carryRoas(project, d, home);
        else delete d.roas;
      }
      if (mode === 'routed') d.interfaces.push((kept as RouterIface) ?? { iface: port, ip: '', description: '' });
      continue;
    }
    dropRows(d.trunks, gone);
    if (mode !== 'access') dropAccess(d, gone);
    // Partie L3 créée par un essai de « Routé » et restée vierge : elle s'en va avec lui, « ip routing » compris.
    const tried = `${d.id} l3`;
    if (from === 'routed' && d.l3 && d.l3 === stash.get(tried) && JSON.stringify(d.l3) === JSON.stringify(newSwitchL3())) delete d.l3;
    if (mode === 'access') setPortVlan(d, [port], (kept as number) ?? defaultAccessVlan(project, d));
    else if (mode === 'trunk') d.trunks.push((kept as TrunkPort) ?? newTrunk(d, port));
    else if (mode === 'routed') {
      if (!d.l3) {
        d.l3 = newSwitchL3();
        stash.set(tried, d.l3);
      }
      d.l3.routedPorts.push((kept as RoutedPort) ?? { iface: port, ip: '', description: '' });
    }
  }
}

/** Blocs de la façade, comme sur l'appareil : les ports par douze, puis les ports de liaison ; un routeur n'a qu'un bloc. */
export function faceBlocks<T extends { name: string }>(modelKey: string, ports: T[]): T[][] {
  const front = ports.filter((p) => !isUplink(modelKey, p.name));
  const twelves = Array.from({ length: Math.ceil(front.length / 12) }, (_, i) => front.slice(i * 12, i * 12 + 12));
  return [...twelves, ports.filter((p) => isUplink(modelKey, p.name))].filter((b) => b.length);
}
/** Nom écrit sur le port : « 3 » ou « G1 » sur un switch, entier sur un routeur. */
export const shortPort = (d: Device, name: string): string => (d.kind === 'switch' ? (isUplink(d.model, name) ? 'G' : '') + name.split('/').at(-1) : name);

/** État de chaque port de la façade, tel que la configuration générée l'écrit. Toujours un texte, jamais la couleur seule. */
export const facePorts = ofDeviceAndPlan((project: Project, d: Device): FacePort[] => {
  if (d.kind === 'router') {
    return ifaceList(d).map((name): FacePort => {
      const mode = portMode(d, name);
      if (mode === 'trunk') {
        const n = plural(d.roas!.vlanIds.length, 'VLAN');
        return { name, kind: 'trunk', mark: n, said: `router-on-a-stick, ${n}` };
      }
      if (mode === 'free') return { name, kind: 'free', mark: 'éteint', said: 'non configuré, éteint' };
      const { ip, nat } = d.interfaces[routedRow(d, name)];
      return { name, kind: 'routed', mark: ip || 'sans IP', said: `${ip ? `adresse ${ip}` : 'adresse à compléter'}${nat ? `, NAT ${nat}` : ''}` };
    });
  }
  const state = portVlans(project, d);
  return ifaceList(d).map((name): FacePort => {
    const u = state.get(name);
    // Port réglé mais écarté par le générateur (VLAN absent du plan…) : pas « non configuré ».
    if (u === undefined) return { name, kind: 'free', mark: '', said: portMode(d, name) === 'free' ? 'non configuré' : 'réglage ignoré, à corriger' };
    if (u === 'trunk') return { name, kind: 'trunk', mark: 'T', said: 'trunk' };
    if (u === 'routed') return { name, kind: 'routed', mark: 'R', said: 'port routé' };
    if (u === 'park') return { name, kind: 'park', mark: '×', said: 'inutilisé, éteint' };
    return { name, kind: 'access', mark: String(u), said: `VLAN ${u} ${project.vlans.find((v) => v.id === u)?.name ?? ''}`.trim(), vlan: u };
  });
});

/** Ports dont une ligne porte une alerte, avec la plus grave. */
export function portAlerts(d: Device, list: Alert[]): Map<string, Alert['level']> {
  const map = new Map<string, Alert['level']>();
  for (const a of list) {
    if (a.deviceId !== d.id || !a.field) continue;
    const m = /^(?:l3\.)?(access|trunks|routedPorts|interfaces)\[(\d+)\]/.exec(a.field);
    let spec: string | undefined;
    if (m) {
      const i = Number(m[2]);
      if (d.kind === 'switch' && m[1] === 'access') spec = d.access[i]?.ports;
      else if (d.kind === 'switch' && m[1] === 'trunks') spec = d.trunks[i]?.iface;
      else spec = routedRows(d)[i]?.iface;
    } else if (d.kind === 'router' && /^roas\b/.test(a.field)) spec = d.roas?.iface;
    for (const p of (spec && expandPortSpec(spec)) || []) if (map.get(p) !== 'error') map.set(p, a.level);
  }
  return map;
}
