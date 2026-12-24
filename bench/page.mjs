// Vitesse ressentie dans Chromium sans fenêtre, processeur ralenti 6 fois, référence et version en cours en alternance.
// node bench/page.mjs [projet] [passages] [versions] ; projets : ouverture, lycee, transporteur, 12/60, 100/100, 500/500, seul:2960-24TT…
// latence : du geste à l'image affichée ; travail : tout le temps pris au processeur par ce geste, suites comprises ; bloc : plus longue tâche d'un seul tenant (dès 50 ms).
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { campus, fixIds } from './projects.mjs';
import { calm, core, inPage, projectText, S, steps, work } from './page-steps.mjs';

const OUT = fileURLToPath(new URL('./out/', import.meta.url));
const [size = 'lycee', passes = '4', names = 'ref,new', only = ''] = process.argv.slice(2);
const versions = names.split(',');
const RATE = Number(process.env.KOALA_RATE ?? 6);
const reset = fixIds();
const med = (l) => { const s = l.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const spread = (l) => { const s = l.filter((x) => x !== null).sort((a, b) => a - b); return s.length ? `${s[0].toFixed(0)}–${s.at(-1).toFixed(0)}` : ''; };

const text = size === 'ouverture' ? '' : projectText(size);
const single = size.startsWith('seul');
/** [nom, geste dans la page, attendu, nombre de gestes] ; le geste rend parfois sa propre latence. */
const host = !single && JSON.parse(text || '{}').hosts?.length;
const count = text ? JSON.parse(text) : null;
const total = count ? count.devices.length + (count.hosts?.length ?? 0) : 0;
const results = {};
const add = (v, name, r) => ((results[name] ??= {})[v] ??= []).push(r);
const browser = await chromium.launch({ headless: true });
const open = async (extra = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce', serviceWorkers: 'allow', ...extra });
  await ctx.addInitScript(inPage);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
  return { ctx, page, cdp };
};
const fcp = (page) => page.evaluate(() => new Promise((r) => { const e = performance.getEntriesByName('first-contentful-paint')[0]; if (e) r(e.startTime); else new PerformanceObserver((l) => r(l.getEntries()[0].startTime)).observe({ type: 'paint' }); }));
const file = (v) => pathToFileURL(join(OUT, v, 'dist-single', 'index.html')).href;

async function opening(v) {
  const single = async (name, storage) => {
    const { ctx, page, cdp } = await open();
    if (storage) await ctx.addInitScript((s) => { for (const [k, x] of Object.entries(s)) localStorage.setItem(k, x); }, storage);
    await page.goto(file(v), { waitUntil: 'commit' });
    const t = await fcp(page);
    add(v, name, { latence: t, travail: (await work(cdp)).task });
    await ctx.close();
  };
  await single('fichier unique : première ouverture');
  const seen = { 'koala:preconfiguration': '1' };
  await single('fichier unique : accueil', seen);
  const ex = (id) => { reset(); return JSON.stringify(core.EXAMPLES.find((e) => e.id === id).open()); };
  await single('fichier unique : reprise du lycée', { ...seen, 'koala:draft': ex('lycee'), 'koala:reglages': JSON.stringify({ start: 'resume' }) });
  await single('fichier unique : reprise 12/60', { ...seen, 'koala:draft': JSON.stringify(campus(12, 60)), 'koala:reglages': JSON.stringify({ start: 'resume' }) });
  const root = join(OUT, v, 'dist');
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  const server = createServer((q, s) => { const f = q.url.split('?')[0]; try { const b = readFileSync(join(root, f === '/' ? 'index.html' : f)); s.writeHead(200, { 'content-type': mime[extname(f)] ?? 'text/html' }); s.end(b); } catch { s.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://localhost:${server.address().port}/`;
  const { ctx, page, cdp } = await open();
  await page.goto(url, { waitUntil: 'commit' });
  add(v, 'application installée : première visite', { latence: await fcp(page), travail: (await work(cdp)).task });
  await page.evaluate(() => navigator.serviceWorker?.ready);
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(400);
    await page.goto('about:blank');
    const before = (await work(cdp)).task;
    await page.goto(url, { waitUntil: 'commit' });
    const t = await fcp(page);
    if (i === 2) add(v, 'application installée : visites suivantes', { latence: t, travail: Math.max(0, (await work(cdp)).task - before) });
  }
  await ctx.close();
  server.close();
}

/** Les versions avancent ensemble, geste par geste, l'une juste après l'autre : ce qui charge l'ordinateur à cet instant les touche toutes. */
let queue = Promise.resolve();
const inTurn = (act) => { const mine = queue.then(act); queue = mine.catch(() => {}); return mine; };
let waiting = [];
const together = () => new Promise((go) => { waiting.push(go); if (waiting.length === versions.length) { const all = waiting; waiting = []; if (rank++ % 2) all.reverse(); for (const f of all) f(); } });
let rank = 0;

async function session(v) {
  const { ctx, page, cdp } = await open();
  page.on('pageerror', (e) => console.log(v, 'ERREUR DANS LA PAGE', e.message));
  await ctx.addInitScript(() => localStorage.setItem('koala:preconfiguration', '1'));
  await page.goto(file(v));
  await calm(cdp);
  const run = async (name, act, n = 1, arg) => { await together(); return inTurn(() => gesture(name, act, n, arg)); };
  const gesture = async (name, act, n, arg) => {
    if (process.env.KOALA_TRACE) console.log(new Date().toISOString().slice(17, 23), name);
    const before = await work(cdp);
    let latence;
    try { latence = await page.evaluate(act, arg); } catch (e) { add(v, name, { latence: null, travail: null, bloc: null }); console.log(`${v} ${name} : ${String(e.message).split('\n')[0]}`); return; }
    await calm(cdp);
    const after = await work(cdp);
    const bloc = await page.evaluate(() => Math.max(0, ...window.__k.longs));
    // L'attente du calme coûte elle-même un peu : la même des deux côtés.
    add(v, name, { latence, travail: (after.task - before.task) / n, bloc });
  };
  const move = async (name, node) => { await together(); return inTurn(() => drag(name, node)); };
  const drag = async (name, node) => {
    const at = await page.evaluate((sel) => { const b = [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()).filter((r) => r.x > 300 && r.right < 1000 && r.y > 170 && r.bottom < 700); const r = b[b.length >> 1]; return r && { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 12) }; }, node);
    if (!at) return void add(v, name, { latence: null, travail: null, bloc: null });
    await page.evaluate(() => { window.__k.longs.length = 0; });
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + 6, at.y + 6);
    await calm(cdp);
    const before = await work(cdp);
    await page.evaluate(() => window.__k.watch('pointermove'));
    for (let i = 1; i <= 12; i++) { await page.mouse.move(at.x + 6 + i * 5, at.y + 6 + (i % 4) * 5); await page.waitForTimeout(30); }
    await page.waitForTimeout(100);
    const latence = await page.evaluate(() => window.__k.unwatch());
    const after = await work(cdp);
    add(v, name, { latence, travail: (after.task - before.task) / 12, bloc: await page.evaluate(() => Math.max(0, ...window.__k.longs)) });
    await gesture(`${name} : lâcher`, () => window.__k.painted().then(() => null), 1);
    await page.mouse.up();
    results[`${name} : lâcher`][v].pop();
    const b2 = await work(cdp);
    await calm(cdp);
    add(v, `${name} : lâcher`, { latence: null, travail: (await work(cdp)).task - b2.task, bloc: await page.evaluate(() => Math.max(0, ...window.__k.longs)) });
  };
  const zoom = async () => { await together(); return inTurn(wheel); };
  const wheel = async () => {
    await page.mouse.move(700, 420);
    await page.evaluate(() => { window.__k.longs.length = 0; window.__k.watch('wheel'); });
    const before = await work(cdp);
    for (let i = 0; i < 10; i++) { await page.mouse.wheel(0, i < 6 ? -120 : 120); await page.waitForTimeout(30); }
    await page.waitForTimeout(150);
    const latence = await page.evaluate(() => window.__k.unwatch());
    const after = await work(cdp);
    add(v, 'zoom', { latence, travail: (after.task - before.task) / 10, bloc: await page.evaluate(() => Math.max(0, ...window.__k.longs)) });
    await calm(cdp);
  };
  if (!only) await run('ouvrir le fichier', S.ouvrir, 1, text); else await page.evaluate(S.ouvrir, text);
  for (const [name, act, n, cond = ''] of steps) {
    if (only && !new RegExp(only).test(name)) { if (!/^(ouvrir le schéma|vue Ports|choisir)/.test(name) || single) continue; }
    if (single && (cond.includes('project') || /^[A-Z ]+$/.test(name))) continue;
    if (cond.includes('small') && total > 150) continue;
    if (name === 'DRAG') await move('déplacer (vue Réseau)', '.svelte-flow__node-device');
    else if (name === 'DRAG PORTS') await move('déplacer (vue Ports)', '.svelte-flow__node-device');
    else if (name === 'ZOOM') await zoom();
    else await run(name, act, n);
  }
  await cdp.send('HeapProfiler.collectGarbage');
  const m = await work(cdp);
  add(v, 'mémoire à la fin (Mo)', { latence: m.heap, travail: null, bloc: null });
  await ctx.close();
}

const start = Date.now();
for (let i = 0; i < Number(passes); i++) {
  if (size === 'ouverture') for (const v of i % 2 ? [...versions].reverse() : versions) await opening(v);
  else await Promise.all(versions.map(session));
}
await browser.close();
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, `page-${size.replace(/[/:]/g, '-')}-${process.env.KOALA_LABEL ?? 'dernier'}.json`), JSON.stringify({ size, passes, rate: RATE, date: new Date().toISOString(), results }));
console.log(`== ${size}, processeur ÷${RATE}, ${passes} passages, ${((Date.now() - start) / 1000).toFixed(0)} s ; ${versions.join(' → ')} ; latence (min–max) | travail | bloc`);
for (const [name, by] of Object.entries(results)) {
  const f = (k, d = 0) => versions.map((v) => { const x = med((by[v] ?? []).map((r) => r[k])); return x === null ? '–' : x.toFixed(d); }).join(' → ');
  // Rapport passage par passage, puis sa médiane : insensible à une charge qui varie d'un passage à l'autre.
  const ratio = versions.length === 2 ? med((by[versions[0]] ?? []).map((r, i) => { const [a, b] = [r.latence ?? r.travail, by[versions[1]]?.[i]?.latence ?? by[versions[1]]?.[i]?.travail]; return a && b ? a / b : null; })) : null;
  console.log(`${name.padEnd(30)} ${ratio ? `×${ratio.toFixed(1)} ` : ''}${f('latence')} (${versions.map((v) => spread((by[v] ?? []).map((r) => r.latence))).join(' ; ')}) | ${f('travail')} | ${f('bloc')}`);
}
