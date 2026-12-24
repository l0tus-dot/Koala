import { networkOf, formatIp, parseCidr } from '../../addressing/ip';
import { normalizePortSpec } from '../../catalog/ports';
import { deviceOf, ofProject } from '../../model/memo';
import type { Device, LinkRef, NatRole, Project } from '../../model/types';
import { endpoint, linksOf } from '../../validation/rules/links';
import { deviceName, hostName } from '../devices';
import { accessRow, portMode, routedRow, trunkRow, type PortMode } from '../ports';

/**
 * Câbles du schéma, lus dans le projet : rien n'est enregistré à part. Un câble relie deux ports ; les deux bouts qui se
 * citent l'un l'autre (LinkRef) ne font qu'un câble, un bout seul suffit à le montrer.
 */
export type End = { id: string; port: string; mode: PortMode; ip: string; nat?: NatRole };
/** trunk : plusieurs VLAN étiquetés (ROAS compris) ; access : un VLAN ; routed : une adresse à chaque bout ; partial : bouts à accorder. */
export type WireKind = 'trunk' | 'access' | 'routed' | 'partial';
export type Wire = {
  id: string; a: End; b: End; kind: WireKind;
  /** VLAN qui passent vraiment : écrits aux deux bouts. */
  vlans: number[];
  /** Réseau d'un câble routé (« 10.0.0.0/30 ») ; '' si aucune adresse n'est lisible. */
  network: string;
  /** Un seul équipement décrit le câble, alors que l'autre le pourrait. */
  oneSided: boolean;
};

/** Ligne du projet qui porte la description du lien d'un port ; undefined pour un port libre ou d'accès. */
export function holderOf(d: Device, port: string): { link?: LinkRef; ip?: string; nat?: NatRole } | undefined {
  const mode = portMode(d, port);
  if (mode === 'routed') return (d.kind === 'router' ? d.interfaces : d.l3!.routedPorts)[routedRow(d, port)];
  if (mode === 'trunk') return d.kind === 'router' ? d.roas : d.trunks[trunkRow(d, port)];
  return undefined;
}

function endOf(d: Device, port: string): End {
  const mode = portMode(d, port);
  const row = mode === 'routed' ? holderOf(d, port) : undefined;
  return { id: d.id, port, mode, ip: row?.ip ?? '', ...(row?.nat && { nat: row.nat }) };
}

function kindOf(a: End, b: End): WireKind {
  // Port non écrit (ancien fichier) : on ne sait pas où brancher.
  if (!a.port || !b.port) return 'partial';
  const modes = [a.mode, b.mode].sort().join(' ');
  return modes === 'trunk trunk' ? 'trunk' : modes === 'routed routed' ? 'routed' : modes === 'access routed' ? 'access' : 'partial';
}

function carried(kind: WireKind, ends: { d: Device; port: string; mode: PortMode }[]): number[] {
  if (kind === 'access') return ends.flatMap(({ d, port, mode }) => (mode === 'access' && d.kind === 'switch' ? [d.access[accessRow(d, port)].vlanId] : []));
  if (kind !== 'trunk') return [];
  const [x, y] = ends.map(({ d, port }) => endpoint(d, port)?.written ?? []);
  return x.filter((v) => y.includes(v)).sort((m, n) => m - n);
}

const networkText = (ip: string): string => {
  const c = parseCidr(ip);
  return c ? `${formatIp(networkOf(c.ip, c.prefix))}/${c.prefix}` : '';
};

export const wireId = (x: { id: string; port: string }, y: { id: string; port: string }): string =>
  [x, y].map((e) => `${e.id} ${e.port}`).sort().join(' ~ ');

/** a : toujours l'équipement placé en premier dans le projet, pour que deux câbles parallèles aient le même sens. */
export const wiresOf = ofProject((p: Project): Wire[] => {
  const rank = new Map(p.devices.map((d, i) => [d.id, i]));
  const out = new Map<string, Wire & { told: Set<string> }>();
  const links = new Map(p.devices.map((d) => [d.id, linksOf(d)]));
  for (const d of p.devices) {
    for (const { iface, link } of links.get(d.id)!) {
      const to = p.devices[rank.get(link.deviceId) ?? -1];
      // Équipement disparu (link-target-missing le signale) ou lien d'un équipement vers lui-même : rien à relier.
      if (!to || to === d) continue;
      const port = normalizePortSpec(iface);
      // Port d'en face non écrit, alors que l'équipement d'en face cite ce port-ci : c'est le même câble, décrit d'un seul côté.
      const back = link.iface.trim() ? undefined : links.get(to.id)!.find((l) => l.link.deviceId === d.id && normalizePortSpec(l.link.iface) === port);
      const ends = [{ d, port }, { d: to, port: normalizePortSpec(back?.iface ?? link.iface) }]
        .sort((x, y) => rank.get(x.d.id)! - rank.get(y.d.id)!);
      const [a, b] = ends.map((e) => endOf(e.d, e.port));
      const id = wireId(a, b);
      const known = out.get(id);
      if (known) {
        if (!back) known.told.add(d.id);
        continue;
      }
      const kind = kindOf(a, b);
      out.set(id, {
        id, a, b, kind, vlans: carried(kind, ends.map((e, i) => ({ ...e, mode: [a, b][i].mode }))),
        network: kind === 'routed' ? networkText(a.ip) || networkText(b.ip) : '', oneSided: false, told: new Set(back ? [] : [d.id]),
      });
    }
  }
  return [...out.values()].map(({ told, ...w }) => ({ ...w, oneSided: [w.a, w.b].some((e) => e.mode !== 'access' && !told.has(e.id)) }));
});

/** Bout d'un câble, tel qu'on l'écrit dans une liste : « SW1 Gi0/2 ». */
export function endName(p: Project, e: End): string {
  const host = p.hosts?.find((h) => h.id === e.id);
  return host ? hostName(host) : `${deviceName(deviceOf(p, e.id)!)} ${e.port || '(port à choisir)'}`;
}
export const otherEnd = (w: Wire, id: string): End => (w.a.id === id ? w.b : w.a);
/** Câbles de chaque équipement et machine, dans l'ordre de la liste. */
export function byEnd(wires: Wire[]): Map<string, Wire[]> {
  const out = new Map<string, Wire[]>();
  for (const w of wires) for (const id of new Set([w.a.id, w.b.id])) {
    const list = out.get(id);
    if (list) list.push(w);
    else out.set(id, [w]);
  }
  return out;
}
export const touches = (w: Wire, id: string): boolean => w.a.id === id || w.b.id === id;

/** Nom de ce que fait le câble. */
export function wireTitle(w: Wire, p: Project): string {
  const router = [w.a, w.b].some((e) => deviceOf(p, e.id)?.kind === 'router');
  return { trunk: router ? 'Router-on-a-stick' : 'Trunk', access: 'Accès', routed: 'Routé', partial: 'À compléter' }[w.kind];
}

/** VLAN à montrer : le VLAN 1, natif par défaut de tout trunk, ne dit rien de plus à côté des autres. */
export function shownVlans(w: Wire): number[] {
  const ids = w.vlans.filter((v) => !Number.isNaN(v));
  return ids.length > 1 ? ids.filter((v) => v !== 1) : ids;
}

/** Étiquette courte, écrite sur le câble. */
export function wireText(w: Wire): string {
  if (w.kind === 'routed') return w.network || 'sans adresse';
  if (w.kind === 'partial') return 'à compléter';
  const ids = shownVlans(w);
  if (!ids.length) return 'aucun VLAN';
  return ids.length > 4 ? `VLAN ${ids.slice(0, 3).join(', ')} +${ids.length - 3}` : `VLAN ${ids.join(', ')}`;
}
