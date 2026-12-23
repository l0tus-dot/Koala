import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Postes et serveurs : poser, brancher, adresser, copier, enregistrer, à la souris puis sans elle. */
const base = JSON.parse(readFileSync('docs/exemples/lycee-koala.json', 'utf8'));
const errors = new WeakMap<Page, string[]>();

test.beforeEach(({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') list.push(m.text()); });
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

async function open(page: Page) {
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Passer' });
  await expect(skip.or(page.getByLabel('Fichier projet')).first()).toBeAttached();
  if (await skip.isVisible()) await skip.click();
  await page.getByLabel('Fichier projet').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(base)) });
  await page.getByRole('button', { name: 'Schéma' }).click();
  await expect(page.getByRole('application', { name: 'Schéma du réseau' })).toBeVisible();
}
const node = (page: Page, name: string) => page.locator('.svelte-flow__node', { has: page.locator(`strong[title="${name}"]`) });
const panel = (page: Page) => page.locator('aside[aria-labelledby="schema-panel-title"]');

test('à la souris : poste posé, branché en tirant un câble, adresse fixe, copie, vue « Ports »', async ({ page }) => {
  await open(page);
  // Une seule ligne d'outils à 1280 de large.
  expect((await page.getByRole('toolbar', { name: 'Outils du schéma' }).boundingBox())!.height).toBeLessThan(70);
  const add = page.getByRole('button', { name: 'Machine', exact: true });
  await add.click();
  await expect(page.getByRole('menuitem', { name: 'Poste' })).toBeVisible();
  await add.click();
  await expect(page.getByRole('menuitem', { name: 'Poste' })).toHaveCount(0);
  await add.click();
  await page.getByRole('menuitem', { name: 'Poste' }).click();
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('PC1');
  await node(page, 'PC1').hover();
  const [from, to] = [(await node(page, 'PC1').boundingBox())!, (await node(page, 'SW2').boundingBox())!];
  await page.mouse.move(from.x + from.width / 2, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, from.y - 30, { steps: 4 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(panel(page).getByLabel('Équipement')).toHaveValue(/.+/);
  await panel(page).getByRole('radio', { name: 'Fixe' }).check({ force: true });
  await panel(page).getByRole('textbox', { name: 'Adresse IP' }).fill('10.0.0.1');
  await expect(node(page, 'PC1')).toContainText('10.0.0.1');
  await panel(page).getByRole('button', { name: 'Dupliquer' }).click();
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('PC2');
  await page.getByRole('radio', { name: 'Ports' }).check({ force: true });
  await expect(node(page, 'PC1')).toBeVisible();
});

test('sans souris : ajouter, brancher, nommer, supprimer, annuler, recharger', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Machine', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Poste' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(node(page, 'SRV1')).toBeVisible();
  await panel(page).getByLabel('Équipement').focus();
  await panel(page).getByLabel('Équipement').selectOption({ label: 'SW1' });
  await expect(panel(page).getByLabel('Port', { exact: true })).toBeVisible();
  await panel(page).getByLabel('Nom').fill('Fichiers');
  await expect(node(page, 'Fichiers')).toBeVisible();
  await node(page, 'Fichiers').focus();
  await page.keyboard.press('Delete');
  await expect(node(page, 'Fichiers')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(node(page, 'Fichiers')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByRole('button', { name: /Reprendre/ }).click();
  await page.getByRole('button', { name: 'Schéma' }).click();
  await expect(node(page, 'Fichiers')).toBeVisible();
});
