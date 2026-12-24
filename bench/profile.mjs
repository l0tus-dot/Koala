// Où part le temps d'un geste : node bench/profile.mjs <version> <projet> <gestes (regex)> [lignes]. Version construite avec KOALA_LISIBLE=1.
import { chromium } from '@playwright/test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { calm, inPage, projectText, S, steps } from './page-steps.mjs';

const [version = 'prof', size = 'lycee', only = '', rows = '25'] = process.argv.slice(2);
const browser = await chromium.launch({ headless: true });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
await ctx.addInitScript(inPage);
await ctx.addInitScript(() => localStorage.setItem('koala:preconfiguration', '1'));
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send('Performance.enable');
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
await page.goto(pathToFileURL(join(fileURLToPath(new URL('./out/', import.meta.url)), version, 'dist-single', 'index.html')).href);
const content = projectText(size);
const single = size.startsWith('seul');
for (const [name, act, , cond = ''] of [['ouvrir le fichier', S.ouvrir], ...steps]) {
  if (!act || (single && cond.includes('project'))) continue;
  const wanted = new RegExp(only).test(name);
  if (!wanted && !/^(ouvrir|vue Ports|choisir|page)/.test(name)) continue;
  if (wanted) await cdp.send('Profiler.start');
  await page.evaluate(act, name === 'ouvrir le fichier' ? content : undefined).catch((e) => console.log(name, e.message.split('\n')[0]));
  await calm(cdp);
  if (!wanted) continue;
  const { profile } = await cdp.send('Profiler.stop');
  const self = new Map(), total = new Map();
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const nameOf = (n) => `${n.callFrame.functionName || '(anonyme)'}:${n.callFrame.lineNumber + 1}`;
  let busy = 0;
  profile.samples.forEach((id, i) => {
    const dt = profile.timeDeltas[i] / 1000;
    const n = byId.get(id);
    if (n.callFrame.functionName === '(idle)') return;
    busy += dt;
    self.set(nameOf(n), (self.get(nameOf(n)) ?? 0) + dt);
    const seen = new Set();
    for (let x = id; x !== undefined; x = parent.get(x)) { const k = nameOf(byId.get(x)); if (!seen.has(k)) { seen.add(k); total.set(k, (total.get(k) ?? 0) + dt); } }
  });
  const top = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, Number(rows)).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('; ');
  console.log(`\n## ${name} : ${busy.toFixed(0)} ms (sans ralentissement)\nPROPRE ${top(self)}\nTOTAL ${top(total)}`);
}
await browser.close();
