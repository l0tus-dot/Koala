import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

/** La fenêtre de choix est celle de Windows : remplacée ici par un vrai fichier du navigateur, écrit et relu. */
test('enregistrer dans un fichier choisi, puis le remplacer sans redemander où', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, {
      showSaveFilePicker: async ({ suggestedName }: { suggestedName: string }) =>
        (await navigator.storage.getDirectory()).getFileHandle(suggestedName, { create: true }),
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer' }).click();
  await page.getByRole('button', { name: /^Voir un exemple/ }).click();
  await page.getByRole('button', { name: 'Lycée' }).click();
  await page.getByRole('textbox', { name: 'Nom du projet' }).fill('Essai');
  const save = page.getByRole('button', { name: 'Enregistrer', exact: true });
  await expect(save).toHaveAttribute('title', 'Changements à enregistrer dans un fichier');
  await save.click();
  await page.getByRole('button', { name: 'Enregistrer le projet (.json)' }).click();
  await expect(save).toHaveAttribute('title', 'Aucun changement à enregistrer');
  const read = () => page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    for await (const handle of (root as unknown as { values(): AsyncIterable<FileSystemFileHandle> }).values()) {
      if (handle.name.endsWith('.json')) return JSON.parse(await (await handle.getFile()).text());
    }
  });
  let project = await read();
  expect([project.name, project.devices.length]).toEqual(['Essai', 3]);
  // Deuxième fois : la fenêtre de choix ne doit plus servir.
  await page.evaluate(() => Object.assign(window, { showSaveFilePicker: () => { throw new Error('redemandé'); } }));
  await page.getByRole('textbox', { name: 'Nom du projet' }).fill('Essai 2');
  await save.click();
  await page.getByRole('button', { name: /^Enregistrer dans .+\.json$/ }).click();
  await expect(save).toHaveAttribute('title', 'Aucun changement à enregistrer');
  project = await read();
  expect([project.name, project.devices.length]).toEqual(['Essai 2', 3]);
});

test('fichier HTML unique ouvert sans serveur : la fenêtre de choix est disponible', async ({ page }) => {
  await page.goto(pathToFileURL(resolve('dist-single/index.html')).href);
  await page.getByRole('button', { name: 'Passer' }).click();
  await expect(page.locator('#start-title')).toBeVisible();
  expect(await page.evaluate(() => typeof (window as { showSaveFilePicker?: unknown }).showSaveFilePicker)).toBe('function');
});

test('panneau de configuration : les outils d’un bloc apparaissent au survol et au clavier', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer' }).click();
  await page.getByRole('button', { name: /^Voir un exemple/ }).click();
  await page.getByRole('button', { name: 'Lycée' }).click();
  await page.locator('.card', { hasText: 'SW1' }).first().click();
  const block = page.locator('article[data-block="base"]');
  const copy = block.getByRole('button', { name: /^Copier/ });
  await page.getByRole('heading', { name: 'Configuration de SW1' }).hover();
  await expect(copy).toHaveCSS('opacity', '0');
  await block.hover();
  await expect(copy).toHaveCSS('opacity', '1');
  await page.getByRole('heading', { name: 'Configuration de SW1' }).hover();
  await expect(copy).toHaveCSS('opacity', '0');
  await page.getByRole('button', { name: 'Réglages de la configuration' }).focus();
  await page.keyboard.press('Tab');
  await expect(block.getByRole('checkbox')).toBeFocused();
  await expect(copy).toHaveCSS('opacity', '1');
});
