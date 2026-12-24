// Même apparence que la référence ? Mêmes gestes dans les deux versions, écrans et image PNG comparés au pixel : node bench/images.mjs [projets] [versions]
import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { calm, inPage, projectText, S, steps } from './page-steps.mjs';
const sizes = (process.argv[2] ?? 'lycee,transporteur').split(',');
const [one, two] = (process.argv[3] ?? 'ref,new').split(','); // « ref,ref » : ce qui varie tout seul, au point près
const browser = await chromium.launch({ headless: true });
const run = async (v, size, text) => {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(inPage);
  // Identifiants et heure fixes : deux versions doivent donner la même page.
  await ctx.addInitScript(() => { let n = 0; crypto.randomUUID = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`; localStorage.setItem('koala:preconfiguration', '1');
    const make = URL.createObjectURL; URL.createObjectURL = (b) => { if (b.type === 'image/png') window.__png = b; return make.call(URL, b); }; });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.goto(pathToFileURL(fileURLToPath(new URL(`./out/${v}/dist-single/index.html`, import.meta.url))).href);
  const shots = [];
  for (const [name, act] of [['ouvrir le fichier', S.ouvrir], ...steps]) {
    if (!act) continue;
    await page.evaluate(act, name === 'ouvrir le fichier' ? text : undefined).catch(() => {});
    await calm(cdp);
    await page.waitForTimeout(500);
    shots.push([name, await page.screenshot({ caret: 'hide' })]);
    if (name === 'image PNG') shots.push(['fichier PNG', Buffer.from(await page.evaluate(async () => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await window.__png.arrayBuffer()))]))]);
  }
  await ctx.close();
  return shots;
};
mkdirSync('bench/out/images', { recursive: true });
const sum = (b) => createHash('sha256').update(b).digest('hex');
let bad = 0;
for (const size of sizes) {
  const text = projectText(size);
  const [a, b] = await Promise.all([run(one, size, text), run(two, size, text)]);
  a.forEach(([name, x], i) => { if (sum(x) !== sum(b[i][1])) { bad++; console.log(`${size} : ${name} diffère`); if (name !== 'fichier PNG') { writeFileSync(`bench/out/images/${size}-${i}-ref.png`, x); writeFileSync(`bench/out/images/${size}-${i}-new.png`, b[i][1]); } } });
  console.log(`${size} : ${a.length} images comparées`);
}
console.log(bad ? `${bad} différence(s)` : 'aucune différence');
await browser.close();
