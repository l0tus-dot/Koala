import { getModel } from '../../catalog/models';
import { expandPortSpec, groupContiguous, rangeCommand } from '../../catalog/ports';
import { formatIp, parseCidr, parseIp, prefixToMask } from '../../addressing/ip';
import type { Project, SwitchDevice } from '../../model/types';
import { toIosWord } from '../sanitize';
import type { Block, BlockId } from '../types';
import { commonBlocks } from './common';
import { EXPLANATIONS } from './explanations';

function block(id: BlockId, lines: string[]): Block {
  const { title, text } = EXPLANATIONS[id];
  return { id, title, explanation: text, lines, mode: 'config' };
}

function vlanLines(id: number, name: string): string[] {
  const word = toIosWord(name, 32);
  return [`vlan ${id}`, ...(word ? [` name ${word}`] : []), ' exit'];
}

function vlansLines(project: Project, sw: SwitchDevice): string[] {
  const lines: string[] = [];
  const done = new Set<number>();
  for (const id of sw.vlanIds) {
    const vlan = project.vlans.find((v) => v.id === id);
    if (!vlan || done.has(id)) continue;
    done.add(id);
    lines.push(...vlanLines(id, vlan.name));
  }
  const natives = new Set<number>();
  for (const t of sw.trunks) {
    if (!validTrunkIface(t.iface)) continue;
    if (!project.vlans.some((v) => v.id === t.nativeVlan) && !sw.vlanIds.includes(t.nativeVlan)) natives.add(t.nativeVlan);
  }
  for (const id of [...natives].sort((a, b) => a - b)) lines.push(...vlanLines(id, 'NATIF'));
  return lines;
}

function configuredAccess(project: Project, sw: SwitchDevice): SwitchDevice['access'] {
  return sw.access.filter((a) => expandPortSpec(a.ports) && project.vlans.some((v) => v.id === a.vlanId));
}

function accessLines(project: Project, sw: SwitchDevice): string[] {
  const lines: string[] = [];
  for (const a of configuredAccess(project, sw)) {
    lines.push(rangeCommand(a.ports), ' switchport mode access', ` switchport access vlan ${a.vlanId}`, ' exit');
  }
  return lines;
}

function validTrunkIface(iface: string): string | null {
  const ports = expandPortSpec(iface);
  return ports && ports.length === 1 ? ports[0] : null;
}

function trunkLines(sw: SwitchDevice): string[] {
  const lines: string[] = [];
  for (const t of sw.trunks) {
    const iface = validTrunkIface(t.iface);
    if (!iface) continue;
    const allowed = [...new Set([...t.allowedVlans, t.nativeVlan])].sort((a, b) => a - b);
    lines.push(
      rangeCommand(iface), ' switchport mode trunk', ` switchport trunk native vlan ${t.nativeVlan}`,
      ` switchport trunk allowed vlan ${allowed.join(',')}`, ' exit',
    );
  }
  return lines;
}

function unusedLines(project: Project, sw: SwitchDevice): string[] {
  const model = getModel(sw.model);
  if (!sw.parkUnused || !model) return [];
  const { vlanId, name } = sw.parkUnused;
  const used = new Set<string>();
  for (const a of configuredAccess(project, sw)) expandPortSpec(a.ports)?.forEach((p) => used.add(p));
  for (const t of sw.trunks) {
    const iface = validTrunkIface(t.iface);
    if (iface) used.add(iface);
  }
  const free = model.interfaces.filter((i) => !used.has(i));
  const lines = vlanLines(vlanId, name);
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
  return [
    ...head,
    block('vlans', vlansLines(project, sw)),
    block('access', accessLines(project, sw)),
    block('trunks', trunkLines(sw)),
    block('unused', unusedLines(project, sw)),
    block('mgmt', mgmtLines(sw)),
    vty,
    ...(save ? [save] : []),
  ];
}
