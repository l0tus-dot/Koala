// Travail du navigateur (styles, mise en page, dessin) par geste : node bench/trace.mjs <version> <projet> <gestes (regex)>
import { chromium } from '@playwright/test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { calm, inPage, projectText, S, steps } from './page-steps.mjs';

const [version = 'prof', size = 'lycee', only = ''] = process.argv.slice(2);
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
await ctx.addInitScript(inPage);
await ctx.addInitScript(() => localStorage.setItem('koala:preconfiguration', '1'));
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Performance.enable');
await page.goto(pathToFileURL(join(fileURLToPath(new URL('./out/', import.meta.url)), version, 'dist-single', 'index.html')).href);
const content = projectText(size);
const single = size.startsWith('seul');
for (const [name, act, n = 1, cond = ''] of [['ouvrir le fichier', S.ouvrir], ...steps]) {
  if (!act || (single && cond.includes('project'))) continue;
  const wanted = new RegExp(only).test(name);
  if (!wanted && !/^(ouvrir|vue Ports|choisir|page)/.test(name)) continue;
  if (wanted) await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.invalidationTracking'].slice(0, 2) });
  await page.evaluate(act, name === 'ouvrir le fichier' ? content : undefined).catch((e) => console.log(name, e.message.split('\n')[0]));
  await calm(cdp);
  if (!wanted) continue;
  const { traceEvents: ev } = JSON.parse((await browser.stopTracing()).toString());
  const main = ev.find((e) => e.name === 'FunctionCall' || e.name === 'EvaluateScript');
  const sum = new Map();
  const list = ev.filter((e) => e.ph === 'X' && e.dur && e.tid === main?.tid && e.pid === main?.pid).sort((a, b) => a.ts - b.ts || b.dur - a.dur);
  const stack = [];
  // Temps propre : sans celui des événements contenus.
  for (const e of list) {
    while (stack.length && stack.at(-1).ts + stack.at(-1).dur <= e.ts) stack.pop();
    const s = sum.get(e.name) ?? { self: 0, n: 0 };
    s.self += e.dur; s.n++;
    sum.set(e.name, s);
    if (stack.length) sum.get(stack.at(-1).name).self -= e.dur;
    stack.push(e);
  }
  const styles = list.filter((e) => e.name === 'UpdateLayoutTree').map((e) => e.args.elementCount);
  const layouts = list.filter((e) => e.name === 'Layout').map((e) => `${e.args.beginData?.dirtyObjects}/${e.args.beginData?.totalObjects}`);
  console.log(`## ${name} (${n} fois) : ${[...sum].filter(([, s]) => s.self > 300).sort((a, b) => b[1].self - a[1].self).slice(0, 11).map(([k, s]) => `${k} ${(s.self / 1000).toFixed(1)}×${s.n}`).join('; ')}\n   éléments restylés ${styles.filter((x) => x > 20).slice(0, 12)} | mises en page ${layouts.slice(0, 8)}`);
}
await browser.close();
