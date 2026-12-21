import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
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
 * Les deux sorties sont construites à neuf pour le test, dans un dossier temporaire (jamais dist/ ni dist-single/) :
 * le contrôle porte sur le code actuel, pas sur une ancienne construction.
 * Pour ne pas gêner un « npm run dev » ou un « npm run build » lancé en même temps, chaque construction a son
 * propre dossier de sortie et son propre cache Vite (KOALA_CACHE_DIR), et la config est chargée sans fichier
 * temporaire dans node_modules (--configLoader native).
 */
const temporaire = mkdtempSync(join(tmpdir(), 'koala-build-'));
async function lancerConstruction(mode: 'pwa' | 'single'): Promise<string> {
  const sortie = join(temporaire, mode);
  const env: NodeJS.ProcessEnv = { ...process.env, KOALA_CACHE_DIR: join(temporaire, `cache-${mode}`) };
  delete env.VITEST;
  delete env.NODE_ENV;
  await promisify(execFile)(process.execPath, [join(racine, 'node_modules', 'vite', 'bin', 'vite.js'), 'build',
    ...(mode === 'single' ? ['--mode', 'single'] : []), '--configLoader', 'native',
    '--outDir', sortie, '--emptyOutDir', '--logLevel', 'error'], { cwd: racine, env });
  return sortie;
}
/** Les deux constructions partent en même temps, chacune dans son dossier : la suite attend la plus longue, pas leur somme. */
const constructions = { single: lancerConstruction('single'), pwa: lancerConstruction('pwa') };
// Évite un avertissement « rejet non traité » : l'erreur éventuelle est remontée par le beforeAll qui attend la construction.
for (const c of Object.values(constructions)) c.catch(() => {});
const construire = (mode: 'pwa' | 'single') => constructions[mode];
afterAll(async () => {
  await Promise.allSettled(Object.values(constructions));
  if (temporaire) rmSync(temporaire, { recursive: true, force: true });
});

/** Politique de sécurité (CSP) de la page, lue dans la balise meta, sous forme { directive: valeurs }. */
function csp(html: string): Record<string, string[]> {
  const contenu = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1] ?? '';
  return Object.fromEntries(contenu.split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([nom, ...v]) => [nom, v]));
}

/** Adresses http(s) tolérées dans le code construit : des textes (espaces de noms, liens des messages d'erreur), jamais des requêtes. */
/** Svelte Flow (schéma) : liens d'aide de ses messages d'erreur, et sa mention, un lien que seul un clic ouvre. Rien n'est chargé. */
const adressesAutorisees = [/^http:\/\/www\.w3\.org\//, /^https:\/\/svelte\.dev\/e\//, /^https:\/\/bit\.ly\/wb-precache$/, /^https:\/\/(svelteflow|\$\{\w+\}flow)\.dev(\/(error#\d+)?|\?utm_source=attribution)$/];

describe('fichier HTML unique, construit à neuf', () => {
  let html = '';

  beforeAll(async () => {
    html = readFileSync(join(await construire('single'), 'index.html'), 'utf8');
  }, 120_000);

  it('est construit et contient l’application', () => {
    expect(html).toMatch(/<script[^>]*>[\s\S]{1000,}<\/script>/i);
    // Rien ne s'affiche avant les paramètres (thème, taille du texte) : pas d'éclair de l'ancien style.
    expect(html).toMatch(/<script type="module" blocking="render"/);
  });

  it('ne référence aucun fichier ni URL externe', () => {
    expect(html).not.toMatch(/<script[^>]*\ssrc=/i);
    expect(html).not.toMatch(/<link[^>]*\shref=["'](?!data:)/i);
  });

  it("n'ouvre ni WebSocket ni EventSource, et n'envoie rien", () => {
    expect(html).not.toMatch(/new\s+WebSocket|new\s+EventSource/);
    expect(html).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon/);
  });

  it('interdit tout réseau par sa CSP, en autorisant le script en ligne', () => {
    const politique = csp(html);
    expect(politique['connect-src']).toEqual(["'none'"]);
    expect(politique['default-src']).toEqual(["'self'"]);
    expect(politique['script-src']).toEqual(["'self'", "'unsafe-inline'"]);
  });

  it("n'enregistre pas de service worker (pas de mise à jour à proposer)", () => {
    expect(html).not.toMatch(/serviceWorker\.register|sw\.js/);
  });
});

describe('PWA (dist/), construite à neuf', () => {
  let dossier = '';
  let html = '';
  let sw = '';
  let manifeste: { id?: string; description?: string; icons: { src: string; sizes: string; purpose?: string }[] };

  beforeAll(async () => {
    dossier = await construire('pwa');
    html = readFileSync(join(dossier, 'index.html'), 'utf8');
    sw = readFileSync(join(dossier, 'sw.js'), 'utf8');
    manifeste = JSON.parse(readFileSync(join(dossier, 'manifest.webmanifest'), 'utf8'));
  }, 120_000);

  const construits = () => fichiers(dossier).map((f) => relative(dossier, f).replace(/\\/g, '/'));
  const appleTouchIcon = () => html.match(/<link rel="apple-touch-icon" href="\.\/([^"]+)"/)?.[1];

  it('ne contient aucune adresse http(s) externe hors de la liste autorisée', () => {
    const textes = construits().filter((f) => /\.(html|js|css|json|webmanifest|svg)$/.test(f));
    const fautives = textes.flatMap((f) => [...readFileSync(join(dossier, f), 'utf8').matchAll(/https?:\/\/[^\s"'`)<>]+/g)]
      .map((m) => m[0]).filter((a) => !adressesAutorisees.some((motif) => motif.test(a))).map((a) => `${f} : ${a}`));
    expect(fautives).toEqual([]);
  });

  it('interdit tout réseau par sa CSP, sans script en ligne', () => {
    const politique = csp(html);
    expect(politique['connect-src']).toEqual(["'none'"]);
    expect(politique['default-src']).toEqual(["'self'"]);
    expect(politique['script-src']).toEqual(["'self'"]);
    expect(html).not.toMatch(/<script(?![^>]*\ssrc=)[^>]*>\s*\S/i);
  });

  it('a un manifeste relié à la page, avec id, description et icônes « any » et « maskable » séparées', () => {
    expect(html).toMatch(/<link rel="manifest" href="\.\/manifest\.webmanifest">/);
    expect(manifeste.id).toBeTruthy();
    expect(manifeste.description).toMatch(/Cisco/);
    const usages = manifeste.icons.map((i) => i.purpose ?? 'any');
    expect(usages).toContain('any');
    expect(usages).toContain('maskable');
    for (const icone of manifeste.icons) expect(existsSync(join(dossier, icone.src)), icone.src).toBe(true);
  });

  it('a une icône apple-touch-icon', () => {
    expect(appleTouchIcon()).toBeTruthy();
    expect(existsSync(join(dossier, appleTouchIcon()!))).toBe(true);
  });

  it('met en cache index.html, le JS, le CSS et les icônes pour fonctionner hors ligne', () => {
    const enCache = new Set([...sw.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]));
    const attendus = [
      'index.html',
      ...construits().filter((f) => /^assets\/.+\.(js|css)$/.test(f)),
      ...manifeste.icons.map((i) => i.src),
      'favicon.svg',
      appleTouchIcon() ?? 'apple-touch-icon absente',
    ];
    expect(attendus.filter((f) => f.endsWith('.js')).length).toBeGreaterThan(0);
    expect(attendus.filter((f) => f.endsWith('.css')).length).toBeGreaterThan(0);
    expect(attendus.filter((f) => !enCache.has(f))).toEqual([]);
  });

  it('enregistre le service worker depuis le code de l’application (bandeau de mise à jour)', () => {
    expect(construits()).not.toContain('registerSW.js');
    const js = construits().filter((f) => /^assets\/.+\.js$/.test(f)).map((f) => readFileSync(join(dossier, f), 'utf8')).join('\n');
    expect(js).toContain('sw.js');
  });
});
