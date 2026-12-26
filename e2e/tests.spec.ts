import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Plan de tests : répondre, lire le verdict, corriger, recharger, supposer une panne, imprimer. */
const project = JSON.parse(readFileSync('docs/exemples/lycee-koala.json', 'utf8'));
const errors = new WeakMap<Page, string[]>();

test.beforeEach(({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') list.push(m.text()); });
});
test.afterEach(({ page }) => expect(errors.get(page)).toEqual([]));

/** Un poste par VLAN d'accès du premier switch qui en a deux. */
function withHosts() {
  const p = structuredClone(project);
  const sw = p.devices.find((d: { access?: unknown[] }) => (d.access?.length ?? 0) > 1);
  p.hosts = sw.access.slice(0, 2).map((a: { ports: string; vlanId: number }, i: number) =>
    ({ id: `h${i}`, name: `PC-${a.vlanId}`, kind: 'pc', dhcp: true, ip: '', dns: '', link: { deviceId: sw.id, iface: a.ports.split(/[-,]/)[0] } }));
  delete p.tests;
  return { p, sw: sw.hostname as string, names: p.hosts.map((h: { name: string }) => h.name) as string[] };
}
async function open(page: Page, p: unknown) {
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Passer' });
  await expect(skip.or(page.getByLabel('Fichier projet')).first()).toBeAttached();
  if (await skip.isVisible()) await skip.click();
  await page.getByLabel('Fichier projet').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(p)) });
  await page.getByRole('button', { name: 'Tests', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tests' })).toBeVisible();
}

test('répondre, lire, modifier, recharger, supposer une panne, voir le trajet', async ({ page }) => {
  const { p, sw, names } = withHosts();
  await open(page, p);
  await expect(page.getByRole('table')).toHaveCount(0);
  const question = `${names[0]} vers ${names[1]}, ping`;
  await page.getByRole('button', { name: `Doit passer : ${question}` }).click();
  const row = page.getByRole('row').nth(1);
  await expect(row).toContainText('doit passer');
  await expect(row).toContainText(/conforme/);
  const passes = /✓/.test(await row.innerText());

  await page.getByRole('button', { name: 'Modifier le test 1' }).press('Enter');
  await expect(page.getByLabel('De', { exact: true })).toBeFocused();
  await page.getByRole('radio', { name: 'doit être bloqué' }).check({ force: true });
  await page.getByRole('button', { name: 'Enregistrer le test' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Modifier le test 1' })).toBeFocused();
  await expect(row).toContainText('doit être bloqué');
  if (passes) await expect(row).toContainText('✗ non conforme, passe');

  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByRole('button', { name: /Reprendre/ }).click();
  await page.getByRole('button', { name: 'Tests', exact: true }).click();
  await expect(row).toContainText(names[0]);
  await expect(row).toContainText('doit être bloqué');

  await page.getByLabel('Et si…').selectOption({ label: `${sw} éteint` });
  await expect(row).toContainText('par une panne');
  await expect(row).toContainText('change');
  await page.getByLabel('Et si…').selectOption('');
  await expect(row).not.toContainText('change');

  await page.getByRole('button', { name: 'Voir le trajet du test 1' }).click();
  await expect(page.getByRole('application', { name: 'Schéma du réseau' })).toBeVisible();
});

test('rapport imprimé : lui seul, en entier, même en thème sombre', async ({ page }) => {
  const { p, names } = withHosts();
  p.tests = names.map((_, i) => ({ id: `t${i}`, from: { kind: 'host', id: `h${i}`, name: names[i] }, to: { kind: 'internet' }, protocol: 'icmp', port: null, expect: 'pass' }));
  await open(page, p);
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  const report = page.locator('.net-report');
  await expect(report).toBeVisible();
  await expect(report.getByRole('columnheader')).toHaveText(['N°', 'De', 'Vers', 'Service', 'Attendu', 'Prévu', 'Commande à taper', 'Obtenu']);
  await expect(report).toHaveCSS('color', 'rgb(0, 0, 0)');
  await expect(page.locator('nav.side')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Imprimer le rapport' })).toBeHidden();
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  await expect(report).toHaveCount(0);
});
