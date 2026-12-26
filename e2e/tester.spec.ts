import { expect, test, type Page } from '@playwright/test';

/** « Tester » dans le schéma : un trajet bloqué de l'hôtel, de la question au réglage en cause, sans la souris. */
const errors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') list.push(m.text()); });
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer' }).click();
  await page.getByRole('button', { name: 'Voir un exemple' }).click();
  await page.getByRole('button', { name: 'Hôtel' }).click();
  await page.getByRole('button', { name: 'Schéma', exact: true }).click();
  await expect(page.getByRole('application', { name: 'Schéma du réseau' })).toBeVisible();
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

const box = (page: Page) => page.getByRole('region', { name: 'Est-ce que ça passe ?' });
const field = (page: Page, name: string) => box(page).getByLabel(name, { exact: true });
const packet = (page: Page) => page.locator('.packet');
/** Choix au clavier seul : les premières lettres. */
async function type(page: Page, name: string, text: string) {
  await expect(field(page, name)).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await expect(field(page, name).locator('option:checked')).toHaveText(new RegExp(`^${text}`));
}

test('tout au clavier : la raison, les étapes, le bon réglage, et Échap', async ({ page }) => {
  await page.getByRole('button', { name: 'Tester' }).focus();
  await page.keyboard.press('Enter');
  await type(page, 'De', 'PC-CLIENT');
  await page.keyboard.press('Tab');
  await type(page, 'Vers', 'SRV-SITE');
  await expect(box(page).getByRole('status')).toContainText('✕ Prévu : bloqué');
  await expect(box(page).getByRole('status')).toContainText('l\'ACL « CLIENTS » arrête le paquet');
  await expect(page.locator('.svelte-flow__node', { hasText: 'DSW1' })).toContainText('✕ Arrêté ici');

  await box(page).getByText('Voir les étapes').focus();
  await page.keyboard.press('Enter');
  await expect(box(page)).toContainText('Aller, étape 1 sur');
  await box(page).getByRole('button', { name: 'Suivant' }).focus();
  await page.keyboard.press('Enter');
  await expect(box(page)).toContainText('Aller, étape 2 sur');
  await expect(packet(page)).toHaveCount(1);

  await page.keyboard.press('Escape');
  await expect(box(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Tester' })).toBeFocused();

  // La question est gardée ; le réglage en cause s'ouvre.
  await page.keyboard.press('Enter');
  await box(page).getByRole('button', { name: 'Ouvrir le réglage' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 2, name: /DSW1/ }).first()).toBeVisible();
  await expect(page.getByRole('tab', { selected: true })).toContainText('ACL');
});

test('le point suit le câble une fois et s’arrête au bord ; en mouvement réduit, il y est aussitôt', async ({ page }) => {
  const go = async () => {
    await page.getByRole('button', { name: 'Tester' }).click();
    await field(page, 'De').selectOption({ label: 'PC-RECEPTION' });
    await field(page, 'Vers').selectOption({ label: 'SRV-SITE' });
    await box(page).getByText('Voir les étapes').click();
    await expect(packet(page)).toHaveCount(1);
  };
  const offset = () => packet(page).evaluate((el) => getComputedStyle(el).offsetDistance);
  const running = () => packet(page).evaluate((el) => el.getAnimations().length);
  await go();
  await box(page).getByRole('button', { name: 'Suivant' }).click();
  expect(await running()).toBe(1);
  const during = await offset();
  await expect.poll(running).toBe(0);
  expect(await offset()).not.toBe(during);
  await page.keyboard.press('Escape');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await go();
  await box(page).getByRole('button', { name: 'Suivant' }).click();
  expect(await running()).toBe(0);
});
