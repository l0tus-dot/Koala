import { describe, expect, it } from 'vitest';
import { pickBannerDelimiter, toDomainName, toIosText, toIosWord, toSecret, toShortText } from '../../src/generators/sanitize';

describe('sanitize', () => {
  it('toSecret et toDomainName', () => {
    expect(toSecret('a\r\nb\n\t\u0007\u007f\u0085c d')).toBe('abc d');
    expect(['', '  ', ' \t', '\u0007'].map(toSecret)).toEqual(['', '', '', '']);
    expect(toDomainName('lycée.œuvre.fr')).toBe('lycee.oeuvre.fr');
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

describe('toShortText', () => {
  it('coupe à 200 caractères écrits, sans espace final', () => {
    expect(toShortText('é'.repeat(250))).toBe('e'.repeat(200));
    expect(toShortText('a'.repeat(199) + ' bcd')).toBe('a'.repeat(199));
    expect(toShortText('œ'.repeat(120))).toHaveLength(200);
    expect(toShortText('court')).toBe('court');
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

describe('toSecret (audit)', () => {
  it('retire les espaces de tête et de fin', () => {
    expect(toSecret('  abc d  ')).toBe('abc d');
  });
  it('retire les caractères de format, séparateurs de ligne et de paragraphe', () => {
    expect(toSecret('a​b‎c﻿d e f­g')).toBe('abcdefg');
    expect(toSecret('​  ')).toBe('');
  });
});
