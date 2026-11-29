import { describe, expect, it } from 'vitest';
import { oneLine, pickBannerDelimiter, toDomainName, toIosWord } from '../../src/generators/sanitize';

describe('sanitize', () => {
  it('oneLine et toDomainName', () => {
    expect(oneLine('a\r\nb\n')).toBe('ab');
    expect(toDomainName('lab local!.fr_x-1')).toBe('lablocal.frx-1');
  });

  it('toIosWord', () => {
    expect(toIosWord('Salle profs', 32)).toBe('Salle_profs');
    expect(toIosWord('Élèves', 32)).toBe('Eleves');
    expect(toIosWord('a#b c!', 32)).toBe('ab_c');
    expect(toIosWord('x'.repeat(40), 32)).toHaveLength(32);
    expect(toIosWord('', 32)).toBe('');
    expect(toIosWord('Œuvre Æon straße', 32)).toBe('OEuvre_AEon_strasse');
  });
  it('pickBannerDelimiter', () => {
    expect(pickBannerDelimiter('Accès réservé')).toBe('#');
    expect(pickBannerDelimiter('Salle #3')).not.toBe('#');
    expect(pickBannerDelimiter('#^$%~')).toBe('@');
  });
});
