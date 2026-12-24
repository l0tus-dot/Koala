// Ouverture du fichier unique, fine : versions en alternance, processeur ÷6. node bench/fcp.mjs [ref,new] [passages] [projet du brouillon]
import { chromium } from '@playwright/test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { projectText } from './page-steps.mjs';
const [names = 'ref,new', n = '12', size = ''] = process.argv.slice(2);
const browser = await chromium.launch({ headless: true });
const out = {};
for (let i = 0; i < Number(n); i++) for (const v of i % 2 ? names.split(',') : names.split(',').reverse()) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  await ctx.addInitScript((d) => { localStorage.setItem('koala:preconfiguration', '1'); if (d) localStorage.setItem('koala:draft', d); }, size && projectText(size));
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await page.goto(v === 'vide' ? 'data:text/html,<p>Bonjour' : pathToFileURL(fileURLToPath(new URL(`./out/${v}/dist-single/index.html`, import.meta.url))).href);
  (out[v] ??= []).push(await page.evaluate(() => new Promise((r) => { const e = performance.getEntriesByName('first-contentful-paint')[0]; if (e) r(e.startTime); else new PerformanceObserver((l) => r(l.getEntries()[0].startTime)).observe({ type: 'paint' }); })));
  await ctx.close();
}
for (const [v, l] of Object.entries(out)) { l.sort((a, b) => a - b); console.log(v, 'médiane', l[l.length >> 1].toFixed(0), 'min', l[0].toFixed(0), 'quart', l[l.length >> 2].toFixed(0), 'max', l.at(-1).toFixed(0)); }
await browser.close();
