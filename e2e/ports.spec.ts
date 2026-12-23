import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';

/** Vue « Ports » du schéma : chaque câble au bon port, à l'écran et après rechargement. */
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
  await page.getByRole('radio', { name: 'Ports' }).check();
  await page.waitForTimeout(500);
}
const node = (page: Page, name: string) => page.locator('.svelte-flow__node', { has: page.locator(`strong[title="${name}"]`) });
const jack = (page: Page, name: string, port: string) => node(page, name).locator(`[data-port="${port}"]`);
const cables = (page: Page) => page.locator('.svelte-flow__edge');
const middle = async (l: Locator) => { const b = (await l.boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(500);
}
const link = async (page: Page, [a, p]: [string, string], [b, q]: [string, string]) => drag(page, await middle(jack(page, a, p)), await middle(jack(page, b, q)));
const confirm = async (page: Page) => { await page.getByRole('button', { name: 'Confirmer' }).click(); await page.waitForTimeout(400); };

/**
 * Pour chaque câble, points dessinés (port, bord de façade, courbe) ramenés à l'écran : chaque bout touche son port, et la
 * courbe commence là où finit la partie posée sur la façade.
 */
async function attached(page: Page): Promise<{ from: string; to: string; gaps: number[] }[]> {
  return page.evaluate(() => {
    const on = (path: SVGPathElement, at: number) => { const p = path.getPointAtLength(at).matrixTransform(path.getScreenCTM()!); return { x: p.x, y: p.y }; };
    const stubs = [...document.querySelectorAll<SVGPathElement>('.stubs .sheath')].map((p) => {
      const start = on(p, 0);
      const jacks = [...p.closest('.svelte-flow__node')!.querySelectorAll<HTMLElement>('[data-jack]')];
      const gap = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return Math.hypot(Math.max(r.left - start.x, 0, start.x - r.right), Math.max(r.top - start.y, 0, start.y - r.bottom)); };
      const best = jacks.sort((a, b) => gap(a) - gap(b))[0];
      return { name: `${p.closest('.svelte-flow__node')!.querySelector('strong')!.title} ${best.dataset.port ?? '?'}`, used: best.matches('.used, .missing'), gap: gap(best), end: on(p, p.getTotalLength()) };
    });
    return [...document.querySelectorAll<SVGPathElement>('.svelte-flow__edge .sheath')].map((p) => {
      const ends = [on(p, 0), on(p, p.getTotalLength())].map((q) => stubs.map((s) => ({ ...s, far: Math.hypot(s.end.x - q.x, s.end.y - q.y) })).sort((a, b) => a.far - b.far)[0]);
      return { from: ends[0].name, to: ends[1].name, gaps: ends.flatMap((e) => [e.far, e.gap, e.used ? 0 : 99]).map((n) => Math.round(n * 10) / 10) };
    });
  });
}
async function wired(page: Page, want: string[]) {
  const got = await attached(page);
  expect(got.map((g) => [g.from, g.to].sort().join(' ~ ')).sort()).toEqual(want.map((w) => w.split(' ~ ').sort().join(' ~ ')).sort());
  for (const g of got) for (const n of g.gaps) expect(n).toBeLessThan(2.5);
}

test('poser, relier port à port, refuser, déplacer, recharger', async ({ page }) => {
  await open(page, { ...base, devices: [] });
  // Les mêmes types au menu de gauche et dans les outils du schéma, qui a les machines en plus ; chacun pose un équipement avec ses ports.
  const tools = page.getByRole('toolbar', { name: 'Outils du schéma' });
  const rail = page.locator('.rail-add');
  const types = (await rail.allInnerTexts()).map((t) => t.replace(/^\+ /, ''));
  expect((await tools.locator('.add').allInnerTexts()).map((t) => t.replace(/^\+\s*/, ''))).toEqual([...types, 'Machine']);
  for (const t of types) await tools.getByRole('button', { name: t, exact: true }).click();
  await rail.first().click();
  await expect(page.locator('.svelte-flow__node')).toHaveCount(3);
  await expect(page.locator('.device-icon')).toHaveCount(3 + 3 + types.length + 1);
  await expect(node(page, 'SW1').locator('[data-port]')).toHaveCount(26);
  await expect(node(page, 'R1').locator('[data-port]')).toHaveText(await node(page, 'R1').locator('[data-port]').evaluateAll((l) => l.map((x) => (x as HTMLElement).dataset.port!)));
  await page.getByRole('button', { name: 'Organiser' }).click();
  await page.waitForTimeout(900);

  await link(page, ['SW1', 'Gi0/1'], ['R1', 'Gi0/0']);
  await confirm(page);
  await link(page, ['SW1', 'Fa0/24'], ['SW2', 'Fa0/3']);
  await confirm(page);
  const want = ['SW1 Gi0/1 ~ R1 Gi0/0', 'SW1 Fa0/24 ~ SW2 Fa0/3'];
  await wired(page, want);

  // Port occupé : refusé et expliqué, à l'arrivée comme au départ. Rien ne change.
  await link(page, ['SW2', 'Fa0/5'], ['SW1', 'Gi0/1']);
  await expect(page.locator('.bubble.refused')).toHaveText('Gi0/1 de SW1 est déjà occupé.');
  await link(page, ['SW1', 'Fa0/24'], ['SW2', 'Fa0/6']);
  await expect(page.locator('.bubble.refused')).toContainText('Fa0/24 de SW1 est déjà occupé');
  await wired(page, want);

  // Le câble suit l'équipement.
  const at = await middle(node(page, 'SW2').locator('strong'));
  const before = (await node(page, 'SW2').boundingBox())!;
  await drag(page, at, { x: at.x - 60, y: at.y + 70 });
  expect((await node(page, 'SW2').boundingBox())!.y).toBeGreaterThan(before.y + 40);
  await wired(page, want);
  const place = async () => { const [a, b] = [(await node(page, 'SW1').boundingBox())!, (await node(page, 'SW2').boundingBox())!]; return [(b.x - a.x) / a.width, (b.y - a.y) / a.width].map((n) => Math.round(n * 100)); };
  const spot = await place();

  await page.waitForTimeout(700);
  await page.reload();
  const resume = page.getByRole('button', { name: /Reprendre|Continuer/ });
  await expect(resume.or(page.getByRole('button', { name: 'Schéma' })).first()).toBeVisible();
  if (await resume.isVisible()) await resume.click();
  if (!(await page.locator('.schema').isVisible())) await page.getByRole('button', { name: 'Schéma' }).click();
  await expect(page.getByRole('radio', { name: 'Ports' })).toBeChecked();
  await page.waitForTimeout(600);
  await wired(page, want);
  expect(await place()).toEqual(spot);

  // L'autre vue a gardé ses propres places et les mêmes câbles.
  await page.getByRole('radio', { name: 'Réseau' }).check();
  await expect(cables(page)).toHaveCount(2);
  await expect(page.locator('[data-port]')).toHaveCount(0);
});

test('lire un câble et un port au survol et au clic ; relier en deux clics', async ({ page }) => {
  await open(page, base);
  await wired(page, ['SW1 Gi0/1 ~ R1 Gi0/0', 'SW1 Gi0/2 ~ SW2 Gi0/1']);
  await jack(page, 'SW2', 'Gi0/1').hover();
  await expect(page.locator('.tip')).toContainText('SW2 port Gi0/1 → SW1 port Gi0/2');
  await expect(page.locator('.jack.lit')).toHaveCount(2);
  await jack(page, 'SW1', 'Fa0/5').hover();
  await expect(page.locator('.tip')).toContainText('SW1 port Fa0/5 : libre');
  await expect(page.locator('.tip')).toContainText('VLAN 20');
  // Au milieu du câble lui-même.
  const p = await page.locator('.svelte-flow__edge .sheath').last().evaluate((el) => {
    const path = el as SVGPathElement;
    const q = path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM()!);
    return { x: q.x, y: q.y };
  });
  await page.mouse.move(p.x, p.y, { steps: 3 });
  await expect(page.locator('.tip')).toContainText('→');
  await expect(page.locator('.jack.lit')).toHaveCount(2);
  await page.mouse.click(p.x, p.y);
  await expect(page.locator('.strip')).toContainText('→');
  await page.mouse.click(320, 820);

  await jack(page, 'SW1', 'Fa0/23').click();
  await expect(page.locator('.strip')).toContainText('Câble depuis SW1 port Fa0/23');
  await jack(page, 'SW2', 'Gi0/2').click();
  await confirm(page);
  await wired(page, ['SW1 Gi0/1 ~ R1 Gi0/0', 'SW1 Gi0/2 ~ SW2 Gi0/1', 'SW1 Fa0/23 ~ SW2 Gi0/2']);
  await page.keyboard.press('Control+z');
  await expect(cables(page)).toHaveCount(2);
});

test('ancien schéma : port non défini signalé, puis choisi ; rien de perdu', async ({ page }) => {
  const old = structuredClone(base);
  const [r, a, b] = old.devices;
  // Comme un projet d'avant : ni places ni port d'en face, et une place dans l'autre vue à garder.
  b.trunks = [];
  a.trunks[1].link.iface = '';
  r.pos = { x: 120, y: 40 };
  await open(page, old);
  await wired(page, ['SW1 Gi0/1 ~ R1 Gi0/0', 'SW1 Gi0/2 ~ SW2 ?']);
  await expect(page.locator('.strip')).toContainText('port non défini');
  // Lâcher un câble sur « ? » : refusé, avec une phrase claire.
  await drag(page, await middle(jack(page, 'R1', 'Gi0/2')), await middle(node(page, 'SW2').locator('.missing')));
  await expect(page.locator('.bubble.refused')).toContainText('sans port défini');
  await node(page, 'SW2').locator('.missing').click();
  await expect(page.getByLabel('Port de SW2')).toHaveValue('');
  await page.getByLabel('Port de SW2').selectOption('Fa0/24');
  await confirm(page);
  await expect(page.locator('.missing')).toHaveCount(0);
  await page.waitForTimeout(400);
  await wired(page, ['SW1 Gi0/1 ~ R1 Gi0/0', 'SW1 Gi0/2 ~ SW2 Fa0/24']);
  const saved = await page.evaluate(() => Object.values(localStorage).find((v) => v.includes('"devices"'))!);
  const project = JSON.parse(saved).project ?? JSON.parse(saved);
  expect(project.devices[0].pos).toEqual({ x: 120, y: 40 });
  expect(project.devices[0].roas.link).toEqual(r.roas.link);
});

test('switch plein : 24 câbles, chacun sur son port', async ({ page }) => {
  const sw = (id: string, trunks: object[]) => ({ ...structuredClone(base.devices[1]), id, hostname: id.toUpperCase(), access: [], trunks });
  const t = (iface: string, deviceId: string, far: string) => ({ iface, allowedVlans: [10, 20], nativeVlan: 1, link: { deviceId, iface: far } });
  const pairs = Array.from({ length: 24 }, (_, i) => ({ port: `Fa0/${i + 1}`, to: `sw${2 + (i % 3)}`, far: `Fa0/${Math.floor(i / 3) + 1}` }));
  await open(page, { ...base, devices: [sw('sw1', pairs.map((x) => t(x.port, x.to, x.far))), ...[2, 3, 4].map((n) => sw(`sw${n}`, pairs.filter((x) => x.to === `sw${n}`).map((x) => t(x.far, 'sw1', x.port))))] });
  await wired(page, pairs.map((x) => `SW1 ${x.port} ~ ${x.to.toUpperCase()} ${x.far}`));
});
