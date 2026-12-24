import { getModel } from './models';

const PORT_RE = /^(Fa|Gi)((?:\d+\/)+)(\d+)(?:-(\d+))?$/;
const MAX_PORTS = 1000;
const FULL: Record<string, string> = { Fa: 'FastEthernet', Gi: 'GigabitEthernet' };

/**
 * Saisie de ports remise en forme : espaces de bord et autour du tiret retirés, type en casse canonique
 * (« fa0/1 - 10 » → « Fa0/1-10 », « GI 0/1 » → « Gi0/1 »).
 */
export function normalizePortSpec(spec: string): string {
  // Découpe au tiret plutôt que /\s*-\s*/ : sur des milliers d'espaces, cette expression mettait des secondes.
  return spec.trim().split('-').map((part, i, all) => (i === 0 ? part.trimEnd() : i === all.length - 1 ? part.trimStart() : part.trim())).join('-')
    .replace(/^(fa|gi)\s*/i, (t) => `${t[0].toUpperCase()}${t[1].toLowerCase()}`);
}

export function expandPortSpec(raw: string): string[] | null {
  const spec = normalizePortSpec(raw);
  const m = PORT_RE.exec(spec);
  if (!m) return null;
  const [, type, path, first, last] = m;
  const from = Number(first);
  const to = last === undefined ? from : Number(last);
  if (to < from || to - from >= MAX_PORTS) return null;
  return Array.from({ length: to - from + 1 }, (_, i) => `${type}${path}${from + i}`);
}

export function fullIfaceName(short: string): string {
  const m = /^(Fa|Gi)(\d.*)$/.exec(short);
  return m ? FULL[m[1]] + m[2] : short;
}

export function rangeCommand(raw: string): string {
  const spec = normalizePortSpec(raw);
  const m = PORT_RE.exec(spec);
  if (!m || !expandPortSpec(spec)) return `interface ${spec}`;
  const [, type, path, first, last] = m;
  const name = `${FULL[type]}${path}${Number(first)}`;
  return last === undefined || Number(last) === Number(first) ? `interface ${name}` : `interface range ${name} - ${Number(last)}`;
}

export function groupContiguous(ifaces: string[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < ifaces.length) {
    const start = PORT_RE.exec(ifaces[i]);
    if (!start || start[4] !== undefined) { out.push(ifaces[i]); i++; continue; }
    let end = i;
    while (end + 1 < ifaces.length) {
      const next = PORT_RE.exec(ifaces[end + 1]);
      const cur = PORT_RE.exec(ifaces[end])!;
      if (!next || next[4] !== undefined || next[1] !== start[1] || next[2] !== start[2]
        || Number(next[3]) !== Number(cur[3]) + 1) break;
      end++;
    }
    out.push(end === i ? ifaces[i] : `${ifaces[i]}-${PORT_RE.exec(ifaces[end])![3]}`);
    i = end + 1;
  }
  return out;
}

/** Ports développés d'une saisie, ou null si illisible ou (modèle connu) si un port n'existe pas sur ce modèle. */
export function modelPorts(modelKey: string, spec: string): readonly string[] | null {
  // Appelée des milliers de fois par la validation des câbles : même saisie, même réponse.
  let known = byModel.get(modelKey);
  if (!known) byModel.set(modelKey, known = new Map());
  const before = known.get(spec);
  if (before !== undefined) return before;
  if (known.size > 20_000) known.clear();
  if (byModel.size > 100) byModel.clear();
  const out = readPorts(modelKey, spec);
  known.set(spec, out && Object.freeze(out));
  return out;
}
/** Modèle → saisie → ports. */
const byModel = new Map<string, Map<string, readonly string[] | null>>();

function readPorts(modelKey: string, spec: string): string[] | null {
  const ports = expandPortSpec(spec);
  if (!ports) return null;
  const model = getModel(modelKey);
  return !model || ports.every((p) => model.interfaces.includes(p)) ? ports : null;
}
