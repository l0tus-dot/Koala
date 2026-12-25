import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

/**
 * Parcours principaux dans un vrai navigateur. Chaque test a son propre profil vide (données du navigateur à zéro) ;
 * aucune requête ne doit partir ailleurs que vers le serveur local.
 */

function watchRequests(page: Page): string[] {
  const outside: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (!['localhost', ''].includes(url.hostname) && !url.protocol.startsWith('data') && !url.protocol.startsWith('blob')) outside.push(r.url());
  });
  return outside;
}
const errorsOf = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
};

test('première visite : préconfiguration, puis un switch dont la configuration suit la saisie, reprise après rechargement', async ({ page }) => {
  const outside = watchRequests(page);
  const errors = errorsOf(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Bienvenue dans Koala' })).toBeVisible();
  await page.getByRole('radio', { name: /Je projette Koala en classe/ }).check();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: 'Commencer' }).click();
  await expect(page.getByRole('heading', { name: 'Koala', level: 1 })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('koala:reglages'))).toContain('"textSize":130');

  await page.getByRole('button', { name: /Un seul équipement/ }).click();
  await page.getByRole('button', { name: 'Un switch' }).click();
  const host = page.getByLabel('Nom (hostname)');
  await host.fill('SW-Salle12');
  await expect(page.locator('pre').filter({ hasText: 'hostname SW-Salle12' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Bienvenue dans Koala' })).toHaveCount(0);
  await expect(page.getByText(/Reprendre/)).toBeVisible();
  // Le brouillon gardé ne contient jamais de mot de passe.
  expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(['koala:draft', 'koala:enregistre', 'koala:preconfiguration', 'koala:reglages']);
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test('ouvrir le projet d’exemple, l’enregistrer, puis rouvrir le fichier enregistré dans un navigateur neuf', async ({ page, browser }) => {
  // Navigateur sans fenêtre de choix : téléchargement. L'autre chemin est dans enregistrer.spec.ts.
  await page.addInitScript(() => { delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker; });
  const outside = watchRequests(page);
  const errors = errorsOf(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer' }).click();
  await page.getByLabel('Fichier projet').setInputFiles('docs/exemples/lycee-koala.json');
  for (const name of ['R1', 'SW1', 'SW2']) await expect(page.getByRole('button', { name: new RegExp(`^${name}\\b`) }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Enregistrer le projet (.json)' }).click()]);
  const saved = await download.path();
  const text = readFileSync(saved!, 'utf8');
  const project = JSON.parse(text);
  expect(project.devices.map((d: { hostname: string }) => d.hostname).sort()).toEqual(['R1', 'SW1', 'SW2']);
  expect(project.devices.every((d: { security: { enableSecret: string } }) => d.security.enableSecret === '')).toBe(true);

  const fresh = await browser.newContext();
  const other = await fresh.newPage();
  await other.goto('/');
  await other.getByRole('button', { name: 'Passer' }).click();
  await other.getByLabel('Fichier projet').setInputFiles(saved!);
  await expect(other.getByRole('button', { name: /^R1\b/ }).first()).toBeVisible();
  await fresh.close();
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test('hors ligne : une fois chargée, l’application installable fonctionne sans réseau', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Bienvenue dans Koala' })).toBeVisible();
  await page.getByRole('button', { name: 'Passer' }).click();
  await page.getByRole('button', { name: /Un seul équipement/ }).click();
  await page.getByRole('button', { name: 'Un routeur' }).click();
  await expect(page.locator('pre').filter({ hasText: 'hostname' }).first()).toBeVisible();
});

test('fichier HTML unique ouvert depuis le disque : fonctionne sans aucune requête', async ({ page }) => {
  const file = resolve('dist-single/index.html');
  const requests: string[] = [];
  page.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) requests.push(r.url()); });
  const errors = errorsOf(page);
  await page.goto(pathToFileURL(file).href);
  await page.getByRole('button', { name: 'Passer' }).click();
  await page.getByRole('button', { name: /Un seul équipement/ }).click();
  await page.getByRole('button', { name: 'Un switch' }).click();
  await page.getByLabel('Nom (hostname)').fill('SW-Disque');
  await expect(page.locator('pre').filter({ hasText: 'hostname SW-Disque' })).toBeVisible();
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});

test('un mot de passe saisi n’est jamais gardé par le navigateur, même après rechargement', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer' }).click();
  await page.getByRole('button', { name: /Un seul équipement/ }).click();
  await page.getByRole('button', { name: 'Un routeur' }).click();
  await page.locator('[data-cat="passwords"]').click();
  await page.getByLabel(/enable/i).first().fill('Secret-Tr3s-Unique');
  await expect(page.locator('pre').filter({ hasText: 'Secret-Tr3s-Unique' }).first()).toBeAttached();
  await page.waitForTimeout(800); // laisse passer l'enregistrement automatique du brouillon
  const dump = async () => page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(await dump()).not.toContain('Secret-Tr3s-Unique');
  await page.reload();
  expect(await dump()).not.toContain('Secret-Tr3s-Unique');
});

test('largeurs : le formulaire prend les deux tiers par défaut, une largeur déjà enregistrée est respectée, la barre règle toujours', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const widthOf = async (zone: string) => (await page.locator(zone).first().boundingBox())!.width;
  const open = async () => {
    await page.getByLabel('Fichier projet').setInputFiles('docs/exemples/lycee-koala.json');
    await page.getByRole('button', { name: /^SW1\b/ }).first().click();
  };
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer' }).click();
  await open();
  expect(await widthOf('.editor') / await widthOf('.output')).toBeCloseTo(2, 1);

  const bar = page.getByRole('separator', { name: /formulaire/i });
  const box = (await bar.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 200, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  const chosen = await widthOf('.editor');
  expect(chosen).toBeLessThan(620);

  await page.reload();
  await page.locator('.editor').or(page.getByRole('button', { name: /Reprendre/ })).first().waitFor();
  if (!(await page.locator('.editor').count())) await page.getByRole('button', { name: /Reprendre/ }).first().click();
  await page.getByRole('button', { name: /^SW1\b/ }).first().click();
  expect(await widthOf('.editor')).toBeCloseTo(chosen, 0);
});
