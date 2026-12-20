import { expect, test, type Page } from '@playwright/test';

async function openSettings(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer' }).click();
  await page.getByRole('button', { name: 'Paramètres' }).click();
}
const row = (page: Page, id: string) => page.locator(`[data-option="${id}"]`);
const category = (page: Page, name: string) => page.getByRole('navigation', { name: 'Catégories de paramètres' }).getByRole('button', { name }).click();
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('koala:reglages') ?? '{}'));

test('chaque type de réglage se change, survit au rechargement, se remet et s’annule', async ({ page }) => {
  await openSettings(page);
  await row(page, 'theme').locator('label', { hasText: 'en sombre' }).click();
  await row(page, 'contrast').locator('label', { hasText: 'plus marqués' }).click();
  await row(page, 'textSize').getByRole('slider').focus();
  await page.keyboard.press('ArrowRight');
  await row(page, 'decor').getByText('Filet d’eau').click();
  await category(page, 'Nouveaux équipements');
  await row(page, 'switchPrefix').getByRole('textbox').fill('COEUR');
  const all = { theme: 'dark', contrast: true, textSize: 110, decor: 'wave', switchPrefix: 'COEUR' };
  expect(await saved(page)).toEqual(all);

  await page.reload();
  await page.getByRole('button', { name: 'Paramètres' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('heading', { name: 'Ce que tu as changé (5)' })).toBeVisible();
  await expect(row(page, 'contrast').getByRole('radio', { name: 'plus marqués' })).toBeChecked();

  // Une remise, annulée, puis refaite : jamais de choix perdu par erreur.
  await row(page, 'contrast').getByRole('button', { name: /^Remettre « normaux »/ }).click();
  await expect(row(page, 'contrast').getByRole('radio', { name: 'normaux' })).toBeFocused();
  await page.getByRole('button', { name: 'Annuler' }).click();
  expect(await saved(page)).toEqual(all);

  await page.getByRole('button', { name: 'Tout rétablir' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('5 réglages reviennent à l’origine : Thème, Taille du texte');
  await dialog.getByRole('button', { name: 'Tout rétablir' }).click();
  expect(await saved(page)).toEqual({});
  await page.getByRole('button', { name: 'Annuler' }).click();
  expect(await saved(page)).toEqual(all);
});

test('au clavier : les flèches changent un choix, Tab passe au réglage suivant', async ({ page }) => {
  await openSettings(page);
  await row(page, 'theme').getByRole('radio', { name: 'comme l’ordinateur' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(row(page, 'theme').getByRole('radio', { name: 'en clair' })).toBeChecked();
  await page.keyboard.press('Tab');
  await expect(row(page, 'theme').getByRole('button', { name: /^Remettre/ })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(row(page, 'textSize').getByRole('slider')).toBeFocused();
});

test('animations « toujours réduites » : aucun trait ni pointe ne bouge, même sans réglage de l’ordinateur', async ({ page }) => {
  await openSettings(page);
  const moving = () => page.evaluate(() => [...document.querySelectorAll('.choice, button')].flatMap((e) => ['', '::before', '::after'].map((p) => getComputedStyle(e, p)))
    .filter((s) => s.animationName !== 'none' || (s.transitionProperty !== 'none' && s.transitionDuration !== '0s')).length);
  expect(await moving()).toBeGreaterThan(0);
  await row(page, 'motion').locator('label', { hasText: 'sont toujours réduites' }).click();
  expect(await moving()).toBe(0);
});

test('« + Switch » pressé dans le menu vert garde son texte clair', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer' }).click();
  await page.getByRole('button', { name: /Nouveau projet/ }).click();
  const add = page.locator('.add-switch');
  const color = () => add.evaluate((e) => getComputedStyle(e).color);
  const rest = await color();
  await add.hover();
  await page.mouse.down();
  expect(await color()).toBe(rest);
});

for (const [width, height] of [[375, 812], [768, 1024], [1366, 768], [1920, 1080], [2560, 1440]]) {
  test(`aucun débordement, aperçu visible : ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openSettings(page);
    for (const name of ['Apparence', 'Menu', 'Écran', 'Configuration', 'Nouveaux', 'Confidentialité']) {
      await category(page, name);
      expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll('main, aside')]
        .filter((e) => getComputedStyle(e).display !== 'contents' && e.scrollWidth > e.clientWidth).map((e) => e.tagName)), name).toEqual([]);
    }
    // Aperçu collé en haut sur écran étroit : le réglage au focus n'est jamais caché dessous.
    await category(page, 'Apparence');
    await row(page, 'fields').getByRole('radio').first().focus();
    const preview = (await page.locator('.preview').boundingBox())!;
    const choice = (await row(page, 'fields').locator('.choice').first().boundingBox())!;
    expect(preview.y).toBeGreaterThanOrEqual(0);
    expect(choice.y >= preview.y + preview.height || choice.x + choice.width <= preview.x).toBe(true);
    expect(preview.height).toBeLessThan(height * (width < 1000 ? 0.4 : 0.75));
  });
}

test('recherche : à chaque frappe, rien ne se déforme ni ne s’anime ; effacer rend la page où elle était', async ({ page }) => {
  await openSettings(page);
  const main = page.getByRole('main');
  const height = (await row(page, 'theme').locator('.choice').first().boundingBox())!.height;
  await main.evaluate((e) => (e.scrollTop = 300));
  const field = page.getByRole('searchbox');
  await row(page, 'contrast').locator('label', { hasText: 'plus marqués' }).click();
  await expect(page.locator('.chosen')).toHaveCount(0);
  await main.evaluate((e) => (e.scrollTop = 300));
  // fill ne fait pas défiler : la page n'est déplacée que par la recherche.
  for (const q of ['o', 'or', 'ord', 'l', 'in', 'ta', 'tai', 'c', 'm']) {
    await field.fill(q);
    const seen = await main.evaluate((e) => ({
      choices: [...e.querySelectorAll<HTMLElement>('.choice')].map((c) => c.offsetHeight), top: e.scrollTop,
      wide: e.scrollWidth - e.clientWidth, moving: e.getAnimations({ subtree: true }).filter((a) => (a as CSSAnimation).animationName).length,
    }));
    for (const h of seen.choices) expect(h, q).toBeLessThanOrEqual(Math.ceil(height));
    expect([seen.top, seen.wide, seen.moving], q).toEqual([0, 0, 0]);
  }
  await field.fill('');
  expect(await main.evaluate((e) => e.scrollTop)).toBe(300);
  await field.fill('x'.repeat(120));
  expect(await main.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
  await field.fill('somb');
  await field.press('ArrowDown');
  await expect(row(page, 'theme').getByRole('radio', { name: 'comme l’ordinateur' })).toBeFocused();
});

test('recherche dans une fenêtre étroite : effacer rend aussi le défilement de la page', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await openSettings(page);
  const top = () => page.evaluate(() => document.documentElement.scrollTop);
  await page.evaluate(() => document.documentElement.scrollTo(0, 250));
  expect(await top()).toBe(250);
  const type = (q: string) => page.getByRole('searchbox').evaluate((e: HTMLInputElement, v) => {
    e.value = v;
    e.dispatchEvent(new Event('input', { bubbles: true }));
  }, q);
  await type('tai');
  await expect.poll(top).toBe(0);
  await type('');
  await expect.poll(top).toBe(250);
});
