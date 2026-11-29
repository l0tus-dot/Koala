import { getModel } from '../../catalog/models';
import { expandPortSpec, groupContiguous, rangeCommand } from '../../catalog/ports';
import { formatIp, parseCidr, parseIp, prefixToMask } from '../../addressing/ip';
import type { Project, SwitchDevice } from '../../model/types';
import { toIosWord } from '../sanitize';
import type { Block } from '../types';
import { block, commonBlocks } from './common';

function vlanLines(id: number, name: string): string[] {
  const word = toIosWord(name, 32);
  return [`vlan ${id}`, ...(word ? [` name ${word}`] : []), ' exit'];
}

function inModel(sw: SwitchDevice, ports: string[]): boolean {
  const model = getModel(sw.model);
  return !model || ports.every((p) => model.interfaces.includes(p));
}

function validTrunkIface(iface: string): string | null {
  const ports = expandPortSpec(iface);
  return ports && ports.length === 1 ? ports[0] : null;
}

function configuredTrunks(sw: SwitchDevice): { iface: string; trunk: SwitchDevice['trunks'][number] }[] {
  const out: { iface: string; trunk: SwitchDevice['trunks'][number] }[] = [];
  for (const trunk of sw.trunks) {
    const iface = validTrunkIface(trunk.iface);
    if (iface && inModel(sw, [iface])) out.push({ iface, trunk });
  }
  return out;
}

/** Lignes du bloc vlans et identifiants des VLAN réellement créés. */
function vlansPlan(project: Project, sw: SwitchDevice): { lines: string[]; created: Set<number> } {
  const lines: string[] = [];
  const created = new Set<number>();
  for (const id of sw.vlanIds) {
    const vlan = project.vlans.find((v) => v.id === id);
    if (!vlan || created.has(id)) continue;
    created.add(id);
    lines.push(...vlanLines(id, vlan.name));
  }
  const natives = new Set<number>();
  for (const { trunk } of configuredTrunks(sw)) {
    if (!project.vlans.some((v) => v.id === trunk.nativeVlan)) natives.add(trunk.nativeVlan);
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
    const ports = expandPortSpec(a.ports);
    return ports && inModel(sw, ports) && project.vlans.some((v) => v.id === a.vlanId);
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
    const allowed = [...new Set([...t.allowedVlans, t.nativeVlan])].sort((a, b) => a - b);
    lines.push(
      rangeCommand(iface), ' switchport mode trunk', ` switchport trunk native vlan ${t.nativeVlan}`,
      ` switchport trunk allowed vlan ${allowed.join(',')}`, ' exit',
    );
  }
  return lines;
}

function unusedLines(sw: SwitchDevice, created: Set<number>): string[] {
  const model = getModel(sw.model);
  if (!sw.parkUnused || !model) return [];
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
  if (!sw.mgmt) return [];
  const lines = [`interface vlan ${sw.mgmt.vlanId}`];
  const cidr = parseCidr(sw.mgmt.ip);
  if (cidr) lines.push(` ip address ${formatIp(cidr.ip)} ${prefixToMask(cidr.prefix)}`);
  lines.push(' no shutdown', ' exit');
  const gw = parseIp(sw.mgmt.defaultGateway);
  if (gw !== null) lines.push(`ip default-gateway ${formatIp(gw)}`);
  return lines;
}

export function generateSwitch(project: Project, sw: SwitchDevice): Block[] {
  const { head, vty, save } = commonBlocks(sw);
  const vlans = vlansPlan(project, sw);
  return [
    ...head,
    block('vlans', vlans.lines),
    block('access', accessLines(project, sw)),
    block('trunks', trunkLines(sw)),
    block('unused', unusedLines(sw, vlans.created)),
    block('mgmt', mgmtLines(sw)),
    vty,
    ...(save ? [save] : []),
  ];
}
