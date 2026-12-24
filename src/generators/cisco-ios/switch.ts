import { getModel, isLayer3 } from '../../catalog/models';
import { expandPortSpec, groupContiguous, modelPorts, rangeCommand } from '../../catalog/ports';
import { formatIp, isHostAddress, parseCidr, parseIp, prefixToMask } from '../../addressing/ip';
import type { Project, SwitchDevice, TrunkPort } from '../../model/types';
import { ofDevice, ofDeviceAndPlan } from '../../model/memo';
import { isBuiltinVlan, isUsableVlanId, isVlanId } from '../../model/vlan';
import { toIosWord } from '../sanitize';
import type { Block } from '../types';
import { accessGroupWriter, deviceAclLines, vtyAclRef } from './acl';
import { block, commonBlocks } from './common';
import { EXTENDED_VLANS_TEXT, L3_ROUTES_TEXT, L3_SWITCH_ACL_TEXT, L3_TRUNK_TEXT, SWITCH_ACL_TEXT, l3MgmtExplanation, routingExplanation } from './explanations';
import { l3Active, ownAddresses, poolLines, routeLines, routedPortSet, routingLines, routingSviVlans, switchL3 } from './l3';
import { ripActive, ripConfig, ripLines } from './rip';

/** Nom de VLAN tel qu'il est écrit. */
export const vlanName = (name: string): string => toIosWord(name, 32);

/** Bloc « vlan N » ; aucun pour le VLAN 1 et les réservés 1002 à 1005, qui existent toujours. */
function vlanLines(id: number, name: string): string[] {
  if (isBuiltinVlan(id)) return [];
  const word = vlanName(name);
  return [`vlan ${id}`, ...(word ? [` name ${word}`] : []), ' exit'];
}

/** Trunks écrits : un seul port du modèle, qui n'est pas un port routé (routé l'emporte). */
export const configuredTrunks = ofDevice((sw: SwitchDevice): { iface: string; trunk: SwitchDevice['trunks'][number] }[] => {
  const out: { iface: string; trunk: SwitchDevice['trunks'][number] }[] = [];
  const routed = routedPortSet(sw);
  for (const trunk of sw.trunks) {
    const ports = modelPorts(sw.model, trunk.iface);
    if (ports?.length === 1 && !routed.has(ports[0])) out.push({ iface: ports[0], trunk });
  }
  return out;
});

type NamedVlan = { id: number; name: string; source: 'plan' | 'native' | 'park' | 'auto' };

/** VLAN du bloc vlans (plan puis natifs absents du plan), leurs lignes et leurs identifiants. */
const vlansPlan = ofDeviceAndPlan((project: Project, sw: SwitchDevice): { vlans: NamedVlan[]; lines: string[]; created: Set<number> } => {
  const vlans: NamedVlan[] = [];
  const created = new Set<number>();
  for (const id of sw.vlanIds) {
    const vlan = project.vlans.find((v) => v.id === id);
    if (!vlan || !isVlanId(id) || created.has(id)) continue;
    created.add(id);
    vlans.push({ id, name: vlan.name, source: 'plan' });
  }
  const natives = new Set<number>();
  for (const { trunk } of configuredTrunks(sw)) {
    if (isUsableVlanId(trunk.nativeVlan) && trunk.nativeVlan !== 1 && !project.vlans.some((v) => v.id === trunk.nativeVlan)) natives.add(trunk.nativeVlan);
  }
  for (const id of [...natives].sort((a, b) => a - b)) {
    created.add(id);
    // L'IOS refuse deux VLAN du même nom.
    vlans.push({ id, name: natives.size > 1 ? `NATIF${id}` : 'NATIF', source: 'native' });
  }
  return { vlans, lines: vlans.flatMap((v) => vlanLines(v.id, v.name)), created };
});

export function configuredAccess(project: Project, sw: SwitchDevice): SwitchDevice['access'] {
  return sw.access.filter((a) => {
    return modelPorts(sw.model, a.ports) !== null && isVlanId(a.vlanId)
      && (a.vlanId === 1 || project.vlans.some((v) => v.id === a.vlanId));
  });
}

/** Ports d'accès ; les ports routés sont retirés de leur plage, découpée autour d'eux (routé l'emporte). */
function accessLines(project: Project, sw: SwitchDevice): string[] {
  const lines: string[] = [];
  const routed = routedPortSet(sw);
  for (const a of configuredAccess(project, sw)) {
    const ports = modelPorts(sw.model, a.ports) ?? [];
    const kept = ports.filter((p) => !routed.has(p));
    const specs = kept.length === ports.length ? [a.ports] : groupContiguous(kept);
    for (const spec of specs) {
      lines.push(rangeCommand(spec), ' switchport mode access', ` switchport access vlan ${a.vlanId}`, ' no shutdown', ' exit');
    }
  }
  return lines;
}

/** Longueur maximale d'une ligne de VLAN autorisés : au-delà, la suite passe en « allowed vlan add ». */
const ALLOWED_MAX = 120;

/** Lignes des VLAN autorisés (triés), en plages à partir de trois numéros qui se suivent. */
function allowedLines(ids: number[]): string[] {
  const parts: string[] = [];
  for (let i = 0; i < ids.length;) {
    let j = i;
    while (ids[j + 1] === ids[j] + 1) j++;
    if (j - i < 2) j = i;
    parts.push(j > i ? `${ids[i]}-${ids[j]}` : `${ids[i]}`);
    i = j + 1;
  }
  const lines: string[] = [];
  for (const part of parts) {
    const last = lines.length - 1;
    if (last >= 0 && lines[last].length + 1 + part.length <= ALLOWED_MAX) lines[last] += `,${part}`;
    else lines.push(` switchport trunk allowed vlan ${last < 0 ? '' : 'add '}${part}`);
  }
  return lines;
}

/** VLAN autorisés tels qu'ils sont écrits sur le trunk : cochés plus le natif (s'il est utilisable), triés, sans doublon. */
export function writtenAllowed(t: TrunkPort): number[] {
  const native = isUsableVlanId(t.nativeVlan) ? [t.nativeVlan] : [];
  return [...new Set([...t.allowedVlans, ...native])].filter(isVlanId).sort((a, b) => a - b);
}

function trunkLines(sw: SwitchDevice): string[] {
  const lines: string[] = [];
  // Un switch qui connaît aussi l'ISL demande l'encapsulation avant le mode trunk ; les autres refusent la commande.
  const encapsulation = getModel(sw.model)?.trunkEncapsulation ? [' switchport trunk encapsulation dot1q'] : [];
  for (const { iface, trunk: t } of configuredTrunks(sw)) {
    const native = isUsableVlanId(t.nativeVlan) ? t.nativeVlan : null;
    const allowed = writtenAllowed(t);
    lines.push(rangeCommand(iface), ...encapsulation, ' switchport mode trunk');
    if (native !== null) lines.push(` switchport trunk native vlan ${native}`);
    // Sans « allowed vlan », tous les VLAN passeraient.
    lines.push(...(allowed.length ? allowedLines(allowed) : [' switchport trunk allowed vlan none']));
    lines.push(' no shutdown', ' exit');
  }
  return lines;
}

/** VLAN des ports inutilisés, s'il est utilisable et que le modèle est connu. */
export function parkVlan(sw: SwitchDevice): number | null {
  return sw.parkUnused && getModel(sw.model) && isUsableVlanId(sw.parkUnused.vlanId) ? sw.parkUnused.vlanId : null;
}

/** VLAN que la configuration crée avec un bloc « vlan N » (plan, natifs absents du plan, parking). */
export const createdVlans = ofDeviceAndPlan((project: Project, sw: SwitchDevice): number[] => {
  const created = new Set(vlansPlan(project, sw).created);
  const park = parkVlan(sw);
  if (park !== null && !isBuiltinVlan(park)) created.add(park);
  return [...created].filter((id) => !isBuiltinVlan(id)).sort((a, b) => a - b);
});

/** Le VLAN des ports inutilisés est créé avec son propre nom (ni VLAN du plan ou natif déjà créé, ni VLAN 1 ou réservé). */
export function parkNameWritten(project: Project, sw: SwitchDevice): boolean {
  const park = parkVlan(sw);
  return park !== null && !isBuiltinVlan(park) && !vlansPlan(project, sw).created.has(park);
}

/** Noms des VLAN qui existent toujours sur un switch. */
const BUILTIN_NAMES: NamedVlan[] = Object.entries({ 1: 'default', 1002: 'fddi-default', 1003: 'token-ring-default', 1004: 'fddinet-default', 1005: 'trnet-default' })
  .map(([id, name]) => ({ id: Number(id), name, source: 'auto' }));

/** VLAN du switch et leur nom : d'abord ceux que l'IOS nomme lui-même (« auto »), puis ceux dont le nom est écrit (parking compris). */
export const namedVlans = ofDeviceAndPlan((project: Project, sw: SwitchDevice): NamedVlan[] => {
  const { vlans, created } = vlansPlan(project, sw);
  const park = parkVlan(sw);
  const all: NamedVlan[] = park !== null && !created.has(park) ? [...vlans, { id: park, name: sw.parkUnused!.name, source: 'park' }] : vlans;
  const made = all.filter((v) => !isBuiltinVlan(v.id)).map((v) => ({ ...v, name: vlanName(v.name) }));
  // Créé sans nom, le VLAN 20 s'appelle « VLAN0020 ».
  const unnamed = made.filter((v) => !v.name).map((v): NamedVlan => ({ ...v, name: `VLAN${String(v.id).padStart(4, '0')}`, source: 'auto' }));
  return [...BUILTIN_NAMES, ...unnamed, ...made.filter((v) => v.name)];
});

/** VLAN étendu (1006 à 4094) : sa création exige le mode VTP transparent. */
export const isExtendedVlan = (id: number): boolean => id >= 1006;

function unusedLines(sw: SwitchDevice, created: Set<number>): string[] {
  const model = getModel(sw.model);
  if (!sw.parkUnused || !model || parkVlan(sw) === null) return [];
  const { vlanId, name } = sw.parkUnused;
  const used = new Set(routedPortSet(sw));
  for (const a of sw.access) expandPortSpec(a.ports)?.forEach((p) => used.add(p));
  for (const t of sw.trunks) expandPortSpec(t.iface)?.forEach((p) => used.add(p));
  const free = model.interfaces.filter((i) => !used.has(i));
  const lines = created.has(vlanId) ? [] : vlanLines(vlanId, name);
  for (const spec of groupContiguous(free)) {
    lines.push(rangeCommand(spec), ' switchport mode access', ` switchport access vlan ${vlanId}`, ' shutdown', ' exit');
  }
  return lines;
}

/**
 * SVI d'administration, sauf si son VLAN porte aussi une SVI de routage (écrite une seule fois, dans le bloc routing),
 * puis passerelle par défaut, sauf si le routage est actif (elle serait ignorée).
 */
function mgmtLines(project: Project, sw: SwitchDevice): string[] {
  if (!sw.mgmt || !isUsableVlanId(sw.mgmt.vlanId)) return [];
  const lines: string[] = [];
  if (!routingSviVlans(project, sw).includes(sw.mgmt.vlanId)) {
    lines.push(`interface vlan ${sw.mgmt.vlanId}`);
    const cidr = parseCidr(sw.mgmt.ip);
    if (cidr && isHostAddress(cidr.ip, cidr.prefix)) lines.push(` ip address ${formatIp(cidr.ip)} ${prefixToMask(cidr.prefix)}`);
    lines.push(' no shutdown', ' exit');
  }
  const gw = parseIp(sw.mgmt.defaultGateway);
  if (gw !== null && !l3Active(sw)) lines.push(`ip default-gateway ${formatIp(gw)}`);
  return lines;
}

/** Blocs routing, dhcp, routes et rip d'un switch de niveau 3 ; aucun sur un 2960. Les routes et RIP exigent le routage actif. */
function l3Blocks(project: Project, sw: SwitchDevice): Block[] {
  if (!isLayer3(sw.model)) return [];
  const l3 = switchL3(sw);
  return [
    { ...block('routing', routingLines(project, sw, accessGroupWriter(project, sw))), explanation: routingExplanation(l3Active(sw), ripActive(sw)) },
    block('dhcp', l3 ? l3.dhcp.flatMap((p) => poolLines(project, p)) : []),
    { ...block('routes', l3 && l3Active(sw) ? routeLines(l3, ownAddresses(project, sw)) : []), explanation: L3_ROUTES_TEXT },
    ...(ripConfig(sw) ? [block('rip', ripLines(project, sw))] : []),
  ];
}

export function generateSwitch(project: Project, sw: SwitchDevice): Block[] {
  const { head, vty, save } = commonBlocks(sw, vtyAclRef(sw));
  const vlans = vlansPlan(project, sw);
  const layer3 = isLayer3(sw.model);
  const extended = createdVlans(project, sw).some(isExtendedVlan);
  const vlanBlock = extended
    ? { ...block('vlans', ['vtp mode transparent', ...vlans.lines]), explanation: `${block('vlans', []).explanation} ${EXTENDED_VLANS_TEXT}` }
    : block('vlans', vlans.lines);
  return [
    ...head,
    vlanBlock,
    block('access', accessLines(project, sw)),
    getModel(sw.model)?.trunkEncapsulation
      ? { ...block('trunks', trunkLines(sw)), explanation: `${block('trunks', []).explanation} ${L3_TRUNK_TEXT}` }
      : block('trunks', trunkLines(sw)),
    block('unused', unusedLines(sw, vlans.created)),
    { ...block('acl', deviceAclLines(sw)), explanation: layer3 ? L3_SWITCH_ACL_TEXT : SWITCH_ACL_TEXT },
    layer3
      ? { ...block('mgmt', mgmtLines(project, sw)), explanation: l3MgmtExplanation(l3Active(sw)) }
      : block('mgmt', mgmtLines(project, sw)),
    ...l3Blocks(project, sw),
    vty,
    ...(save ? [save] : []),
  ];
}
