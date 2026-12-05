import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const racine = process.cwd();

function fichiers(chemin: string): string[] {
  if (!statSync(chemin).isDirectory()) return [chemin];
  return readdirSync(chemin).flatMap((nom) => fichiers(join(chemin, nom)));
}

/** Lignes de code : on écarte seulement les lignes de commentaire qui mentionnent une licence. */
function lignesUtiles(f: string): string[] {
  let dansCommentaire = false;
  return readFileSync(f, 'utf8')
    .split(/\r?\n/)
    .filter((l) => {
      const t = l.trim();
      const estCommentaire =
        dansCommentaire || /^(\/\/|\/\*|\*|<!--)/.test(t) || (/^<!--.*-->$/.test(t));
      if (/^(\/\*|<!--)/.test(t) && !/(\*\/|-->)\s*$/.test(t)) dansCommentaire = true;
      if (/(\*\/|-->)\s*$/.test(t)) dansCommentaire = false;
      return !(estCommentaire && /licen[sc]e/i.test(l));
    });
}

const interdits: [string, RegExp][] = [
  ['fetch(', /\bfetch\s*\(/],
  ['XMLHttpRequest', /XMLHttpRequest/],
  ['sendBeacon', /sendBeacon/],
  ['new WebSocket', /new\s+WebSocket/],
  ['EventSource', /EventSource/],
  ['https://', /https:\/\//],
  ['http:// (hors w3.org)', /http:\/\/(?!www\.w3\.org\/)/],
  ['URL distante protocole-relatif', /["'(]\/\/[a-z0-9]/i],
];

describe('aucun appel réseau dans le code livré', () => {
  const cibles = [...fichiers(join(racine, 'src')), join(racine, 'index.html')];

  it('analyse au moins un fichier', () => {
    expect(cibles.length).toBeGreaterThan(1);
  });

  for (const [libelle, motif] of interdits) {
    it(`ne contient pas « ${libelle} »`, () => {
      const fautifs = cibles.filter((f) => lignesUtiles(f).some((l) => motif.test(l)));
      expect(fautifs).toEqual([]);
    });
  }

});

/**
 * Fichier unique construit à neuf pour le test (dossier temporaire, jamais dist-single/) :
 * le contrôle porte sur le code actuel, pas sur une ancienne construction.
 */
describe('fichier HTML unique, construit à neuf', () => {
  let dossier = '';
  let html = '';

  beforeAll(() => {
    dossier = mkdtempSync(join(tmpdir(), 'koala-single-'));
    const env = { ...process.env };
    delete env.VITEST;
    delete env.NODE_ENV;
    execFileSync(process.execPath, [join(racine, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--mode', 'single',
      '--outDir', dossier, '--emptyOutDir', '--logLevel', 'error'], { cwd: racine, env, stdio: 'pipe' });
    html = readFileSync(join(dossier, 'index.html'), 'utf8');
  }, 120_000);

  afterAll(() => {
    if (dossier) rmSync(dossier, { recursive: true, force: true });
  });

  it('est construit et contient l’application', () => {
    expect(html).toMatch(/<script[^>]*>[\s\S]{1000,}<\/script>/i);
  });

  it('ne référence aucun fichier ni URL externe', () => {
    expect(html).not.toMatch(/<script[^>]*\ssrc=/i);
    expect(html).not.toMatch(/<link[^>]*\shref=["'](?!data:)/i);
  });

  it("n'ouvre ni WebSocket ni EventSource, et n'envoie rien", () => {
    expect(html).not.toMatch(/new\s+WebSocket|new\s+EventSource/);
    expect(html).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon/);
  });
});
