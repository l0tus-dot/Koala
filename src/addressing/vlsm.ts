import { parseCidr, networkOf, broadcastOf, formatIp, prefixToMask } from './ip';

export type VlsmRequest = { label: string; hosts: number; kind: 'vlan' | 'link'; vlanId?: number; wire?: string };

/** wire : câble dont les deux bouts reçoivent la première et la dernière adresse du bloc (liaison seulement). */
export type VlsmRow = {
  label: string;
  kind: 'vlan' | 'link';
  vlanId?: number;
  wire?: string;
  hostsWanted: number;
  blockSize: number;
  prefix: number;
  mask: string;
  network: string;
  firstUsable: string;
  lastUsable: string;
  broadcast: string;
  gateway: string;
  wasted: number;
  usagePct: number;
  nearlyFull: boolean;
};

export type VlsmError =
  | { code: 'base-invalid' }
  | { code: 'base-misaligned'; suggestion: string }
  | { code: 'hosts-invalid'; label: string }
  | { code: 'overflow'; missing: number };

/** Plus petite puissance de 2 >= hosts + 2, avec un minimum de 4. */
function blockSizeFor(hosts: number): number {
  let size = 4;
  while (size < hosts + 2) size *= 2;
  return size;
}

export function computeVlsm(
  base: string,
  requests: VlsmRequest[],
  gateway: 'first' | 'last',
): { rows: VlsmRow[]; errors: VlsmError[] } {
  const parsed = parseCidr(base);
  if (!parsed) return { rows: [], errors: [{ code: 'base-invalid' }] };

  const errors: VlsmError[] = [];
  const network = networkOf(parsed.ip, parsed.prefix);
  if (network !== parsed.ip) {
    errors.push({ code: 'base-misaligned', suggestion: `${formatIp(network)}/${parsed.prefix}` });
  }

  let valid = true;
  for (const r of requests) {
    if (!Number.isInteger(r.hosts) || r.hosts < 1) {
      errors.push({ code: 'hosts-invalid', label: r.label });
      valid = false;
    }
  }

  if (valid) {
    const total = requests.reduce((sum, r) => sum + blockSizeFor(r.hosts), 0);
    const missing = total - 2 ** (32 - parsed.prefix);
    if (missing > 0) errors.push({ code: 'overflow', missing });
  }
  if (errors.length > 0) return { rows: [], errors };

  // Array.prototype.sort est stable : à hôtes égaux, l'ordre de saisie est conservé.
  const sorted = [...requests].sort((a, b) => b.hosts - a.hosts);
  let cursor = network;
  const rows: VlsmRow[] = sorted.map(r => {
    const blockSize = blockSizeFor(r.hosts);
    const prefix = 32 - Math.log2(blockSize);
    const first = cursor + 1;
    const broadcast = broadcastOf(cursor, prefix);
    const last = broadcast - 1;
    const usable = blockSize - 2;
    const usagePct = (r.hosts / usable) * 100;
    const row: VlsmRow = {
      label: r.label,
      kind: r.kind,
      hostsWanted: r.hosts,
      blockSize,
      prefix,
      mask: prefixToMask(prefix),
      network: formatIp(cursor),
      firstUsable: formatIp(first),
      lastUsable: formatIp(last),
      broadcast: formatIp(broadcast),
      gateway: formatIp(gateway === 'first' ? first : last),
      wasted: usable - r.hosts,
      usagePct,
      nearlyFull: r.kind === 'vlan' && usagePct > 90,
    };
    if (r.vlanId !== undefined) row.vlanId = r.vlanId;
    if (r.wire !== undefined) row.wire = r.wire;
    cursor += blockSize;
    return row;
  });
  return { rows, errors: [] };
}

const HEADERS = ['Nom', 'Hôtes demandés', 'Taille', 'Réseau/CIDR', 'Masque', '1re utilisable', 'Dernière utilisable', 'Broadcast', 'Perdues'];

/** Tableau texte aligné par des espaces (collable dans un rapport ou un wiki). */
export function vlsmTableText(rows: VlsmRow[]): string {
  const cells = [
    HEADERS,
    ...rows.map(r => [
      // Sur une ligne, accents composés : sinon les colonnes se décalent.
      r.label.normalize('NFC').replace(/\s+/g, ' '),
      String(r.hostsWanted),
      String(r.blockSize),
      `${r.network}/${r.prefix}`,
      r.mask,
      r.firstUsable,
      r.lastUsable,
      r.broadcast,
      String(r.wasted),
    ]),
  ];
  const widths = HEADERS.map((_, i) => Math.max(...cells.map(line => [...line[i]].length)));
  return cells
    .map(line => line.map((c, i) => c + ' '.repeat(widths[i] - [...c].length)).join('  ').trimEnd())
    .join('\n');
}
