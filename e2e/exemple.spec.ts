import { expect, test } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

for (const [name, url] of [['application', '/'], ['fichier HTML unique', pathToFileURL(resolve('dist-single/index.html')).href]] as const) {
  test(`« Voir un exemple » ouvre le réseau du lycée (${name})`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    await page.getByRole('button', { name: 'Passer' }).click();
    await page.getByRole('button', { name: 'Voir un exemple' }).click();
    await page.getByRole('button', { name: 'Lycée' }).click();
    for (const host of ['R1', 'SW1', 'SW2']) await expect(page.getByRole('button', { name: new RegExp(`^${host}\\b`) }).first()).toBeVisible();
    await expect(page.getByText('Aucune alerte')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('la liste s’ouvre sans déplacer le bouton, et le plus grand réseau s’ouvre sans alerte', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer' }).click();
  const button = page.getByRole('button', { name: 'Voir un exemple' });
  const before = (await button.boundingBox())!.y;
  await button.click();
  await expect(page.getByRole('heading', { level: 3 })).toHaveText(['Débutant', 'Intermédiaire', 'Avancé']);
  expect(Math.abs((await button.boundingBox())!.y - before)).toBeLessThan(2);
  await page.getByRole('button', { name: 'Transporteur' }).click();
  await expect(page.getByText('Aucune alerte')).toBeVisible();
});

test('écran étroit : le projet choisi en bas de la liste s’ouvre en haut de page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer' }).click();
  await page.getByRole('button', { name: 'Voir un exemple' }).click();
  await page.getByRole('button', { name: 'Transporteur' }).click();
  await expect(page.getByText('Aucune alerte')).toBeAttached();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('fenêtre réduite pendant que la liste est ouverte : pas de grand vide au-dessus du titre', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1200 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer' }).click();
  await page.getByRole('button', { name: 'Voir un exemple' }).click();
  await page.setViewportSize({ width: 1440, height: 650 });
  await expect.poll(async () => (await page.getByRole('heading', { name: 'Que veux-tu faire ?' }).boundingBox())!.y).toBeLessThan(150);
});
