import { expect, test, type Locator, type Page } from '@playwright/test';

/** Mouvements et suppressions annulables dans un vrai navigateur : ce que jsdom ne sait pas jouer. */
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  (page as Page & { errors?: string[] }).errors = errors;
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer' }).click();
  await page.getByLabel('Fichier projet').setInputFiles('docs/exemples/lycee-koala.json');
  await expect(page.locator('.card').first()).toBeVisible();
});
test.afterEach(({ page }) => expect((page as Page & { errors?: string[] }).errors).toEqual([]));

const names = (page: Page) => page.locator('.devices li:not([inert]) .host').allTextContents();
const card = (page: Page, name: string) => page.locator('.card', { hasText: name });
const undo = (page: Page, name: string) => page.getByRole('button', { name: `Annuler : ${name} supprimé` });

/** Glisse à la souris ; hold : pause avant de relâcher (plus d'élan). */
async function drag(page: Page, from: Locator, dx: number, { steps = 6, hold = 0, release = true } = {}) {
  const b = (await from.boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps });
  if (hold) await page.waitForTimeout(hold);
  if (release) await page.mouse.up();
}

test('glisser : sous le seuil la carte revient, au-delà elle part et « Annuler » la rend à sa place', async ({ page }) => {
  const before = await names(page);
  expect(before.length).toBeGreaterThan(2);
  const second = card(page, before[1]);
  await drag(page, second, 50, { hold: 150 });
  await expect(second).toHaveCSS('translate', 'none');
  expect(await names(page)).toEqual(before);
  await expect(second).not.toHaveAttribute('aria-current', 'true');

  // Le franchissement du seuil se voit avant de relâcher.
  await drag(page, second, -170, { hold: 150, release: false });
  await expect(page.locator('li[data-swipe="armed"]')).toHaveCount(1);
  expect(await names(page)).toEqual(before);
  await page.mouse.up();
  await expect.poll(() => names(page)).toEqual(before.filter((n) => n !== before[1]));
  await undo(page, before[1]).click();
  await expect.poll(() => names(page)).toEqual(before);
  await expect(second).toHaveCSS('translate', 'none');
  await expect(second).toBeFocused();
});

test('suppressions rapprochées annulées dans le désordre, après être allé sur une autre page', async ({ page }) => {
  const before = await names(page);
  await card(page, before[0]).focus();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Delete');
  await page.keyboard.press('Delete');
  await page.locator('.plan-link', { hasText: "Plan d'adressage" }).click();
  await expect(page.locator('[data-toast]')).toHaveCount(3);
  await page.locator('[data-toast]').first().hover();
  for (const n of [before[1], before[0], before[2]]) await undo(page, n).click();
  await expect.poll(() => names(page)).toEqual(before);
  await expect(page.locator('[data-toast]')).toHaveCount(0);
});

test('« Annuler » au clavier : la pile se referme et les autres messages finissent par partir', async ({ page }) => {
  const before = await names(page);
  await card(page, before[0]).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('Delete');
  await page.locator('[data-toast] button', { hasText: 'Annuler' }).first().focus();
  await expect(page.locator('.toasts')).toHaveClass(/open/);
  await page.keyboard.press('Enter');
  await expect(page.locator('.toasts')).not.toHaveClass(/open/);
  await expect(page.locator('[data-toast]')).toHaveCount(0, { timeout: 10000 });
});

test('configurations, « Modifier », précédent, suivant : défilement et équipements dépliés retrouvés', async ({ page }) => {
  await page.getByRole('button', { name: /^Configurations/ }).click();
  const fold = page.locator('h3 button.fold').first();
  const name = (await fold.textContent())!.trim();
  await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
  const top = () => page.evaluate(() => Math.round(document.querySelector('.configs')?.closest('.pane')?.scrollTop || document.documentElement.scrollTop));
  const edit = page.getByRole('button', { name: /^Modifier/ }).last();
  await edit.scrollIntoViewIfNeeded();
  const was = await top();
  await edit.click();
  await expect(page.locator('#device-title')).toBeFocused();
  await page.goBack();
  await expect(page.locator('h3 button.fold', { hasText: name })).toHaveAttribute('aria-expanded', 'true');
  expect(Math.abs((await top()) - was)).toBeLessThan(3);
  await page.goForward();
  await expect(page.locator('#device-title')).toBeVisible();

  // Retour par le menu : Précédent ramène à l'équipement. Paramètres ouverts : rien ne change derrière.
  await page.locator('.plan-link', { hasText: 'Configurations' }).click();
  await page.goBack();
  await expect(page.locator('#device-title')).toBeVisible();
  await page.getByRole('button', { name: 'Paramètres' }).click();
  await page.goBack();
  await expect(page.getByRole('navigation', { name: 'Catégories de paramètres' })).toBeVisible();
});

test('champ refusé : secousse à chaque essai, message relié, focus et saisie gardés', async ({ page }) => {
  const refused = async (field: Locator, value: string, message: string, submit?: Locator) => {
    await field.fill(value);
    for (let i = 0; i < 2; i++) {
      if (submit) await submit.click();
      else await field.press('Enter');
      await expect.poll(() => field.evaluate((e) => e.getAnimations().some((a) => a.id === 'shake'))).toBe(true);
      await expect(field).toHaveAttribute('aria-invalid', 'true');
      await expect(field).toHaveAccessibleDescription(new RegExp(message));
      await expect(field).toHaveValue(value);
      await expect(field).toBeFocused();
      await expect.poll(() => field.evaluate((e) => e.getAnimations().length)).toBe(0);
    }
  };
  await card(page, 'R1').click();
  const section = (name: string) => page.locator('main button, .editor button', { hasText: name }).first().click();
  await section('NAT / PAT');
  await refused(page.getByLabel('Réseau à traduire'), '172.16.0.0/25', 'déjà dans la liste');
  // L'ajout rapide de VLAN n'existe que pour un équipement seul.
  await page.getByRole('button', { name: 'Accueil' }).click();
  await page.locator('.act', { hasText: 'Un seul équipement' }).click();
  await page.locator('.kinds button').first().click();
  await page.getByRole('button', { name: 'Remplacer le brouillon' }).click();
  await section('VLANs');
  await refused(page.getByRole('spinbutton', { name: 'ID du VLAN' }), '5000', 'entre 1 et 4094', page.getByRole('button', { name: 'Ajouter le VLAN' }));
});

test.describe('au doigt', () => {
  test.use({ hasTouch: true });
  test('glisser une carte la supprime ; un geste vertical ne supprime rien', async ({ page }) => {
    const before = await names(page);
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (dx: number, dy: number) => {
      const b = (await card(page, before[1]).boundingBox())!;
      const [x, y] = [b.x + 60, b.y + 20];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await swipe(10, 120);
    expect(await names(page)).toEqual(before);
    await swipe(140, 5);
    await expect.poll(() => names(page)).toEqual(before.filter((n) => n !== before[1]));
  });
});

test.describe('mouvement réduit', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });
  test('tout marche, rien ne bouge', async ({ page }) => {
    const before = await names(page);
    await card(page, before[0]).focus();
    await page.keyboard.press('Delete');
    expect(await page.evaluate(() => document.getAnimations().filter((a) => (a.effect?.getComputedTiming().duration as number) > 1)
      .map((a) => `${(a as CSSTransition).transitionProperty ?? a.id} ${((a.effect as KeyframeEffect).target as Element).className}`))).toEqual([]);
    await page.keyboard.press('Control+z');
    await expect.poll(() => names(page)).toEqual(before);
  });
});
