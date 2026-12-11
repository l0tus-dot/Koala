import { describe, expect, it } from 'vitest';
import { renderConfig } from '../../src/generators/render';
import type { Block, BlockId } from '../../src/generators/types';

const b = (id: BlockId, lines: string[], mode: 'config' | 'exec' = 'config'): Block =>
  ({ id, title: 'T ' + id, explanation: 'Explication ' + id, lines, mode });

describe('renderConfig', () => {
  it('sans commentaires : aucune ligne "!"', () => {
    expect(renderConfig([b('base', ['hostname SW1']), b('save', ['write memory'], 'exec')], { comments: false }))
      .toBe('enable\nconfigure terminal\nhostname SW1\nend\nwrite memory\n');
  });
  it('avec commentaires : titre et explication en lignes "!"', () => {
    const out = renderConfig([b('base', ['hostname SW1'])], { comments: true });
    expect(out).toContain('! === T base ===\n! Explication base\nhostname SW1\n!');
    expect(out.split('\n').filter((l) => l && !l.startsWith('!')).slice(0, 2)).toEqual(['enable', 'configure terminal']);
  });
  it('sans bloc de configuration : ni configure terminal ni end vides', () => {
    expect(renderConfig([b('save', ['write memory'], 'exec')], { comments: false })).toBe('enable\nwrite memory\n');
    expect(renderConfig([], { comments: false })).toBe('enable\n');
  });
  it('les blocs vides ne sont pas écrits', () => {
    expect(renderConfig([b('vlans', [])], { comments: true })).not.toContain('T vlans');
  });
  it("découpe l'explication à 76 caractères", () => {
    const long = { ...b('base', ['x']), explanation: 'mot '.repeat(60) };
    const lines = renderConfig([long], { comments: true }).split('\n').filter((l) => l.startsWith('! ') && !l.startsWith('! ==='));
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((l) => l.length - 2 <= 76)).toBe(true);
  });
  it('ne coupe pas une expression entre guillemets de 40 caractères au plus', () => {
    const quoted = '« transport input ssh »';
    for (let pad = 40; pad < 80; pad++) {
      const block = { ...b('base', ['x']), explanation: 'a'.repeat(pad) + ' ' + quoted + ' fin' };
      const text = renderConfig([block], { comments: true });
      expect(text).toContain(quoted);
    }
  });
  it('une expression entre guillemets de plus de 40 caractères peut être coupée', () => {
    const quoted = '« ' + 'mot '.repeat(15) + '»';
    const block = { ...b('base', ['x']), explanation: 'a'.repeat(60) + ' ' + quoted };
    const lines = renderConfig([block], { comments: true }).split('\n').filter((l) => l.startsWith('! ') && !l.startsWith('! ==='));
    expect(lines.every((l) => l.length - 2 <= 76)).toBe(true);
  });
  it('les blocs exec viennent après end même placés avant', () => {
    expect(renderConfig([b('save', ['write memory'], 'exec'), b('base', ['hostname A'])], { comments: false }))
      .toBe('enable\nconfigure terminal\nhostname A\nend\nwrite memory\n');
  });
});
