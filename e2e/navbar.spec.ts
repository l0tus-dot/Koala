import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, nav: string, single = false) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer', exact: true }).click();
  await page.getByRole('button', { name: 'Paramètres', exact: true }).click();
  await page.getByRole('button', { name: /^Menu et navigation/ }).click();
  await page.locator(`label[data-text="${nav}"]`).click();
  await page.getByRole('button', { name: "Revenir à l'accueil" }).click();
  if (single) {
    await page.locator('[aria-labelledby="start-single"]').click();
    await page.getByRole('button', { name: 'Un switch' }).click();
  } else {
    await page.getByRole('button', { name: 'Voir un exemple' }).click();
    await page.getByRole('button', { name: 'Lycée' }).click();
  }
}

/** Les trois dispositions des boutons (Paramètres, « Disposition des boutons »), du téléphone au grand écran. */
for (const nav of ['rangés en haut', 'dans le menu Koala', 'dans un dock, en bas']) {
  test(`boutons ${nav} : rien ne déborde ni ne bouge, tout reste atteignable`, async ({ page }) => {
    await open(page, nav);
    const height = () => page.locator('header.top').evaluate((e) => e.offsetHeight);
    const widths = [375, 768, 1024, 1440];
    const before: number[] = [];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 850 });
      before.push(await height());
    }
    await page.getByRole('button', { name: '+ Switch', exact: true }).click();
    await expect(page.locator('#alert-toggle')).toBeVisible();
    for (const [i, width] of widths.entries()) {
      await page.setViewportSize({ width, height: 850 });
      expect(await height(), `barre à ${width}`).toBe(before[i]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `largeur ${width}`).toBeLessThanOrEqual(width);
      const work = () => page.locator('.editor').evaluate((e) => e.getBoundingClientRect().top);
      const y = await work();
      await page.locator('#alert-toggle').click();
      expect(await work()).toBe(y);
      await page.keyboard.press('Escape');
      await expect(page.locator('#alert-list')).toHaveCount(0);
      await page.locator('.plan-link', { hasText: 'Configurations' }).click();
      const sheet = page.getByRole('button', { name: 'Équipements', exact: true });
      if (await sheet.isVisible()) await sheet.click();
      await page.locator('.card', { hasText: 'SW1' }).click();
      await expect(page.locator('.device-form')).toBeInViewport();
    }
  });
}

test.describe('petite fenêtre', () => {
  test.use({ viewport: { width: 375, height: 750 } });
  const y = (page: Page, sel: string) => page.locator(sel).evaluate((e) => Math.round(e.getBoundingClientRect().top));

  test('longue liste : l’équipement choisi se place sous la barre avec le focus, une suppression ne fait rien sauter', async ({ page }) => {
    await open(page, 'rangés en haut');
    for (let i = 0; i < 8; i++) await page.getByRole('button', { name: '+ Switch', exact: true }).click();
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator('.card', { hasText: 'SW2' }).first().press('Enter');
    await expect(page.locator('#device-title')).toBeFocused();
    const bar = await page.locator('header.top').evaluate((e) => e.offsetHeight);
    expect(Math.abs((await y(page, '.editor')) - bar)).toBeLessThanOrEqual(2);
    await page.evaluate(() => scrollTo(0, 0));
    await page.locator('.card.current').press('Delete');
    await expect(page.locator('.toast').first()).toBeVisible();
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test('alertes : Échap referme aussi après un clic dans le vide de la liste', async ({ page }) => {
    await open(page, 'rangés en haut');
    await page.getByRole('button', { name: '+ Switch', exact: true }).click();
    await page.locator('#alert-toggle').click();
    await page.locator('#alert-list').click({ position: { x: 4, y: 4 } });
    await page.keyboard.press('Escape');
    await expect(page.locator('#alert-list')).toHaveCount(0);
    await expect(page.locator('#alert-toggle')).toBeFocused();
  });

  test('dock : en bas, il laisse la fin de la page visible ; une vue referme la liste, Annuler garde le focus', async ({ page }) => {
    await open(page, 'dans un dock, en bas');
    const dock = (await page.locator('.side').boundingBox())!;
    expect(Math.round(dock.y + dock.height)).toBe(750);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    expect(await page.locator('section.output').evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(dock.y);
    const sheet = page.getByRole('button', { name: 'Équipements', exact: true });
    await sheet.click();
    await page.locator('.plan-link', { hasText: 'Configurations' }).click();
    await expect(sheet).toHaveAttribute('aria-expanded', 'false');
    await sheet.click();
    await page.locator('.card', { hasText: 'SW2' }).press('Delete');
    const toast = page.locator('.toast').first();
    await expect(toast).toBeVisible();
    await page.waitForTimeout(400);
    const box = (await toast.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(dock.y);
    await toast.getByRole('button', { name: 'Annuler' }).click();
    await expect(sheet).toBeFocused();
  });

  test('dock : supprimer depuis le formulaire garde le focus', async ({ page }) => {
    await open(page, 'dans un dock, en bas');
    const sheet = page.getByRole('button', { name: 'Équipements', exact: true });
    await sheet.click();
    await page.locator('.card', { hasText: 'SW2' }).click();
    for (let left = await page.locator('.card').count(); left > 0; left--) {
      await page.locator('.device-form').getByRole('button', { name: /^Supprimer/ }).first().click();
      await page.getByRole('dialog').getByRole('button', { name: /^Supprimer/ }).click();
      await expect(page.locator('.card')).toHaveCount(left - 1);
      await expect(sheet).toBeFocused();
    }
  });

  test('dock, équipement seul supprimé : le message dit où sont les boutons', async ({ page }) => {
    await open(page, 'dans un dock, en bas', true);
    await page.locator('.device-form').getByRole('button', { name: /^Supprimer/ }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: /^Supprimer/ }).click();
    await expect(page.locator('.empty')).toHaveText('Ajoute un équipement avec « + Switch » ou « + Routeur », sous « Équipements ».', { useInnerText: true });
    await page.setViewportSize({ width: 1440, height: 850 });
    await expect(page.locator('.empty')).toHaveText('Ajoute un équipement avec « + Switch » ou « + Routeur ».', { useInnerText: true });
  });
});
