import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Câble en brouillon, à la souris et au clavier, dans les deux vues : aucun port d'office, rien d'enregistré sans « Confirmer ». */
const base = JSON.parse(readFileSync('docs/exemples/lycee-koala.json', 'utf8'));
const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') list.push(m.text()); });
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

type View = 'Réseau' | 'Ports';
const node = (page: Page, name: string) => page.locator('.svelte-flow__node', { has: page.locator(`strong[title="${name}"]`) });
const jack = (page: Page, name: string, port: string) => node(page, name).locator(`[data-port="${port}"]`);
const cables = (page: Page) => page.locator('.svelte-flow__edge');
const card = (page: Page) => page.locator('form.draft');
const port = (page: Page, name: string) => card(page).getByLabel(`Port de ${name}`);
const confirm = (page: Page) => card(page).getByRole('button', { name: 'Confirmer' });
const aside = (page: Page) => page.locator('aside[aria-labelledby="schema-panel-title"]');

async function open(page: Page, view: View) {
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Passer' });
  await expect(skip.or(page.getByLabel('Fichier projet')).first()).toBeAttached();
  if (await skip.isVisible()) await skip.click();
  await page.getByLabel('Fichier projet').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(base)) });
  await page.getByRole('button', { name: 'Schéma' }).click();
  await page.getByRole('radio', { name: view }).check();
  await expect(cables(page)).toHaveCount(2);
  await page.waitForTimeout(700);
}
/** Le projet tel que le navigateur le garde, sans les places du dessin. */
const saved = (page: Page) => page.evaluate(() => {
  const all = Object.entries(localStorage).filter(([, v]) => v.includes('"devices"')).map(([, v]) => JSON.parse(v));
  return JSON.stringify(all.map((x) => (x.project ?? x).devices.map(({ pos: _p, facePos: _f, ...d }: Record<string, unknown>) => d)));
});
async function reload(page: Page) {
  await page.waitForTimeout(700);
  await page.reload();
  await page.getByRole('button', { name: /^Reprendre/ }).click();
  await page.getByRole('button', { name: 'Schéma' }).click();
  await page.waitForTimeout(700);
}
/** Choisit SW1 puis SW2, sans désigner de port : par la touche L, puis un clic sur l'arrivée. */
async function start(page: Page) {
  await node(page, 'SW1').focus();
  await page.keyboard.press('l');
  await node(page, 'SW2').locator('strong').click();
  await expect(card(page)).toBeVisible();
}
/** Un endroit vide du dessin. */
async function empty(page: Page) {
  const spot = await page.evaluate(() => {
    const r = document.querySelector('.schema')!.getBoundingClientRect();
    for (let y = r.top + 90; y < r.bottom - 90; y += 20) for (let x = r.left + 30; x < r.right - 90; x += 20) {
      if (document.elementFromPoint(x, y)?.classList.contains('svelte-flow__pane')) return { x, y };
    }
    throw new Error('aucun endroit vide');
  });
  await page.mouse.click(spot.x, spot.y);
}

for (const view of ['Réseau', 'Ports'] as const) {
  test(`${view} : aucun port d’office, et cliquer ailleurs, « Annuler », Échap ou changer d’onglet ne laissent rien`, async ({ page }) => {
    await open(page, view);
    const before = await saved(page);
    const leave: [string, () => Promise<void>][] = [
      ['clic dans le vide', () => empty(page)],
      ['« Annuler »', () => card(page).getByRole('button', { name: 'Annuler' }).click()],
      ['Échap', () => page.keyboard.press('Escape')],
      ['autre équipement', async () => { const b = (await node(page, 'R1').boundingBox())!; await page.mouse.click(b.x + b.width - 25, b.y + 6); }],
      ['autre vue', () => page.getByRole('radio', { name: view === 'Ports' ? 'Réseau' : 'Ports' }).check()],
    ];
    for (const [name, act] of leave) {
      await page.getByRole('radio', { name: view }).check();
      await page.waitForTimeout(500);
      await start(page);
      await expect(port(page, 'SW1'), name).toHaveValue('');
      await expect(port(page, 'SW2'), name).toHaveValue('');
      await expect(card(page)).toContainText('Choisis le port de SW1 et celui de SW2');
      await expect(confirm(page)).toBeDisabled();
      await port(page, 'SW1').selectOption('Fa0/23');
      await expect(confirm(page)).toBeDisabled();
      await expect(page.locator('.draft-line path')).toHaveCSS('stroke-dasharray', '8px, 6px');
      await act();
      await expect(card(page), name).toHaveCount(0);
      await expect(page.locator('.draft-line'), name).toHaveCount(0);
      await expect(cables(page), name).toHaveCount(2);
    }
    expect(await saved(page)).toBe(before);
  });

  test(`${view} : ouvrir un formulaire ou recharger avec un brouillon ouvert ne laisse rien`, async ({ page }) => {
    await open(page, view);
    const before = await saved(page);
    await start(page);
    await page.locator('.card', { hasText: 'SW2' }).click();
    await page.getByRole('button', { name: 'Schéma' }).click();
    await expect(card(page)).toHaveCount(0);
    // Rechargement, brouillon ouvert et complet mais pas confirmé.
    await page.waitForTimeout(500);
    await start(page);
    await port(page, 'SW1').selectOption('Fa0/23');
    await port(page, 'SW2').selectOption('Fa0/24');
    await expect(confirm(page)).toBeEnabled();
    await reload(page);
    await expect(card(page)).toHaveCount(0);
    await expect(cables(page)).toHaveCount(2);
    expect(await saved(page)).toBe(before);
  });

  test(`${view} : choisir les ports, confirmer, retrouver le câble dans les deux vues et après rechargement`, async ({ page }) => {
    await open(page, view);
    await start(page);
    if (view === 'Ports') {
      // Sur le dessin : les clics sur les ports remplissent le brouillon sans l'annuler ; un port occupé est refusé.
      await jack(page, 'SW2', 'Gi0/1').click();
      await expect(page.locator('.bubble.refused')).toContainText('déjà occupé : relié à SW1 Gi0/2');
      await expect(port(page, 'SW2')).toHaveValue('');
      await jack(page, 'SW2', 'Fa0/24').click();
      await expect(port(page, 'SW2')).toHaveValue('Fa0/24');
      await jack(page, 'SW1', 'Fa0/23').click();
    } else {
      await expect(port(page, 'SW2').locator('optgroup[label="Occupés"] option')).toHaveText(['Gi0/1 (relié à SW1 Gi0/2)']);
      await expect(port(page, 'SW2').locator('option', { hasText: 'Gi0/1 (' })).toBeDisabled();
      await port(page, 'SW2').selectOption('Fa0/24');
      await port(page, 'SW1').selectOption('Fa0/23');
    }
    await expect(cables(page)).toHaveCount(2);
    await confirm(page).click();
    await expect(card(page)).toHaveCount(0);
    const cable = page.getByRole('button', { name: 'Trunk entre SW1 Fa0/23 et SW2 Fa0/24' });
    for (const v of ['Ports', 'Réseau'] as const) {
      await page.getByRole('radio', { name: v }).check();
      await expect(cables(page)).toHaveCount(3);
      await expect(cable).toHaveCount(1);
    }
    await reload(page);
    await expect(cable).toHaveCount(1);
    await page.getByRole('radio', { name: 'Ports' }).check();
    await expect(cable).toHaveCount(1);
  });

  test(`${view} : câble existant modifié puis abandonné, l’ancien est intact ; confirmé, il change`, async ({ page }) => {
    await open(page, view);
    const before = await saved(page);
    const old = page.getByRole('button', { name: /^Trunk entre SW1 Gi0\/2 et SW2 Gi0\/1/ });
    const edit = async () => {
      await old.focus();
      await page.keyboard.press('Enter');
      await aside(page).getByRole('button', { name: 'Changer les ports ou l’usage' }).click();
      await expect(port(page, 'SW1')).toHaveValue('Gi0/2');
      await expect(confirm(page)).toBeDisabled();
      await port(page, 'SW1').selectOption('Fa0/23');
      await expect(confirm(page)).toBeEnabled();
    };
    for (const act of [() => empty(page), () => card(page).getByRole('button', { name: 'Annuler' }).click(), () => page.keyboard.press('Escape'), () => page.keyboard.press('Control+z')]) {
      await edit();
      await act();
      await expect(card(page)).toHaveCount(0);
      await expect(old).toHaveCount(1);
    }
    await edit();
    await reload(page);
    await expect(old).toHaveCount(1);
    expect(await saved(page)).toBe(before);
    await edit();
    await confirm(page).click();
    await expect(old).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Trunk entre SW1 Fa0\/23 et SW2 Gi0\/1/ })).toHaveCount(1);
    await expect(cables(page)).toHaveCount(2);
  });
}

for (const width of [1280, 1024]) test(`fenêtre de ${width} px : la carte reste entière dans le dessin${width > 1024 ? ', sans couvrir d’équipement' : ''}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 768 });
  await open(page, 'Réseau');
  await start(page);
  await page.waitForTimeout(200);
  const [c, s, ...nodes] = await Promise.all([card(page), page.locator('.schema'), node(page, 'SW1'), node(page, 'SW2'), node(page, 'R1')].map(async (l) => (await l.boundingBox())!));
  expect(c.x).toBeGreaterThanOrEqual(s.x);
  expect(c.x + c.width).toBeLessThanOrEqual(s.x + s.width);
  expect(c.y + c.height).toBeLessThanOrEqual(s.y + s.height);
  if (width > 1024) for (const n of nodes) expect(c.x < n.x + n.width && n.x < c.x + c.width && c.y < n.y + n.height && n.y < c.y + c.height).toBe(false);
});

test('flèche « Annuler » de la barre, câble en cours : seul le câble est oublié', async ({ page }) => {
  await open(page, 'Ports');
  await page.getByTitle('Nom du projet', { exact: true }).fill('Renommé');
  await page.getByRole('button', { name: /^Trunk entre SW1 Gi0\/2 et SW2 Gi0\/1/ }).focus();
  await page.keyboard.press('Enter');
  await aside(page).getByRole('button', { name: 'Changer les ports ou l’usage' }).click();
  await expect(card(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Annuler : câble en cours' }).click();
  await expect(card(page)).toHaveCount(0);
  await expect(page.getByTitle('Nom du projet', { exact: true })).toHaveValue('Renommé');
  await page.getByRole('button', { name: 'Annuler : Nom du projet' }).click();
  await expect(page.getByTitle('Nom du projet', { exact: true })).not.toHaveValue('Renommé');
});
