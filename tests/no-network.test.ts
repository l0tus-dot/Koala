import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const racine = process.cwd();

function fichiers(chemin: string): string[] {
  if (!statSync(chemin).isDirectory()) return [chemin];
  return readdirSync(chemin).flatMap((nom) => fichiers(join(chemin, nom)));
}

const interdits: [string, RegExp][] = [
  ['fetch(', /\bfetch\s*\(/],
  ['XMLHttpRequest', /XMLHttpRequest/],
  ['sendBeacon', /sendBeacon/],
  ['new WebSocket', /new\s+WebSocket/],
  ['https://', /https:\/\//],
  ['http:// (hors w3.org)', /http:\/\/(?!www\.w3\.org\/)/],
];

describe('aucun appel réseau dans le code livré', () => {
  const cibles = [...fichiers(join(racine, 'src')), join(racine, 'index.html')];

  it('analyse au moins un fichier', () => {
    expect(cibles.length).toBeGreaterThan(1);
  });

  for (const [libelle, motif] of interdits) {
    it(`ne contient pas « ${libelle} »`, () => {
      const fautifs = cibles.filter((f) => {
        const lignes = readFileSync(f, 'utf8')
          .split(/\r?\n/)
          .filter((l) => !/licen[sc]e/i.test(l));
        return lignes.some((l) => motif.test(l));
      });
      expect(fautifs).toEqual([]);
    });
  }
});
