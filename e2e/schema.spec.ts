import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Le schéma à la souris et au clavier, jusqu'au rechargement : gestes, géométrie et enregistrement que jsdom n'a pas. */
const base = JSON.parse(readFileSync('docs/exemples/lycee-koala.json', 'utf8'));
const errors = new WeakMap<Page, string[]>();

test.beforeEach(({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') list.push(m.text()); });
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

async function open(page: Page, project: object) {
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Passer' });
  await expect(skip.or(page.getByLabel('Fichier projet')).first()).toBeAttached();
  if (await skip.isVisible()) await skip.click();
  await page.getByLabel('Fichier projet').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await page.getByRole('button', { name: 'Schéma' }).click();
  await expect(page.getByRole('application', { name: 'Schéma du réseau' })).toBeVisible();
}
const empty = { ...base, devices: [] };
const node = (page: Page, name: string) => page.locator('.svelte-flow__node', { has: page.locator(`strong[title="${name}"]`) });
const cables = (page: Page) => page.locator('.svelte-flow__edge');
const panel = (page: Page) => page.locator('aside[aria-labelledby="schema-panel-title"]');
const box = async (page: Page, name: string) => (await node(page, name).boundingBox())!;
/** Place d'un équipement par rapport à un autre, à l'échelle du dessin : le recadrage n'y change rien. */
async function gap(page: Page, a: string, b: string) {
  const [p, q] = [await box(page, a), await box(page, b)];
  return { x: Math.round(((q.x - p.x) / p.width) * 200), y: Math.round(((q.y - p.y) / p.width) * 200) };
}
/** Tire un câble du bord de from jusqu'à un point. */
async function pull(page: Page, from: string, to: { x: number; y: number }, drop = true) {
  await node(page, from).hover();
  const b = (await node(page, from).locator('.pull[data-handlepos="right"]').boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 40, b.y + 30, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 8 });
  if (drop) await page.mouse.up();
}
const middle = async (page: Page, name: string) => { const b = await box(page, name); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
/** Ports du câble en cours, puis « Confirmer ». */
async function confirm(page: Page, ports: Record<string, string>) {
  const card = page.locator('form.draft');
  for (const [name, port] of Object.entries(ports)) await card.getByLabel(`Port de ${name}`).selectOption(port);
  await card.getByRole('button', { name: 'Confirmer' }).click();
  await expect(card).toHaveCount(0);
}
const settled = (page: Page) => page.waitForTimeout(800);

test('aide souris et clavier : chaque description a toute la largeur du panneau, sans texte coupé ni chevauchement', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, base);
  await page.getByRole('radio', { name: 'Ports' }).check();
  const help = panel(page).locator('details', { hasText: 'Souris et clavier' });
  await help.locator('summary').click();
  const faults = await help.locator('dl').evaluate((dl) => [...dl.children].filter((e, i, all) => {
    const [r, next] = [e.getBoundingClientRect(), all[i + 1]?.getBoundingClientRect()];
    return r.width < dl.clientWidth - 1 || e.scrollWidth > e.clientWidth || (next && next.top < r.bottom - 0.5);
  }).map((e) => e.textContent));
  expect(faults).toEqual([]);
});

test('créer, relier, modifier, déplacer, recharger, supprimer, annuler', async ({ page }) => {
  await open(page, empty);
  await page.getByRole('button', { name: 'Poser un switch' }).click();
  await expect(node(page, 'SW1')).toBeVisible();

  // Câble lâché dans le vide : le second équipement se crée là, et son câble attend ses ports.
  const a = await box(page, 'SW1');
  await pull(page, 'SW1', { x: a.x + 300, y: a.y + 260 });
  await page.getByRole('menuitem', { name: 'Switch' }).click();
  await expect(node(page, 'SW2')).toBeVisible();
  await expect(cables(page)).toHaveCount(0);
  await confirm(page, { SW1: 'Gi0/1', SW2: 'Gi0/1' });
  await expect(cables(page)).toHaveCount(1);

  // Un routeur posé seul, puis relié en tirant un trait jusqu'à lui ; pendant le geste, le schéma dit ce qui sera fait.
  await page.getByRole('toolbar').getByRole('button', { name: 'Routeur' }).click();
  await expect(node(page, 'R1')).toBeVisible();
  await settled(page);
  await pull(page, 'SW1', await middle(page, 'R1'), false);
  await expect(page.locator('.bubble')).toContainText('SW1 vers R1, ports à choisir ensuite');
  await page.mouse.up();
  await confirm(page, { SW1: 'Gi0/2', R1: 'Gi0/0' });
  await expect(cables(page)).toHaveCount(2);
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('SW1 – R1');

  // Modifier le câble : VLAN qui passent, puis port.
  await panel(page).getByRole('checkbox', { name: /^10 / }).check({ force: true });
  await expect(cables(page).filter({ hasText: 'VLAN 10' })).toHaveCount(1);
  await panel(page).getByRole('button', { name: 'Changer les ports ou l’usage' }).click();
  await confirm(page, { SW1: 'Fa0/7' });
  await expect(cables(page).filter({ hasText: 'Fa0/7' })).toHaveCount(1);

  // Déplacer, recharger : places et câbles sont toujours là.
  const r = await middle(page, 'R1');
  await page.mouse.move(r.x, r.y);
  await page.mouse.down();
  await page.mouse.move(r.x - 60, r.y + 40, { steps: 5 });
  await page.mouse.move(r.x - 180, r.y + 130, { steps: 5 });
  await page.mouse.up();
  await settled(page);
  const before = [await gap(page, 'SW1', 'SW2'), await gap(page, 'SW1', 'R1')];
  await page.reload();
  await page.getByRole('button', { name: /^Reprendre/ }).click();
  await page.getByRole('button', { name: 'Schéma' }).click();
  await settled(page);
  expect([await gap(page, 'SW1', 'SW2'), await gap(page, 'SW1', 'R1')]).toEqual(before);
  await expect(cables(page)).toHaveCount(2);
  await expect(cables(page).filter({ hasText: 'Fa0/7' })).toHaveCount(1);

  // Supprimer un équipement relié : ses câbles sont nommés d'abord.
  await node(page, 'SW1').click();
  await page.keyboard.press('Delete');
  const ask = page.getByRole('dialog');
  await expect(ask).toContainText('2 câbles partent avec');
  await expect(ask).toContainText('Fa0/7 vers R1');
  await ask.getByRole('button', { name: 'Supprimer' }).click();
  await expect(node(page, 'SW1')).toHaveCount(0);
  await expect(cables(page)).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(node(page, 'SW1')).toBeVisible();
  await expect(cables(page)).toHaveCount(2);
  await page.keyboard.press('Control+y');
  await expect(node(page, 'SW1')).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(cables(page)).toHaveCount(2);
});

test('synchronisé dans les deux sens avec les formulaires', async ({ page }) => {
  await open(page, base);
  await expect(cables(page)).toHaveCount(2);
  // Du formulaire vers le schéma.
  await page.locator('.card', { hasText: 'SW2' }).click();
  await page.getByLabel('Hostname').fill('ETAGE-2');
  await page.getByRole('button', { name: 'Schéma' }).click();
  await expect(node(page, 'ETAGE-2')).toBeVisible();
  await expect(cables(page)).toHaveCount(2);
  // Du schéma vers le formulaire et le menu.
  await node(page, 'ETAGE-2').click();
  await panel(page).getByLabel('Nom', { exact: true }).fill('ETAGE-3');
  await expect(page.locator('.card', { hasText: 'ETAGE-3' })).toBeVisible();
  await panel(page).getByRole('button', { name: 'Ouvrir son formulaire' }).click();
  await expect(page.getByLabel('Hostname')).toHaveValue('ETAGE-3');
});

test('tout au clavier : choisir, déplacer, relier, refuser, débrancher, annuler', async ({ page }) => {
  await open(page, base);
  await settled(page);
  const start = await gap(page, 'R1', 'SW2');
  await node(page, 'SW2').focus();
  await page.keyboard.press('Enter');
  await expect(panel(page).getByRole('heading', { level: 2 })).toHaveText('SW2');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await gap(page, 'R1', 'SW2')).x).toBe(start.x + 20);
  await expect(page.getByRole('button', { name: 'Annuler : Déplacement de SW2' })).toBeEnabled();
  // L, puis Entrée sur l'arrivée.
  await page.keyboard.press('l');
  await expect(page.locator('.strip')).toContainText('Câble depuis SW2');
  await node(page, 'SW1').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Port de SW2')).toBeFocused();
  await confirm(page, { SW2: 'Gi0/2', SW1: 'Fa0/24' });
  await expect(cables(page)).toHaveCount(3);
  // Deux câbles entre les mêmes équipements : distincts, chacun se choisit.
  const twins = page.getByRole('button', { name: /^Trunk entre SW1 .* et SW2/ });
  await expect(twins).toHaveCount(2);
  await twins.nth(0).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.cable.selected')).toHaveCount(1);
  await page.keyboard.press('Delete');
  await expect(cables(page)).toHaveCount(2);
  await page.keyboard.press('Control+z');
  await expect(cables(page)).toHaveCount(3);
  // Refus : la raison s'affiche à côté.
  await node(page, 'SW2').focus();
  await page.keyboard.press('l');
  await page.keyboard.press('Enter');
  await expect(page.locator('.strip')).toHaveCount(0);
  await expect(cables(page)).toHaveCount(3);
});

test('câble refusé : la cible l’annonce et rien n’est créé', async ({ page }) => {
  const devices = structuredClone(base.devices);
  devices.find((d: { hostname: string }) => d.hostname === 'SW2').model = 'inconnu';
  await open(page, { ...base, devices });
  await settled(page);
  await pull(page, 'R1', await middle(page, 'SW2'), false);
  await expect(page.locator('.bubble.refused')).toContainText('SW2 a un modèle inconnu');
  await page.mouse.up();
  await expect(page.locator('.bubble.refused')).toBeVisible();
  await expect(cables(page)).toHaveCount(2);
});

test('enregistrement refusé par le navigateur : l’équipement revient à sa place, et c’est dit', async ({ page }) => {
  await open(page, base);
  await settled(page);
  const before = await gap(page, 'R1', 'SW2');
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('plein', 'QuotaExceededError'); }; });
  await node(page, 'SW2').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.toast', { hasText: 'elle est annulée' })).toBeVisible();
  await expect.poll(() => gap(page, 'R1', 'SW2')).toEqual(before);
});

test('chercher, filtrer sans résultat, simuler une panne, exporter', async ({ page }) => {
  await open(page, base);
  await page.getByLabel('Chercher un équipement ou une machine').fill('sw2');
  await expect(page.locator('.plate.dim')).toHaveCount(2);
  await page.getByLabel('Chercher un équipement ou une machine').fill('');
  await page.getByLabel('Mettre en avant').selectOption('has:rip');
  await expect(page.getByText('Aucun équipement ne correspond.')).toBeVisible();
  await page.getByRole('button', { name: 'Tout montrer' }).click();
  await node(page, 'SW1').click();
  await panel(page).getByRole('button', { name: 'Simuler sa panne' }).click();
  await expect(panel(page)).toContainText('1 équipement serait coupé');
  await expect(node(page, 'SW2')).toContainText('Coupé');
  await expect(page.locator('.svelte-flow__node')).toHaveCount(3);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exporter l’image' }).click()]);
  expect(file.suggestedFilename()).toMatch(/-schema\.png$/);
  const png = readFileSync(await file.path());
  // Largeur et hauteur lues dans l'en-tête du PNG : deux pixels par unité du dessin, marges comprises.
  expect(png.readUInt32BE(16)).toBe((200 + 120) * 2);
  expect(png.readUInt32BE(20)).toBeGreaterThan(800);
});

test('relier depuis le formulaire : une phrase, les deux bouts écrits, le schéma suit', async ({ page }) => {
  const sw = { ...structuredClone(base.devices[2]), id: 'neuf', hostname: 'SW3', access: [], trunks: [{ iface: 'Gi0/1', allowedVlans: [10, 20], nativeVlan: 1 }] };
  delete sw.mgmt;
  await open(page, { ...base, devices: [...base.devices, sw] });
  await page.locator('.card', { hasText: 'SW3' }).click();
  const device = page.getByRole('combobox', { name: 'Équipement relié au trunk 1' });
  if (!(await device.isVisible())) await page.locator('.tabs').getByText('Trunks').click();
  const cable = page.locator('.cable', { has: device });

  // Impossible : la raison, et la phrase reste sur « rien ».
  await device.selectOption({ label: 'R1' });
  await expect(cable).toContainText('R1 a déjà son router-on-a-stick');
  await expect(device).toHaveValue('');

  await device.selectOption({ label: 'SW1' });
  const port = page.getByRole('combobox', { name: 'Interface reliée au trunk 1' });
  await expect(port).toHaveValue('');
  await expect(cable).toContainText('Pas encore enregistré : choisis le port de SW1.');
  expect(await port.locator('option').allTextContents()).not.toContain('Gi0/1');
  await port.selectOption('Fa0/24');
  await expect(cable).toContainText('Écrit des deux côtés : Trunk, VLAN 10, 20.');
  await expect(page.locator('.card', { hasText: 'SW1' })).toContainText('Prêt');

  await page.getByRole('button', { name: 'Schéma' }).click();
  await expect(page.getByRole('button', { name: /^Trunk entre (SW1 .* et SW3|SW3 .* et SW1)/ })).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(page.getByRole('button', { name: /^Trunk entre (SW1 .* et SW3|SW3 .* et SW1)/ })).toHaveCount(0);
});

test('changer de modèle : ports renommés, câbles gardés dans le schéma, puis Ctrl+Z', async ({ page }) => {
  await open(page, base);
  const before = await cables(page).count();
  await page.locator('.card', { hasText: 'SW1' }).click();
  await page.locator('.tabs').getByText('Général').click();
  await page.getByRole('radio', { name: /^3650-24PS/ }).check();
  await expect(page.getByText('22 ports renommés', { exact: true })).toBeVisible();
  await expect(page.getByText(/le 3650 arrive éteint/).first()).toBeVisible();

  const links = () => page.evaluate(() => {
    const p = JSON.parse(Object.values(localStorage).find((v) => v.includes('"devices"'))!);
    const { devices } = p.project ?? p;
    return devices.flatMap((d: { trunks?: { iface: string; link?: { iface: string } }[] }) => d.trunks ?? []).map((t: { iface: string; link?: { iface: string } }) => `${t.iface} > ${t.link?.iface}`);
  });
  await expect.poll(links).toEqual(['Gi1/1/1 > Gi0/0', 'Gi1/1/2 > Gi0/1', 'Gi0/1 > Gi1/1/2']);
  await page.getByRole('button', { name: 'Schéma' }).click();
  await expect(cables(page)).toHaveCount(before);
  await page.keyboard.press('Control+z');
  await expect.poll(links).toEqual(['Gi0/1 > Gi0/0', 'Gi0/2 > Gi0/1', 'Gi0/1 > Gi0/2']);
  await expect(cables(page)).toHaveCount(before);
});
