import { getModel } from '../../catalog/models';
import { expandPortSpec, groupContiguous, modelPorts, rangeCommand } from '../../catalog/ports';
import { formatIp, isHostAddress, parseCidr, parseIp, prefixToMask } from '../../addressing/ip';
import type { Project, SwitchDevice } from '../../model/types';
import { isBuiltinVlan, isUsableVlanId, isVlanId } from '../../model/vlan';
import { toIosWord } from '../sanitize';
import type { Block } from '../types';
import { deviceAclLines, vtyAclRef } from './acl';
import { block, commonBlocks } from './common';
import { EXTENDED_VLANS_TEXT, SWITCH_ACL_TEXT } from './explanations';

/** Bloc « vlan N » ; aucun pour le VLAN 1 et les réservés 1002 à 1005, qui existent toujours. */
function vlanLines(id: number, name: string): string[] {
  if (isBuiltinVlan(id)) return [];
  const word = toIosWord(name, 32);
  return [`vlan ${id}`, ...(word ? [` name ${word}`] : []), ' exit'];
}

function configuredTrunks(sw: SwitchDevice): { iface: string; trunk: SwitchDevice['trunks'][number] }[] {
  const out: { iface: string; trunk: SwitchDevice['trunks'][number] }[] = [];
  for (const trunk of sw.trunks) {
    const ports = modelPorts(sw.model, trunk.iface);
    if (ports?.length === 1) out.push({ iface: ports[0], trunk });
  }
  return out;
}

/** Lignes du bloc vlans et identifiants des VLAN réellement créés. */
function vlansPlan(project: Project, sw: SwitchDevice): { lines: string[]; created: Set<number> } {
  const lines: string[] = [];
  const created = new Set<number>();
  for (const id of sw.vlanIds) {
    const vlan = project.vlans.find((v) => v.id === id);
    if (!vlan || !isVlanId(id) || created.has(id)) continue;
    created.add(id);
    lines.push(...vlanLines(id, vlan.name));
  }
  const natives = new Set<number>();
  for (const { trunk } of configuredTrunks(sw)) {
    if (isUsableVlanId(trunk.nativeVlan) && !project.vlans.some((v) => v.id === trunk.nativeVlan)) natives.add(trunk.nativeVlan);
  }
  for (const id of [...natives].sort((a, b) => a - b)) {
    if (created.has(id)) continue;
    created.add(id);
    lines.push(...vlanLines(id, 'NATIF'));
  }
  return { lines, created };
}

function configuredAccess(project: Project, sw: SwitchDevice): SwitchDevice['access'] {
  return sw.access.filter((a) => {
    return modelPorts(sw.model, a.ports) !== null && isVlanId(a.vlanId)
      && (a.vlanId === 1 || project.vlans.some((v) => v.id === a.vlanId));
  });
}

function accessLines(project: Project, sw: SwitchDevice): string[] {
  const lines: string[] = [];
  for (const a of configuredAccess(project, sw)) {
    lines.push(rangeCommand(a.ports), ' switchport mode access', ` switchport access vlan ${a.vlanId}`, ' exit');
  }
  return lines;
}

function trunkLines(sw: SwitchDevice): string[] {
  const lines: string[] = [];
  for (const { iface, trunk: t } of configuredTrunks(sw)) {
    const native = isUsableVlanId(t.nativeVlan) ? t.nativeVlan : null;
    const allowed = [...new Set([...t.allowedVlans, ...(native === null ? [] : [native])])].filter(isVlanId).sort((a, b) => a - b);
    lines.push(rangeCommand(iface), ' switchport mode trunk');
    if (native !== null) lines.push(` switchport trunk native vlan ${native}`);
    if (allowed.length) lines.push(` switchport trunk allowed vlan ${allowed.join(',')}`);
    lines.push(' exit');
  }
  return lines;
}

/** VLAN des ports inutilisés, s'il est utilisable et que le modèle est connu. */
function parkVlan(sw: SwitchDevice): number | null {
  return sw.parkUnused && getModel(sw.model) && isUsableVlanId(sw.parkUnused.vlanId) ? sw.parkUnused.vlanId : null;
}

/** VLAN que la configuration crée avec un bloc « vlan N » (plan, natifs absents du plan, parking). */
export function createdVlans(project: Project, sw: SwitchDevice): number[] {
  const { created } = vlansPlan(project, sw);
  const park = parkVlan(sw);
  if (park !== null && !isBuiltinVlan(park)) created.add(park);
  return [...created].filter((id) => !isBuiltinVlan(id)).sort((a, b) => a - b);
}

/** VLAN étendu (1006 à 4094) : sa création exige le mode VTP transparent. */
export const isExtendedVlan = (id: number): boolean => id >= 1006;

function unusedLines(sw: SwitchDevice, created: Set<number>): string[] {
  const model = getModel(sw.model);
  if (!sw.parkUnused || !model || parkVlan(sw) === null) return [];
  const { vlanId, name } = sw.parkUnused;
  const used = new Set<string>();
  for (const a of sw.access) expandPortSpec(a.ports)?.forEach((p) => used.add(p));
  for (const t of sw.trunks) expandPortSpec(t.iface)?.forEach((p) => used.add(p));
  const free = model.interfaces.filter((i) => !used.has(i));
  const lines = created.has(vlanId) ? [] : vlanLines(vlanId, name);
  for (const spec of groupContiguous(free)) {
    lines.push(rangeCommand(spec), ' switchport mode access', ` switchport access vlan ${vlanId}`, ' shutdown', ' exit');
  }
  return lines;
}

function mgmtLines(sw: SwitchDevice): string[] {
  if (!sw.mgmt || !isUsableVlanId(sw.mgmt.vlanId)) return [];
  const lines = [`interface vlan ${sw.mgmt.vlanId}`];
  const cidr = parseCidr(sw.mgmt.ip);
  if (cidr && isHostAddress(cidr.ip, cidr.prefix)) lines.push(` ip address ${formatIp(cidr.ip)} ${prefixToMask(cidr.prefix)}`);
  lines.push(' no shutdown', ' exit');
  const gw = parseIp(sw.mgmt.defaultGateway);
  if (gw !== null) lines.push(`ip default-gateway ${formatIp(gw)}`);
  return lines;
}

export function generateSwitch(project: Project, sw: SwitchDevice): Block[] {
  const { head, vty, save } = commonBlocks(sw, vtyAclRef(sw));
  const vlans = vlansPlan(project, sw);
  const extended = createdVlans(project, sw).some(isExtendedVlan);
  const vlanBlock = extended
    ? { ...block('vlans', ['vtp mode transparent', ...vlans.lines]), explanation: `${block('vlans', []).explanation} ${EXTENDED_VLANS_TEXT}` }
    : block('vlans', vlans.lines);
  return [
    ...head,
    vlanBlock,
    block('access', accessLines(project, sw)),
    block('trunks', trunkLines(sw)),
    block('unused', unusedLines(sw, vlans.created)),
    { ...block('acl', deviceAclLines(sw)), explanation: SWITCH_ACL_TEXT },
    block('mgmt', mgmtLines(sw)),
    vty,
    ...(save ? [save] : []),
  ];
}
