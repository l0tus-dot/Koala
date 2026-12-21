import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/**
 * Zones du schéma : cadre et nom visibles quels que soient les câbles (et leurs étiquettes de VLAN), les équipements et les
 * autres zones, sans rien bloquer.
 */
const base = JSON.parse(readFileSync('docs/exemples/lycee-koala.json', 'utf8'));
const [R1, SW1, SW2] = base.devices;
type At = [number, number];
/** Le réseau d'exemple, avec ses équipements à ces places et dans ces zones. */
const net = (at: [At, At, At], zone: (string | null)[], zones: string[], more: object[] = []) => ({
  ...base, zones: zones.map((name) => ({ id: name, name })),
  devices: [...[R1, SW1, SW2].map((d, i) => ({ ...d, pos: { x: at[i][0], y: at[i][1] }, ...(zone[i] && { zone: zone[i] }) })), ...more],
});
const extra = (id: string, at: At, zone?: string) => ({ ...SW2, id, hostname: id, trunks: [], pos: { x: at[0], y: at[1] }, ...(zone && { zone }) });
const column: [At, At, At] = [[0, 0], [0, 164], [0, 328]];
const cases: Record<string, object> = {
  'zone seule': net(column, [], ['Bâtiment A'], [extra('SW3', [400, 160], 'Bâtiment A')]),
  'zone dans un VLAN': net(column, [null, 'Bâtiment A', null], ['Bâtiment A']),
  'VLAN dans une zone': net(column, [null, 'Bâtiment A', 'Bâtiment A'], ['Bâtiment A']),
  'à cheval sur plusieurs VLAN': net([[0, 0], [300, 200], [-300, 200]], [null, 'Salle serveurs du rez-de-chaussée', 'Salle serveurs du rez-de-chaussée'], ['Salle serveurs du rez-de-chaussée']),
  'deux zones qui se chevauchent': net([[0, 0], [0, 164], [240, 260]], ['Cœur', 'Étage', 'Cœur'], ['Cœur', 'Étage'], [extra('SW3', [-240, 260], 'Étage')]),
};

async function open(page: Page, project: object, view = 'Réseau') {
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Passer' });
  await expect(skip.or(page.getByLabel('Fichier projet')).first()).toBeAttached();
  if (await skip.isVisible()) await skip.click();
  await page.getByLabel('Fichier projet').setInputFiles({ name: 'p.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await page.getByRole('button', { name: 'Schéma' }).click();
  await page.getByRole('radio', { name: view }).check();
  await page.waitForTimeout(700);
}

/** Pour chaque nom de zone : ce qui le recouvre à l'écran, et ce qu'il recouvre lui-même. */
const problems = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  const names = [...document.querySelectorAll<HTMLElement>('.svelte-flow__viewport-front button.title')];
  const shown = (el: Element) => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
  const tags = [...document.querySelectorAll<SVGElement>('.svelte-flow__edge .name rect')].filter(shown);
  const plates = [...document.querySelectorAll<HTMLElement>('.svelte-flow__node')];
  // Dessin réellement au-dessus : elementsFromPoint ignore ce qui ne reçoit pas la souris, on l'y rend sensible un instant.
  const style = document.createElement('style');
  style.textContent = '.svelte-flow__edge :not(.svelte-flow__edge-interaction), .svelte-flow__node, .svelte-flow__node *, .schema .zone { pointer-events: all !important; } .svelte-flow__edge-interaction { pointer-events: none !important; }';
  document.head.append(style);
  const meets = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  names.forEach((n, i) => {
    const r = n.getBoundingClientRect();
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const top = document.elementFromPoint(r.left + r.width * t, r.top + r.height / 2);
      if (!n.contains(top)) out.push(`${n.textContent!.trim()} caché à ${t * 100} % par ${top?.closest('.svelte-flow__edge, .svelte-flow__node')?.getAttribute('aria-label') ?? top?.className}`);
    }
    const said = n.querySelector('span') ?? n;
    if (said.scrollWidth > said.clientWidth + 1) out.push(`${n.textContent!.trim()} coupé`);
    if (/rgba\(.*, 0\)|transparent/.test(getComputedStyle(n).backgroundColor)) out.push(`${n.textContent!.trim()} sans fond : le contour le barre`);
    for (const t of tags) if (meets(r, t.getBoundingClientRect())) out.push(`${n.textContent!.trim()} sur l’étiquette « ${t.parentElement!.textContent!.trim()} »`);
    for (const p of plates) if (meets(r, p.getBoundingClientRect())) out.push(`${n.textContent!.trim()} sur un équipement`);
    for (const m of names.slice(i + 1)) if (meets(r, m.getBoundingClientRect())) out.push('deux noms de zones superposés');
  });
  style.remove();
  return { names: names.length, out, tags: tags.length };
});

/** Contraste du contour avec le fond du schéma : 3 au moins pour qu'on le voie sans le chercher. */
const contrast = (page: Page) => page.evaluate(() => {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const light = (color: string, under?: string) => {
    ctx.clearRect(0, 0, 1, 1);
    for (const c of [under, color]) if (c) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); }
    const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const bg = getComputedStyle(document.querySelector('.schema')!).backgroundColor;
  const [a, b] = [light(bg), light(getComputedStyle(document.querySelector('.schema .zone')!).borderTopColor, bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
});

for (const [name, project] of Object.entries(cases)) {
  test(`visible : ${name}`, async ({ page }) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      for (const view of ['Réseau', 'Ports']) {
        await open(page, project, view);
        if (process.env.SHOTS) await page.locator('.schema').screenshot({ path: `${process.env.SHOTS}/${name} ${view} ${colorScheme}.png` });
        const got = await problems(page);
        expect.soft(got.out, `${view}, ${colorScheme}`).toEqual([]);
        expect(got.names).toBeGreaterThan(0);
        // Les VLAN restent écrits sur les câbles.
        if (view === 'Réseau') expect(got.tags).toBeGreaterThan(0);
        expect.soft(await contrast(page), colorScheme).toBeGreaterThan(3);
      }
      await page.evaluate(() => localStorage.clear());
    }
  });
}

test('créer, choisir, déplacer, recharger : la zone reste visible et ne bloque rien', async ({ page }) => {
  await open(page, net(column, [], []));
  const node = (name: string) => page.locator('.svelte-flow__node', { hasText: name });
  const title = page.getByRole('button', { name: 'Bâtiment A', exact: true });
  for (const [name, modifiers] of [['SW1', []], ['SW2', ['Control']]] as const) await node(name).click({ modifiers: [...modifiers] });
  await page.getByLabel('Zone', { exact: true }).selectOption('+');
  await page.getByLabel('Nom de la zone').fill('Bâtiment A');
  await page.getByRole('button', { name: 'Créer la zone' }).click();
  await expect(title).toBeVisible();
  await page.waitForTimeout(700);
  expect((await problems(page)).out).toEqual([]);

  // Le câble, son étiquette et l'équipement recouverts reçoivent toujours la souris : clics réels, refusés par Playwright si la zone les couvre.
  const label = page.locator('.svelte-flow__edge', { hasText: 'VLAN' }).last().locator('.name');
  const at = (await label.boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await expect(page.getByRole('heading', { name: /SW1.*SW2|Trunk/ }).first()).toBeVisible();
  await node('SW1').click();
  await expect(node('SW1')).toHaveClass(/selected/);
  await expect(node('SW2')).not.toHaveClass(/selected/);

  // Le nom choisit tout le groupe, qui se déplace ensemble ; le cadre suit.
  await title.click();
  for (const n of ['SW1', 'SW2']) await expect(node(n)).toHaveClass(/selected/);
  const box = async () => (await page.locator('.schema .zone').boundingBox())!;
  const [before, sw] = [await box(), (await node('SW1').boundingBox())!];
  await page.mouse.move(sw.x + 60, sw.y + sw.height / 2);
  await page.mouse.down();
  await page.mouse.move(sw.x + 180, sw.y + sw.height / 2 + 60, { steps: 8 });
  await page.mouse.up();
  const after = await box();
  expect(after.x - before.x).toBeGreaterThan(60);
  expect(Math.abs(after.width - before.width)).toBeLessThan(3);
  expect(Math.abs(after.height - before.height)).toBeLessThan(3);
  expect((await problems(page)).out).toEqual([]);

  await page.waitForTimeout(800);
  await page.reload();
  const resume = page.getByRole('button', { name: /Reprendre/ }).first();
  if (await resume.or(page.locator('.schema')).first().waitFor().then(() => resume.isVisible())) await resume.click();
  if (!(await page.locator('.schema').isVisible())) await page.getByRole('button', { name: 'Schéma' }).click();
  await expect(title).toBeVisible();
  await page.waitForTimeout(700);
  expect((await problems(page)).out).toEqual([]);
});

test('un VLAN de moins : zone et étiquettes restent en place', async ({ page }) => {
  const p = net(column, [null, 'Bâtiment A', 'Bâtiment A'], ['Bâtiment A']);
  await open(page, p);
  // L'état survolé ressort : fond du nom et du cadre.
  const look = (sel: string) => page.locator(sel).first().evaluate((e) => getComputedStyle(e).backgroundColor);
  const title = page.getByRole('button', { name: 'Bâtiment A', exact: true });
  const [frame, name] = [await look('.schema .zone'), await title.evaluate((e) => getComputedStyle(e).backgroundColor)];
  await title.hover();
  await page.waitForTimeout(300);
  expect(await look('.schema .zone')).not.toBe(frame);
  expect(await title.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe(name);
  if (process.env.SHOTS) await page.locator('.schema').screenshot({ path: `${process.env.SHOTS}/survol.png` });
  await page.mouse.move(5, 5);
  await page.locator('.svelte-flow__edge', { hasText: 'VLAN' }).last().locator('.name').click({ force: true });
  const vlans = page.getByRole('checkbox', { name: /^30/ }).or(page.getByRole('checkbox', { name: /VLAN 30/ })).first();
  await vlans.uncheck();
  await expect(page.locator('.svelte-flow__edge', { hasText: 'VLAN 10, 20, 99' })).toHaveCount(1);
  expect((await problems(page)).out).toEqual([]);
});
