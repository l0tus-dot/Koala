import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

const VERSION = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version;

/** Tests qui ont besoin d'un DOM (composants, localStorage). */
const TESTS_DOM = ['tests/ui/**/*.test.ts', 'tests/persistence/draft.test.ts'];

/**
 * Ajuste la CSP d'index.html (connect-src 'none', script-src 'self') selon la sortie :
 * - serveur de dev : connect-src 'self' pour le rechargement à chaud (WebSocket de Vite, même adresse) ;
 * - application construite : rien ne s'affiche avant que les paramètres (thème, taille) soient appliqués (blocking="render") ;
 * - fichier unique : le script est en ligne, donc 'unsafe-inline' ; pas d'icône Apple (aucun fichier à côté).
 */
function koalaCsp(single: boolean): Plugin {
  return {
    name: 'koala-csp',
    transformIndexHtml(html, ctx) {
      const politique = (remplacer: (csp: string) => string) =>
        html.replace(/(<meta http-equiv="Content-Security-Policy" content=")([^"]*)/, (_, debut: string, csp: string) => debut + remplacer(csp));
      if (ctx.server) return politique((csp) => csp.replace("connect-src 'none'", "connect-src 'self'"));
      html = html.replace('<script type="module"', '<script type="module" blocking="render"');
      if (single) {
        html = politique((csp) => csp.replace("script-src 'self';", "script-src 'self' 'unsafe-inline';"));
        return html.replace(/\s*<link rel="apple-touch-icon"[^>]*>/, '');
      }
      return html;
    },
  };
}

/** Sans vite-plugin-pwa (fichier unique, tests) : « virtual:pwa-register » n'enregistre rien, le bandeau de mise à jour reste caché. */
const sansServiceWorker: Plugin = {
  name: 'koala-sans-service-worker',
  resolveId: (id) => (id === 'virtual:pwa-register' ? '\0koala-pwa-register' : undefined),
  load: (id) => (id === '\0koala-pwa-register' ? 'export function registerSW() { return async () => {}; }' : undefined),
};

const scopes = new Map<string, string>();
/** Classe de portée des styles d'un composant : courte, car elle est écrite des milliers de fois ; « _ » : jamais le nom d’une classe de Koala. Deux fichiers ne peuvent pas partager la même. */
const cssHash = ({ hash, css, filename }: { hash: (x: string) => string; css: string; filename: string }): string => {
  const file = relative(import.meta.dirname, filename).replaceAll('\\', '/');
  const name = `_${hash(file + css).slice(0, 4)}`;
  const other = scopes.get(name) ?? file;
  if (other !== file) throw new Error(`Même classe de styles pour deux composants : ${file} et ${other}`);
  scopes.set(name, file);
  return name;
};

// `vite build` → dist/ (PWA installable) ; `vite build --mode single` → dist-single/index.html (fichier unique).
export default defineConfig(({ mode, command }) => {
  const single = mode === 'single';
  return {
    base: './',
    // Cache dédié possible (tests/no-network.test.ts), pour ne pas croiser un « npm run dev » lancé en même temps.
    cacheDir: process.env.KOALA_CACHE_DIR,
    // Version et date de construction (heure locale ; sv-SE : AAAA-MM-JJ), exportées par src/version.ts.
    define: {
      __APP_VERSION__: JSON.stringify(VERSION),
      __BUILD_DATE__: JSON.stringify(new Date().toLocaleDateString('sv-SE')),
    },
    plugins: [
      svelte(command === 'build' ? { compilerOptions: { cssHash } } : undefined),
      koalaCsp(single),
      ...(single
        ? [
            sansServiceWorker,
            viteSingleFile(),
            {
              name: 'favicon-inline',
              transformIndexHtml: (html: string) =>
                html.replace(
                  './favicon.svg',
                  'data:image/svg+xml,' + encodeURIComponent(readFileSync(new URL('./public/favicon.svg', import.meta.url), 'utf8').trim()),
                ),
            },
          ]
        : mode === 'test'
          ? [sansServiceWorker]
          : [
            VitePWA({
              // « prompt » : la nouvelle version attend le clic sur « Recharger » (src/ui/UpdateBanner.svelte).
              registerType: 'prompt',
              // Le service worker est enregistré par src/main.ts (virtual:pwa-register), pas par un script ajouté à la page.
              injectRegister: false,
              includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
              manifest: {
                id: './',
                name: 'Koala — Générateur de configurations Cisco',
                short_name: 'Koala',
                description: 'Générateur de configurations Cisco IOS commentées pour les TP de BTS SIO, utilisable hors ligne.',
                lang: 'fr',
                start_url: './',
                display: 'standalone',
                theme_color: '#2F5D50',
                background_color: '#ffffff',
                icons: [
                  { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
                  { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
                  { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
                ],
              },
            }),
          ]),
    ],
    // Fichier unique : tout le code est en ligne, le polyfill modulepreload (qui appelle fetch) n'a rien à précharger.
    build: single ? { outDir: 'dist-single', emptyOutDir: true, modulePreload: { polyfill: false } } : undefined,
    publicDir: single ? false : 'public',
    resolve: process.env.VITEST ? { conditions: ['browser'] } : undefined,
    // Le DOM simulé (jsdom) est lent à créer : on le réserve aux tests qui en ont besoin, les autres tournent sous Node.
    test: {
      // npm run test:coverage : part du code exécutée par les tests (rapport détaillé dans coverage/index.html).
      coverage: { provider: 'v8', include: ['src/**'], reporter: ['text-summary', 'json-summary', 'html'] },
      projects: [
        { extends: true, test: { name: 'dom', environment: 'jsdom', include: TESTS_DOM, setupFiles: ['tests/setup-dom.ts'] } },
        { extends: true, test: { name: 'node', environment: 'node', include: ['tests/**/*.test.ts'], exclude: TESTS_DOM } },
      ],
    },
  };
});
