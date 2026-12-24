// Construit ce que les mesures comparent. « node bench/build.mjs ref [commit] » : la référence, une fois ; « node bench/build.mjs » : la version en cours.
// bench/out/<nom>/ : core.js (fonctions pures), dist-single/ et dist/ (application).
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { build } from 'vite';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const OUT = join(ROOT, 'bench', 'out');
const REF = '7b3c9e8'; // branche v2.4, avant ce travail
const [name = 'new', commit = REF] = process.argv.slice(2);
const only = process.env.KOALA_ONLY; // « core » ou « app »
const readable = !!process.env.KOALA_LISIBLE; // noms gardés, pour bench/profile.mjs
const dir = join(OUT, name);
mkdirSync(dir, { recursive: true });

let src = ROOT;
if (name !== 'new') {
  src = join(OUT, `${name}-src`);
  rmSync(src, { recursive: true, force: true });
  mkdirSync(src, { recursive: true });
  const tar = join(OUT, `${name}.tar`);
  writeFileSync(tar, execFileSync('git', ['archive', commit], { cwd: ROOT, maxBuffer: 1e9 }));
  execFileSync('tar', ['-xf', `../${name}.tar`], { cwd: src });
  rmSync(tar);
  mkdirSync(join(src, 'bench'), { recursive: true });
  cpSync(join(ROOT, 'bench', 'core.ts'), join(src, 'bench', 'core.ts'));
}
// « settle » n'existe pas dans la référence.
const entry = join(src, 'bench', existsSync(join(src, 'src/model/memo.ts')) ? 'core-new.ts' : 'core.ts');
process.chdir(src);
const configFile = join(src, 'vite.config.ts');
const jobs = [];
if (only !== 'app') jobs.push(build({
  root: src, configFile, mode: 'test', logLevel: 'error',
  build: { outDir: dir, emptyOutDir: false, minify: false, lib: { entry, formats: ['es'], fileName: () => 'core.js' } },
}));
await Promise.all(jobs);
if (only !== 'core') {
  // L'une après l'autre : le mode change la configuration entière.
  for (const mode of ['production', 'single']) await build({ root: src, configFile, mode, logLevel: 'error', build: { outDir: join(dir, mode === 'single' ? 'dist-single' : 'dist'), emptyOutDir: true, ...(readable && { minify: false }) } });
}
console.log(name, existsSync(join(dir, 'dist-single', 'index.html')) ? `fichier unique ${readFileSync(join(dir, 'dist-single', 'index.html')).length} octets` : 'fonctions seules');
