import { describe, expect, it } from 'vitest';
import { oneLine, pickBannerDelimiter, toDomainName, toIosText, toIosWord } from '../../src/generators/sanitize';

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

describe('toIosText (I4, M3)', () => {
  it('translittère en ASCII et garde espaces et ponctuation', () => {
    expect(toIosText('Accès réservé, œuvre : 3 € !')).toBe('Acces reserve, oeuvre : 3 !');
    expect(toIosText('« Salle » – l’été…')).toBe('" Salle " - l\'ete...');
  });
  it('retire « ? », les sauts de ligne et les espaces en trop', () => {
    expect(toIosText('  Qui ?\nToi ?  ')).toBe('Qui Toi');
  });
  it('toIosWord retire « ? » et ignore les espaces autour', () => {
    expect(toIosWord('  Salle ?  ', 32)).toBe('Salle_');
    expect(toIosWord(' Profs ', 32)).toBe('Profs');
  });
});
