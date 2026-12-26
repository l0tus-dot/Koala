import type { NetTest, Project, TestEnd } from '../../model/types';
import { command, flowOf, outcome, type Outcome } from '../../simulation/plan';
import type { Trace } from '../../simulation/types';
import { deviceName, hostName } from '../devices';
import { switchedOff, traceGone, without, type Gone } from '../schema/analysis';
import { endName, wiresOf } from '../schema/wires';

/* Ce que l'onglet « Tests » montre : le plan de l'étudiant comparé au calcul, avec ou sans panne. Rien n'est enregistré. */

type Ask = (t: NetTest) => Trace | null;

/** Trajets de ce projet (copie qui ne change plus), calculés à la demande et gardés. before : les mêmes sans la panne. */
export function tracer(p: Project, gone: Gone | null = null, before?: Ask): Ask {
  const all = wiresOf(p);
  // Un seul tableau pour tous les tests : c'est la clé de la mémoire du moteur.
  const cables = gone ? without(all, gone) : all;
  const off = gone && 'device' in gone ? gone.device : null;
  const net = off === null ? p : switchedOff(p, off);
  const known = new Map<string, Trace>();
  return (t) => {
    const flow = flowOf(p, t);
    if (!flow) return null;
    const key = JSON.stringify(flow);
    let found = known.get(key);
    if (!found) {
      found = traceGone(net, cables, flow, off, () => before?.(t) ?? null);
      known.set(key, found);
    }
    return found;
  };
}

/** Deux copies du projet qui donnent les mêmes trajets : seuls le nom, les zones ou les tests ont changé. */
export function sameNetwork(a: Project, b: Project): boolean {
  const list = (x: readonly unknown[] = [], y: readonly unknown[] = []) => x.length === y.length && x.every((v, i) => v === y[i]);
  return a.mode === b.mode && a.vlans === b.vlans && list(a.devices, b.devices) && list(a.hosts, b.hosts);
}

export const EXPECT: Record<NetTest['expect'], string> = { pass: 'doit passer', block: 'doit être bloqué', '': 'à choisir' };
export const MARKS: Record<Outcome['state'], { sign: string; word: string }> = {
  ok: { sign: '✓', word: 'conforme' },
  ko: { sign: '✗', word: 'non conforme' },
  fault: { sign: '✗', word: 'non conforme' },
  unknown: { sign: '?', word: 'impossible à dire' },
  todo: { sign: '…', word: 'à compléter' },
};

export type Line = { test: NetTest; n: number; from: string; to: string; service: string; state: Outcome['state']; detail: string; changed: boolean };

export function lineOf(p: Project, test: NetTest, i: number, now: Ask, before: Ask): Line {
  const t = now(test);
  const out = outcome(test, t);
  const was = now === before ? out : outcome(test, before(test));
  return {
    test, n: i + 1, from: endLabel(p, test.from), to: endLabel(p, test.to), service: serviceLabel(test), state: out.state,
    detail: out.state === 'todo' ? '' : t?.verdict === 'unknown' ? t.why : out.text.replace(/^prévu : /, ''),
    changed: was.state !== out.state || was.text !== out.text,
  };
}

export function endLabel(p: Project, e: TestEnd): string {
  if (e.kind === 'internet') return 'Internet';
  if (e.kind === 'ip') return e.ip.trim() || 'adresse à compléter';
  const h = p.hosts?.find((x) => x.id === e.id);
  return h ? hostName(h) : `${hostName(e)} (supprimée)`;
}

export const SERVICES = [
  { key: 'ping', label: 'ping', protocol: 'icmp', port: null },
  { key: 'web', label: 'web (80)', protocol: 'tcp', port: 80 },
  { key: 'https', label: 'web sécurisé (443)', protocol: 'tcp', port: 443 },
  { key: 'ssh', label: 'SSH (22)', protocol: 'tcp', port: 22 },
  { key: 'tcp', label: 'autre port TCP', protocol: 'tcp', port: null },
  { key: 'udp', label: 'autre port UDP', protocol: 'udp', port: null },
] as const;
/** Service de la liste ; un port qui n'y est pas : « autre port ». */
export const serviceOf = (t: Pick<NetTest, 'protocol' | 'port'>) =>
  SERVICES.find((s) => s.protocol === t.protocol && (s.port === t.port || s.key === 'tcp' || s.key === 'udp'))!;
export function serviceLabel(t: Pick<NetTest, 'protocol' | 'port'>): string {
  const s = serviceOf(t);
  return s.key === 'tcp' || s.key === 'udp' ? `${s.key.toUpperCase()} ${t.port ?? 'à compléter'}` : s.label;
}

/** Pannes qu'on peut supposer, dans l'ordre du projet. value : ce que porte la liste. */
export const outages = (p: Project): { wires: { value: string; label: string }[]; devices: { value: string; label: string }[] } => ({
  wires: wiresOf(p).map((w) => ({ value: `w ${w.id}`, label: `câble ${endName(p, w.a)} – ${endName(p, w.b)} coupé` })),
  devices: p.devices.map((d) => ({ value: `d ${d.id}`, label: `${deviceName(d)} éteint` })),
});

export const verdictText = (l: Line): string => MARKS[l.state].word + (l.detail ? `, ${l.detail}` : '');

/** « 5 tests prévus conformes sur 6 ». */
export function summary(lines: Line[]): string {
  const ok = lines.filter((l) => l.state === 'ok').length;
  return `${ok || 'Aucun'} ${ok > 1 ? 'tests prévus conformes' : 'test prévu conforme'} sur ${lines.length}`;
}

export const REPORT_HEAD = ['N°', 'De', 'Vers', 'Service', 'Attendu', 'Prévu', 'Commande à taper', 'Obtenu'];
export const reportCells = (p: Project, l: Line): string[] =>
  [String(l.n), l.from, l.to, l.service, EXPECT[l.test.expect], verdictText(l), command(p, l.test), ''];
export const REMINDERS = [
  'Passerelle : elle est bien tapée sur chaque PC à adresse fixe.',
  'Pare-feu Windows : il peut refuser un ping que le réseau laisse passer.',
  'Serveurs : le service testé (web, SSH…) est bien allumé.',
  'Premier ping : il peut se perdre (ARP), recommence avant de conclure.',
  'Câbles : ils sont vraiment branchés sur les ports du schéma.',
];
export const CALCULATED = 'C’est un calcul sur ta configuration, à vérifier dans Packet Tracer.';

/** Texte venu d'un fichier : une seule ligne, et jamais une formule une fois collé dans un tableur. */
const cell = (text: string): string => text.replace(/[\s\p{C}]+/gu, ' ').trim().replace(/^[=+\-@]/, "'$&");

/** Tabulations : le tableau se colle dans un tableur ou un traitement de texte. */
export function reportText(name: string, date: string, outage: string, lines: Line[], p: Project): string {
  const row = (cells: string[]) => cells.map(cell).join('\t');
  return [`Plan de tests : ${cell(name)}`, date, ...(outage ? [`Panne supposée : ${cell(outage)}`] : []), `${summary(lines)}. ${CALCULATED}`, '',
    row(REPORT_HEAD), ...lines.map((l) => row(reportCells(p, l))), '', 'À vérifier avant de conclure :', ...REMINDERS.map((r) => `- ${r}`)].join('\n');
}
