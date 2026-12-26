import { describe, expect, it } from 'vitest';
import { parseProjectFile, serializeProject } from '../../src/persistence/file';
import type { Project } from '../../src/model/types';
import { trace } from '../../src/simulation/trace';
import type { End } from '../../src/simulation/types';
import { EXAMPLES } from '../../src/ui/examples';
import { wiresOf } from '../../src/ui/schema/wires';

/* Projets abîmés au hasard : le calcul répond toujours, et vite. */

const JUNK: unknown[] = ['', '0', '-1', '999.1.1.1/40', '10.0.0.0/0', '0.0.0.0', 'Gi0/0', 'Fa0/1-99999', null, NaN, 0, 4095, [], {}];
/** Tirage répétable (mulberry32) : un échec se rejoue avec le même numéro. */
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
function damage(p: Project, next: () => number): Project {
  const spots: [Record<string, unknown>, string][] = [];
  const visit = (x: unknown): void => {
    if (typeof x !== 'object' || x === null) return;
    for (const k of Object.keys(x)) { spots.push([x as Record<string, unknown>, k]); visit((x as Record<string, unknown>)[k]); }
  };
  visit(p.vlans); visit(p.devices); visit(p.hosts);
  for (let i = 0; i < 12; i++) {
    const [at, key] = spots[Math.floor(next() * spots.length)];
    at[key] = JUNK[Math.floor(next() * JUNK.length)];
  }
  return p;
}

describe.each(EXAMPLES.map((e) => [e.id, e] as const))('%s abîmé', (_, example) => {
  it('répond toujours', () => {
    let tried = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const next = random(seed);
      const text = JSON.stringify(damage(JSON.parse(serializeProject(example.open(), { includePasswords: false })) as Project, next));
      const read = parseProjectFile(text);
      if (!read.ok) continue;
      const p = read.project;
      const ends: End[] = [...(p.hosts ?? []).slice(0, 5).map((h): End => ({ kind: 'host', id: h.id })), { kind: 'internet' }];
      for (const from of ends) for (const to of ends) {
        const t = trace(p, wiresOf(p), { from, to, protocol: 'icmp', port: null });
        expect(['pass', 'blocked', 'unknown'], `tirage ${seed}`).toContain(t.verdict);
        tried++;
      }
    }
    expect(tried).toBeGreaterThan(200);
  }, 60_000);
});
