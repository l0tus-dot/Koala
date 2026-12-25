import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Un port ne reçoit qu'un câble : passage par un port pris, et « Annuler » après un recâblage. */
const base = JSON.parse(readFileSync('docs/exemples/lycee-koala.json', 'utf8'));
const device = (p: any, name: string) => p.devices.find((d: any) => d.hostname === name);

async function open(page: Page, project: object) {
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Passer' });
  await expect(skip.or(page.getByLabel('Fichier projet')).first()).toBeAttached();
  if (await skip.isVisible()) await skip.click();
  await page.getByLabel('Fichier projet').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await expect(page.locator('.side')).toBeVisible();
}
/** Câbles du brouillon : « SW1 Gi0/2 > SW2 Gi0/1 », un par bout qui le décrit. */
async function links(page: Page): Promise<string[]> {
  await page.waitForTimeout(700); // le brouillon s'enregistre après un court délai
  const p = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('koala:draft')!); return d.project ?? d; });
  const name = (id: string) => p.devices.find((d: any) => d.id === id)?.hostname;
  return p.devices.flatMap((d: any) => [...(d.trunks ?? []), ...(d.interfaces ?? []), ...(d.roas ? [d.roas] : [])]
    .filter((x: any) => x.link).map((x: any) => `${d.hostname} ${x.iface} > ${name(x.link.deviceId)} ${x.link.iface}`)).sort();
}
async function trunks(page: Page, name: string) {
  await page.locator('.side .card', { hasText: name }).click();
  await page.locator('.editor').getByText('Trunks', { exact: true }).first().click();
}

test('trunk passé par un port déjà pris : le câble de l’autre équipement ne bouge pas', async ({ page }) => {
  await open(page, base);
  const before = await links(page);
  await trunks(page, 'SW1');
  const port = page.getByLabel('Interface du trunk 1', { exact: true });
  await port.selectOption('Gi0/2');
  await port.selectOption('Fa0/24');
  expect(await links(page)).toEqual(before.map((l) => l.replace('SW1 Gi0/1', 'SW1 Fa0/24')).sort());
});

test('« Annuler » une coupure après avoir recâblé le port : pas de second câble, et Koala le dit', async ({ page }) => {
  const p = structuredClone(base);
  p.devices.push({ ...structuredClone(device(p, 'SW2')), id: 'sw3', hostname: 'SW3', mgmt: undefined, trunks: [] });
  await open(page, p);
  await page.getByRole('button', { name: 'Schéma' }).click();
  const cable = page.locator('.svelte-flow__edge[aria-label*="SW2"]');
  await cable.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Delete');
  await expect(cable).toHaveCount(0);
  await trunks(page, 'SW1');
  await page.getByLabel('Équipement relié au trunk 2', { exact: true }).selectOption({ label: 'SW3' });
  await page.getByLabel('Équipement relié au trunk 2', { exact: true }).locator('xpath=ancestor::*[contains(@class,"entry")][1]').locator('select').last().selectOption('Gi0/1');
  const now = await links(page);
  expect(now).toContain('SW3 Gi0/1 > SW1 Gi0/2');
  await page.locator('[data-toast]', { hasText: 'supprimé' }).getByRole('button', { name: /^Annuler/ }).click();
  await expect(page.getByText(/Le câble n’est pas revenu/).first()).toBeVisible();
  expect(await links(page)).toEqual(now);
});

test('dupliquer un équipement placé : la copie a sa place à elle, sans câble, et le plan de câblage suit le schéma', async ({ page }) => {
  await open(page, base);
  const side = page.locator('.side');
  await side.getByRole('button', { name: 'Schéma' }).click();
  await page.getByRole('button', { name: 'Organiser' }).click();
  await side.locator('.card', { hasText: 'SW2' }).click();
  const before = await links(page);
  await page.locator('.editor').getByRole('button', { name: /^Dupliquer/ }).click();
  expect(await links(page)).toEqual(before);
  await side.getByRole('button', { name: 'Schéma' }).click();
  await expect(page.locator('.svelte-flow__node')).toHaveCount(4);
  await expect.poll(async () => {
    const boxes = await page.locator('.svelte-flow__node').evaluateAll((l) => l.map((x) => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
    return boxes.some((a, i) => boxes.some((b, j) => i < j && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]));
  }).toBe(false);
  const plan = async (n: number) => {
    await side.getByRole('button', { name: /^Configurations/ }).click();
    await expect(page.locator('.editor').getByText(`Plan de câblage (${n} câble${n > 1 ? 's' : ''})`)).toBeVisible();
  };
  await plan(2);
  await side.getByRole('button', { name: 'Schéma' }).click();
  await page.locator('.svelte-flow__edge[aria-label*="SW2"]').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Delete');
  await plan(1);
});

test('page « Configurations » : la ligne d’un équipement tient d’un bloc, avec ou sans alerte', async ({ page }) => {
  const p = structuredClone(base);
  device(p, 'SW2').security.enableSecret = '';
  device(p, 'SW2').security.passwordsEnabled = true;
  await open(page, p);
  await page.locator('.side').getByRole('button', { name: /^Configurations/ }).click();
  const bars = page.locator('.device .bar');
  await expect(bars.first()).toBeVisible();
  await expect(bars.filter({ hasText: /alerte|avertissement|erreur/i }).first()).toBeVisible();
  for (const bar of await bars.all()) expect(await bar.evaluate((e) => getComputedStyle(e).display)).toBe('flex');
});
