import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

const VERSION = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version;

/** Tests qui ont besoin d'un DOM (composants, localStorage). */
const TESTS_DOM = ['tests/ui/**/*.test.ts', 'tests/persistence/draft.test.ts'];

// `vite build` → dist/ (PWA installable) ; `vite build --mode single` → dist-single/index.html (fichier unique).
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
    // Version et date de construction, exportées par src/version.ts.
    define: {
      __APP_VERSION__: JSON.stringify(VERSION),
      __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
    },
    plugins: [
      svelte(),
      ...(single
        ? [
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
          ? []
          : [
            VitePWA({
              registerType: 'autoUpdate',
              includeAssets: ['favicon.svg'],
              manifest: {
                name: 'Koala — Générateur de configurations Cisco',
                short_name: 'Koala',
                lang: 'fr',
                start_url: './',
                display: 'standalone',
                theme_color: '#1d4ed8',
                background_color: '#ffffff',
                icons: [
                  { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
                  { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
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
      projects: [
        { extends: true, test: { name: 'dom', environment: 'jsdom', include: TESTS_DOM } },
        { extends: true, test: { name: 'node', environment: 'node', include: ['tests/**/*.test.ts'], exclude: TESTS_DOM } },
      ],
    },
  };
});
