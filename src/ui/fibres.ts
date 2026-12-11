import { expandPortSpec } from '../catalog/ports';
import type { SwitchDevice, Vlan } from '../model/types';

/**
 * Code couleur des fibres (TIA-598) : chaque VLAN du plan reçoit un brin, dans l'ordre du plan.
 * Le vert et l'aqua sont retirés : le vert est la couleur du rail et des succès. Les teintes vivent dans
 * theme.css (--fiber-1 à --fiber-8, clair et sombre) ; le brin double toujours un texte (ID du VLAN).
 */
export const FIBERS = [
  { name: 'bleu' }, { name: 'orange' }, { name: 'violet' }, { name: 'brun' },
  { name: 'rose' }, { name: 'ardoise' }, { name: 'jaune' }, { name: 'noir' },
] as const;

/** Numéro du brin (1 à 8) d'un VLAN, ou null s'il n'est pas dans le plan. */
export function fiberOf(vlans: Vlan[], id: number): number | null {
  const i = vlans.findIndex((v) => v.id === id);
  return i < 0 ? null : (i % FIBERS.length) + 1;
}

const VLAN_REFS = [/^vlan (\d+)$/, /^interface Vlan(\d+)$/i, /switchport access vlan (\d+)$/, /encapsulation dot1Q (\d+)/i];

/**
 * VLAN de chaque ligne de configuration : une strophe (ligne de tête et ses lignes indentées) prend le VLAN
 * qu'elle cite, si elle n'en cite qu'un. Commentaires, trunks (plusieurs VLAN) et lignes sans VLAN : null.
 */
export function lineVlans(lines: string[]): (number | null)[] {
  const out: (number | null)[] = lines.map(() => null);
  let start = 0;
  const close = (end: number) => {
    const ids = new Set<number>();
    for (let i = start; i < end; i++) {
      const line = lines[i].trim();
      for (const re of VLAN_REFS) {
        const m = re.exec(line);
        if (m) ids.add(Number(m[1]));
      }
    }
    if (ids.size === 1) {
      const [id] = ids;
      for (let i = start; i < end; i++) if (!lines[i].trimStart().startsWith('!')) out[i] = id;
    }
  };
  lines.forEach((line, i) => {
    if (!/^\s/.test(line)) {
      close(i);
      start = i;
    }
  });
  close(lines.length);
  return out;
}

/** Ports du switch : VLAN d'accès, ou « trunk ». Un port absent n'est pas configuré. */
export function portVlans(sw: SwitchDevice): Map<string, number | 'trunk'> {
  const map = new Map<string, number | 'trunk'>();
  for (const a of sw.access) for (const p of expandPortSpec(a.ports) ?? []) map.set(p, a.vlanId);
  for (const t of sw.trunks) map.set(t.iface, 'trunk');
  return map;
}
