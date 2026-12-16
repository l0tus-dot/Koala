import { defineConfig } from '@playwright/test';

/** Parcours de bout en bout dans Chromium sans fenêtre, sur la version construite (npm run build) servie en local. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4317', headless: true, acceptDownloads: true },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: { command: 'npx vite preview --port 4317 --strictPort', url: 'http://localhost:4317', reuseExistingServer: false },
});
