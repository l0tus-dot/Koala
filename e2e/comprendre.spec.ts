import { expect, test, type Page } from '@playwright/test';

const shot = (page: Page, name: string) => process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null;

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer', exact: true }).click();
  await page.getByRole('button', { name: 'Voir un exemple' }).click();
  await page.getByRole('button', { name: 'Lycée' }).click();
});

test('tester une ACL : la règle qui décide s’allume, une règle masquée est signalée', async ({ page }) => {
  await page.locator('.card.router').first().click();
  await page.locator('[data-cat="acl"]').click();
  await page.getByRole('button', { name: /ACL$/ }).first().click();
  const acl = page.locator('.acl').last();
  while (await acl.locator('.rule').count() < 2) await acl.getByRole('button', { name: '+ Règle' }).click();
  for (const n of [1, 2]) await acl.getByLabel(`Source de la règle ${n}`, { exact: true }).selectOption('any');
  await expect(acl.locator('.rule').nth(1)).toContainText(/règle 1/);
  await acl.getByText('Tester cette ACL').click();
  await acl.getByLabel('Source du paquet').fill('8.8.8.8');
  await expect(acl.locator('.verdict')).toHaveText('Autorisé par la règle 1.');
  await expect(acl.locator('.rule').first()).toHaveClass(/lit/);
  await acl.locator('.verdict').scrollIntoViewIfNeeded();
  await shot(page, 'testeur');
});

test('corriger en un clic, puis annuler au clavier et par la barre', async ({ page }) => {
  await page.locator('.card.switch').first().click();
  await page.locator('[data-cat="trunks"]').click();
  await page.locator('.entry').filter({ has: page.getByRole('checkbox') }).first().getByRole('checkbox', { checked: true }).first().uncheck();
  await page.locator('#alert-toggle').click();
  const fix = page.locator('#alert-list .fix').first();
  const label = (await fix.textContent())!;
  expect(label).toMatch(/^Autoriser le VLAN \d+ sur /);
  await shot(page, 'corriger');
  await fix.click();
  await expect(page.locator('.toasts')).toContainText(`Corrigé : ${label}`);
  await expect(page.locator('#alert-list .fix')).toHaveCount(0);
  await expect(page.getByRole('button', { name: `Annuler : ${label}`, exact: true })).toBeFocused();
  await page.getByRole('button', { name: `Annuler : ${label}`, exact: true }).click();
  await expect(page.locator('.toasts')).toContainText(`Annulé : ${label}`);
  await page.keyboard.press('Control+y');
  await expect(page.locator('.toasts')).toContainText(`Rétabli : ${label}`);
  await shot(page, 'annuler');
});
