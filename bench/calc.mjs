// Vitesse des calculs purs, ancienne et nouvelle version en alternance, sans navigateur ni ralentissement : node bench/calc.mjs [passages]
import { campus, fixIds, loadCore } from './projects.mjs';

const passes = Number(process.argv[2] ?? 7);
const reset = fixIds();
const cores = { ref: await loadCore('ref'), new: await loadCore('new') };
const med = (l) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];
const sizes = [...cores.ref.EXAMPLES.map((e) => [e.id, () => e.open()]), ['campus 12/60', () => campus(12, 60)], ['campus 100/100', () => campus(100, 100)], ['campus 500/500', () => campus(500, 500)]];
for (const m of cores.ref.MODELS) sizes.push([`modèle ${m.key}`, () => { const p = campus(30, 30); return { ...p, devices: p.devices.map((d) => (d.kind === m.kind ? { ...d, model: m.key } : d)) }; }]);
const jobs = {
  lecture: (c, x) => c.parseProjectFile(x.text),
  validation: (c, x) => c.validateProject(x.p),
  generation: (c, x) => x.p.devices.map((d) => c.renderConfig(c.generateDevice(x.p, d), { comments: true })),
  cables: (c, x) => [...c.wiresOf(x.p), ...c.cordsOf(x.p)],
  places: (c, x) => c.layout(x.p, x.links),
  fichier: (c, x) => c.serializeProject(x.p, { includePasswords: false }),
  cle: (c, x) => c.projectKey(x.p),
};
const rows = [];
const times = {};
const end = Date.now() + 100_000;
for (let n = -1; n < passes && Date.now() < end; n++) {
  for (const [size, make] of sizes) {
    reset();
    const text = JSON.stringify(make());
    for (const v of n % 2 ? ['ref', 'new'] : ['new', 'ref']) {
      const c = cores[v];
      for (const [job, run] of Object.entries(jobs)) {
        // Projet neuf à chaque fois : aucun résultat gardé d'une mesure à l'autre.
        const x = { text, p: c.parseProjectFile(text).project };
        if (job === 'places') x.links = [...c.wiresOf(x.p), ...c.cordsOf(x.p)];
        const reps = x.p.devices.length > 60 ? 1 : 5;
        const copies = Array.from({ length: reps }, () => ({ ...x, p: structuredClone(x.p) }));
        const t = performance.now();
        for (const y of copies) run(c, y);
        if (n >= 0) (times[`${size}|${job}|${v}`] ??= []).push((performance.now() - t) / reps);
      }
    }
  }
}
for (const [size] of sizes) rows.push({ projet: size, ...Object.fromEntries(Object.keys(jobs).map((j) => { const [a, b] = ['ref', 'new'].map((v) => med(times[`${size}|${j}|${v}`])); return [j, `${a.toFixed(2)} → ${b.toFixed(2)}`]; })) });
for (const { projet, ...r } of rows) console.log(projet.padEnd(17), Object.entries(r).map(([k, v]) => `${k} ${v}`).join(' | '));
