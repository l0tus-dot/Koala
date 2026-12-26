import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseIp } from '../../src/addressing/ip';
import type { Host, Project } from '../../src/model/types';
import { trace } from '../../src/simulation/trace';
import type { End, Trace } from '../../src/simulation/types';
import { EXAMPLES } from '../../src/ui/examples';
import { wiresOf } from '../../src/ui/schema/wires';
import * as agences from './expected/agences';
import * as boulangerie from './expected/boulangerie';
import * as hotel from './expected/hotel';
import * as lycee from './expected/lycee';
import * as mediatheque from './expected/mediatheque';
import { references } from './expected/references';
import * as transporteur from './expected/transporteur';
import type { Expected } from './expected/types';

/** Adresse d'Internet quelconque, hors du projet : départ des lignes « vu de l'extérieur ». */
const OUTSIDE = ['198.51.100.10', '8.8.8.8'];

const hostNamed = (p: Project, name: string): Host | undefined => p.hosts?.find((h) => h.name === name);
function endOf(p: Project, name: string, from: boolean): End {
  const h = hostNamed(p, name);
  if (h) return { kind: 'host', id: h.id };
  if (from && OUTSIDE.includes(name)) return { kind: 'internet' };
  const ip = parseIp(name);
  if (ip === null) throw new Error(`machine inconnue : ${name}`);
  return { kind: 'ip', ip };
}
const run = (p: Project, e: Expected): Trace =>
  trace(p, wiresOf(p), { from: endOf(p, e.from, true), to: endOf(p, e.to, false), protocol: e.protocol, port: e.port });
const nameOf = (p: Project, id: string | null): string | null => p.devices.find((d) => d.id === id)?.hostname ?? null;

/** Ce que l'attendu affirme, et rien de plus. */
function seen(p: Project, e: Expected, t: Trace) {
  const stop = t.verdict === 'blocked' ? t.stop : undefined;
  return {
    verdict: t.verdict,
    ...(e.leaves && { leaves: t.verdict === 'pass' && t.leaves }),
    ...(e.kind && { kind: stop?.kind }), ...(e.way && { way: stop?.way }), ...(e.at && { at: nameOf(p, stop?.at ?? null) }),
  };
}
const wanted = ({ verdict, leaves, kind, way, at }: Expected) =>
  ({ verdict, ...(leaves && { leaves }), ...(kind && { kind }), ...(way && { way }), ...(at && { at }) });
const title = (e: Expected) => `${e.from} → ${e.to} ${e.protocol}${e.port === null ? '' : ` ${e.port}`}`;

describe.each(Object.entries({
  hotel: hotel.expected, lycee: lycee.expected, mediatheque: mediatheque.expected, boulangerie: boulangerie.expected,
  agences: agences.expected, transporteur: [...transporteur.expected, ...transporteur.fromOutside],
}))('exemple %s', (id, list) => {
  const p = EXAMPLES.find((x) => x.id === id)!.open();
  it.each(list.map((e) => [title(e), e] as const))('%s', (_, e) => {
    const t = run(p, e);
    expect(seen(p, e, t), JSON.stringify(t)).toEqual(wanted(e));
  });
});

// Un essai part d'un switch (PT-CHECK.md:440) : Koala ne fait partir un test que d'une machine.
const tried = references.map((r) => ({ ...r, real: r.real.filter((e) => r.hosts.some((h) => h.name === e.from)) })).filter((r) => r.real.length > 0);
describe.each(tried)('essais réels de Packet Tracer : $project', ({ project, hosts, real }) => {
  const raw = JSON.parse(readFileSync(new URL(`../reference/${project}`, import.meta.url), 'utf8')) as Project;
  const p: Project = { ...raw, hosts: [...(raw.hosts ?? []), ...hosts] };
  it.each(real.map((e) => [`l. ${e.line} ${title(e)}`, e] as const))('%s', (_, e) => {
    const t = run(p, e);
    expect(seen(p, e, t), JSON.stringify(t)).toEqual(wanted(e));
  });
});

describe('câble coupé chez le transporteur', () => {
  const p = EXAMPLES.find((x) => x.id === 'transporteur')!.open();
  const idOf = (name: string) => p.devices.find((d) => d.hostname === name)!.id;
  it.each(transporteur.cuts.map((c) => [c.cable.join(' '), c] as const))('%s', (_, c) => {
    const [a, , b] = c.cable;
    const kept = wiresOf(p).filter((w) => !([w.a.id, w.b.id].includes(idOf(a)) && [w.a.id, w.b.id].includes(idOf(b))));
    const ping = (from: string, to: End) => trace(p, kept, { from: endOf(p, from, true), to, protocol: 'icmp', port: null });
    for (const [x, y] of c.lost) {
      expect(ping(x, endOf(p, y, false)).verdict, `${x} → ${y}`).toBe('blocked');
      expect(ping(y, endOf(p, x, false)).verdict, `${y} → ${x}`).toBe('blocked');
    }
    for (const { pair: [x, y], path } of c.rerouted) {
      const t = ping(x, endOf(p, y, false));
      expect(t.verdict, `${x} → ${y}`).toBe('pass');
      const routed = t.out.map((s) => nameOf(p, s.at)).filter((n) => n && path.includes(n));
      expect(routed, `${x} → ${y}`).toEqual(path);
    }
    for (const { from, at } of c.exitLost) {
      const t = ping(from, { kind: 'internet' });
      expect(t.verdict === 'blocked' && nameOf(p, t.stop.at), `${from} → Internet`).toBe(at);
    }
  });
});
