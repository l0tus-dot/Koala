import { describe, expect, it } from 'vitest';
import { run } from '../../../src/ui/schema/cable';
import { normalizePortSpec } from '../../../src/catalog/ports';

describe('relecture : calculs qui ne doivent jamais casser', () => {
  it('deux équipements au même endroit : des nombres, pas NaN', () => {
    const r = run({ x: 100, y: 100 }, { x: 100, y: 100 }, 0, 1);
    expect(JSON.stringify(r)).not.toMatch(/null|NaN/);
    expect(Number.isFinite(r.mid.x) && Number.isFinite(r.mid.y)).toBe(true);
  });

  it('port saisi avec des milliers d’espaces : remis en forme sans figer la page', () => {
    const t = performance.now();
    expect(normalizePortSpec('a' + ' '.repeat(80000) + 'x')).toBe('a' + ' '.repeat(80000) + 'x');
    expect(normalizePortSpec(' fa0/1  -   10 ')).toBe('Fa0/1-10');
    expect(normalizePortSpec('Gi0/1 - - 2')).toBe('Gi0/1--2');
    expect(performance.now() - t).toBeLessThan(200);
  });
});
