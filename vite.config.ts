import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build` → dist/ (PWA installable) ; `vite build --mode single` → dist-single/index.html (fichier unique).
export default defineConfig(({ mode }) => {
  const single = mode === 'single';
  return {
    base: './',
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
                  'data:image/svg+xml,' + encodeURIComponent(readFileSync('public/favicon.svg', 'utf8').trim()),
                ),
            },
          ]
        : [
            VitePWA({
              registerType: 'autoUpdate',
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
                ],
              },
            }),
          ]),
    ],
    build: single ? { outDir: 'dist-single', emptyOutDir: true } : undefined,
    publicDir: single ? false : 'public',
    resolve: process.env.VITEST ? { conditions: ['browser'] } : undefined,
    test: {
      environment: 'jsdom',
      include: ['tests/**/*.test.ts'],
    },
  };
});
