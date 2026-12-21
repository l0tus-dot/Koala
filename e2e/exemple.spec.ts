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
    for (const host of ['R1', 'SW1', 'SW2']) await expect(page.getByRole('button', { name: new RegExp(`^${host}\\b`) }).first()).toBeVisible();
    await expect(page.getByText('Aucune alerte')).toBeVisible();
    expect(errors).toEqual([]);
  });
}
