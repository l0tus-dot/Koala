import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Réordonner les équipements à la souris, au doigt et au clavier : la géométrie et le défilement, que jsdom n'a pas. */
const base = JSON.parse(readFileSync('docs/exemples/lycee-koala.json', 'utf8'));
async function open(page: Page, names: string[]) {
  const model = base.devices.find((d: { kind: string }) => d.kind === 'router');
  const devices = names.map((hostname, i) => ({ ...structuredClone(model), id: `d${i}`, hostname }));
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Passer' });
  await expect(skip.or(page.getByLabel('Fichier projet')).first()).toBeAttached();
  if (await skip.isVisible()) await skip.click();
  await page.getByLabel('Fichier projet').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...base, devices })) });
  if (names.length) await expect(page.locator('.devices .host').first()).toBeVisible();
  // Cascade d'arrivée finie : les positions mesurées sont les vraies.
  await page.waitForTimeout(700);
}
const names = async (page: Page) => (await page.locator('.devices .host').allTextContents()).join(' ');
const card = (page: Page, name: string) => page.locator('.devices li', { hasText: name }).locator('.card');
const grip = (page: Page, name: string) => page.getByRole('button', { name: `Déplacer ${name}`, exact: true });
const center = async (page: Page, name: string) => {
  const b = (await card(page, name).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
async function drag(page: Page, name: string, onto: string) {
  const [a, b] = [await center(page, name), await center(page, onto)];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x, a.y + Math.sign(b.y - a.y) * 10);
  await page.mouse.move(b.x, b.y + Math.sign(b.y - a.y) * 12, { steps: 8 });
  await page.waitForTimeout(60);
}
const clean = (page: Page) => expect(page.locator('[data-drag], [data-drop], .devices li[style*="order"]')).toHaveCount(0);

test('souris : fin, début, milieu ; la carte suit, les autres s’écartent ; gardé après rechargement', async ({ page }) => {
  await open(page, ['A1', 'B1', 'C1', 'D1']);
  const idle = await page.locator('.devices').boundingBox();
  const url = page.url();
  const b = await center(page, 'B1');
  await drag(page, 'A1', 'D1');
  await expect(page.locator('li[data-drag]')).toContainText('A1');
  await expect.poll(async () => (await center(page, 'B1')).y).toBeLessThan(b.y - 30);
  expect(await names(page)).toBe('A1 B1 C1 D1');
  await page.mouse.up();
  expect(await names(page)).toBe('B1 C1 D1 A1');
  await clean(page);
  // Le geste n'ouvre pas la carte déplacée, et rien ne change de taille.
  expect(await page.locator('.devices').boundingBox()).toEqual(idle);
  expect(page.url()).toBe(url);
  await drag(page, 'A1', 'B1');
  await page.mouse.up();
  expect(await names(page)).toBe('A1 B1 C1 D1');
  await clean(page);
  await drag(page, 'D1', 'B1');
  await page.mouse.up();
  expect(await names(page)).toBe('A1 D1 B1 C1');
  await page.reload();
  await page.getByRole('button', { name: /Reprendre/ }).first().click();
  expect(await names(page)).toBe('A1 D1 B1 C1');
});

test('un clic ouvre toujours la carte, poignée comprise ; Échap annule ; de côté, la carte se supprime encore', async ({ page }) => {
  await open(page, ['A1', 'B1', 'C1']);
  await card(page, 'B1').click();
  await expect(card(page, 'B1')).toHaveAttribute('aria-current', 'true');
  await grip(page, 'C1').click();
  await expect(card(page, 'C1')).toHaveAttribute('aria-current', 'true');
  await drag(page, 'A1', 'C1');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(await names(page)).toBe('A1 B1 C1');
  await expect(card(page, 'C1')).toHaveAttribute('aria-current', 'true');
  await clean(page);
  const a = await center(page, 'A1');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 150, a.y + 5, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('.devices li')).toHaveCount(2);
  await page.getByRole('button', { name: '+ Switch' }).click();
  expect(await names(page)).toMatch(/^B1 C1 \S+$/);
});

test('poignée : invisible au repos, sans place à elle ; visible au survol et au focus', async ({ page }) => {
  await open(page, ['A1', 'B1']);
  const opacity = () => grip(page, 'A1').evaluate((e) => Number(getComputedStyle(e).opacity));
  await page.mouse.move(900, 500);
  await expect.poll(opacity).toBe(0);
  await card(page, 'A1').hover();
  await expect.poll(opacity).toBe(1);
  await page.mouse.move(900, 500);
  await expect.poll(opacity).toBe(0);
  await card(page, 'A1').focus();
  await page.keyboard.press('Tab');
  await expect.poll(opacity).toBe(1);
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  expect(await names(page)).toBe('B1 A1');
  await expect(grip(page, 'A1')).toBeFocused();
});

test('longue liste : près du bord, elle défile toute seule jusqu’au bout, dans les deux sens', async ({ page }) => {
  const all = Array.from({ length: 30 }, (_, i) => `N${i + 10}`);
  await open(page, all);
  const side = (await page.locator('nav.side').boundingBox())!;
  for (const [to, expected] of [[side.y + side.height - 4, [...all.slice(1), 'N10']], [side.y + 4, all]] as const) {
    const a = await center(page, 'N10');
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x, a.y + (to > a.y ? 10 : -10));
    await page.mouse.move(a.x, to, { steps: 5 });
    await expect.poll(() => page.locator('.devices li').evaluateAll((els) => {
      const i = els.findIndex((e) => 'drag' in (e as HTMLElement).dataset);
      return Number((els[i] as HTMLElement).style.order) / 2;
    }), { timeout: 10_000 }).toBe(expected.indexOf('N10'));
    const scroll = () => page.locator('nav.side').evaluate((e) => e.scrollTop);
    const at = await scroll();
    await page.mouse.up();
    expect(await names(page)).toBe(expected.join(' '));
    expect(await scroll()).toBe(at);
    await clean(page);
  }
});

test('mouvement réduit : la carte suit, rien d’autre ne s’anime', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, ['A1', 'B1', 'C1']);
  await drag(page, 'A1', 'C1');
  const moving = () => page.locator('.devices').evaluate((e) => e.getAnimations({ subtree: true }).filter((a) => a.id === 'glide').length);
  expect(await moving()).toBe(0);
  await page.mouse.up();
  expect(await moving()).toBe(0);
  expect(await names(page)).toBe('B1 C1 A1');
});

test('un seul équipement ou aucun : pas de poignée, et tirer la carte ne fait rien', async ({ page }) => {
  await open(page, ['A1']);
  await expect(page.locator('.grip')).toHaveCount(0);
  const a = await center(page, 'A1');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x, a.y + 80, { steps: 5 });
  await expect(page.locator('[data-drag]')).toHaveCount(0);
  await page.mouse.up();
  await open(page, []);
  await expect(page.getByText('Aucun équipement')).toBeVisible();
});

test.describe('petit écran tactile', () => {
  test.use({ viewport: { width: 390, height: 700 }, hasTouch: true, isMobile: true });
  test('la poignée déplace ; ailleurs, le doigt fait défiler la page et toucher ouvre la carte', async ({ page }) => {
    const all = Array.from({ length: 16 }, (_, i) => `N${i + 10}`);
    await open(page, all);
    expect(await grip(page, 'N10').evaluate((e) => getComputedStyle(e).opacity)).toBe('1');
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, x?: number, y?: number) =>
      cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: x === undefined ? [] : [{ x, y: y! }] });
    const swipe = async (x: number, y: number, to: number) => {
      await touch('touchStart', x, y);
      for (let i = 1; i <= 8; i++) { await touch('touchMove', x, y + ((to - y) * i) / 8); await page.waitForTimeout(16); }
    };
    const top = () => page.evaluate(() => document.documentElement.scrollTop);
    await card(page, 'N12').scrollIntoViewIfNeeded();
    const c = await center(page, 'N12');
    const before = await top();
    await swipe(c.x, 500, 350);
    // Doigt arrêté avant d'être levé : pas d'élan qui ferait défiler la suite du test.
    await page.waitForTimeout(250);
    await touch('touchMove', c.x, 350);
    await touch('touchEnd');
    expect(await top()).toBeGreaterThan(before);
    expect(await names(page)).toBe(all.join(' '));

    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(400);
    const g = (await grip(page, 'N10').boundingBox())!;
    const onto = await center(page, 'N12');
    await swipe(g.x + 12, g.y + g.height / 2, onto.y + 4);
    await page.waitForTimeout(60);
    expect(await top()).toBe(0);
    await touch('touchEnd');
    expect(await names(page)).toBe(['N11', 'N12', 'N10', ...all.slice(3)].join(' '));

    // Au bord du bas, la page défile jusqu'à la dernière place, dans la colonne de droite.
    const h = (await grip(page, 'N11').boundingBox())!;
    await swipe(h.x + 12, h.y + h.height / 2, 690);
    await touch('touchMove', 330, 690);
    await expect.poll(() => page.locator('li[data-drag]').evaluate((e: HTMLElement) => e.style.order), { timeout: 10_000 }).toBe('30');
    await touch('touchEnd');
    expect((await names(page)).endsWith('N25 N11')).toBe(true);
    await card(page, 'N25').tap();
    await expect(card(page, 'N25')).toHaveAttribute('aria-current', 'true');
  });
});

test('menu élargi en grille : la carte se pose aussi d’une colonne à l’autre', async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 700 });
  await open(page, ['A1', 'B1', 'C1', 'D1', 'E1']);
  await page.evaluate(() => scrollTo(0, 0));
  const [a, b, c] = [await center(page, 'A1'), await center(page, 'B1'), await center(page, 'C1')];
  expect(b.y).toBe(a.y);
  const g = (await grip(page, 'C1').boundingBox())!;
  await page.mouse.move(g.x + 8, g.y + 20);
  await page.mouse.down();
  await page.mouse.move(g.x - 10, g.y + 20);
  await page.mouse.move(g.x - 10 + a.x - c.x, g.y + 20 + a.y - c.y, { steps: 6 });
  await page.waitForTimeout(60);
  await page.mouse.up();
  expect(await names(page)).toBe('C1 A1 B1 D1 E1');
});

test('bouton relâché hors de la page : le geste s’arrête sans rien déposer', async ({ page }) => {
  await open(page, ['A1', 'B1', 'C1']);
  await drag(page, 'A1', 'C1');
  await page.evaluate(() => dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: 0, clientX: 100, clientY: 300 })));
  await clean(page);
  await page.mouse.up();
  expect(await names(page)).toBe('A1 B1 C1');
  await drag(page, 'A1', 'C1');
  await page.mouse.up();
  expect(await names(page)).toBe('B1 C1 A1');
  // La carte déplacée garde le focus que l'appui lui a donné.
  await expect(card(page, 'A1')).toBeFocused();
});

test('déplacer une carte qui revient d’un glissement de côté : elle suit sans retard', async ({ page }) => {
  await open(page, ['A1', 'B1', 'C1']);
  const a = await center(page, 'A1');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y, { steps: 4 });
  await page.waitForTimeout(120);
  await page.mouse.up();
  await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y + 10);
  expect(await card(page, 'A1').evaluate((e) => e.style.transition)).toBe('none');
  await page.mouse.up();
  await expect(page.locator('.devices li')).toHaveCount(3);
});

test('clavier : page quittée pendant un déplacement, sans erreur ; il est annulé', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, ['A1', 'B1', 'C1']);
  await grip(page, 'A1').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  // Sans passer par la souris : le focus est encore sur la poignée quand la liste disparaît.
  await page.getByRole('button', { name: 'Paramètres', exact: true }).evaluate((b: HTMLElement) => b.click());
  await expect(page.locator('.devices')).toHaveCount(0);
  expect(errors).toEqual([]);
  await page.getByRole('button', { name: /^Revenir/ }).click();
  await expect(page.locator('.devices')).toBeVisible();
  expect(await names(page)).toBe('A1 B1 C1');
  await clean(page);
});
