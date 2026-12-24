// Une modification sur un projet déjà affiché, comme dans l'application : node bench/step.mjs [projets…] ; médiane en ms, sans ralentissement.
import { campus, fixIds, loadCore } from './projects.mjs';
const sizes = process.argv.slice(2).length ? process.argv.slice(2) : ['lycee', 'transporteur', '12/60', '100/100', '500/500'];
const reset = fixIds();
const cores = { ref: await loadCore('ref'), new: await loadCore('new') };
const med = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
for (const size of sizes) {
  const line = {};
  for (const v of ['ref', 'new']) {
    const c = cores[v];
    reset();
    const ex = cores.ref.EXAMPLES.find((e) => e.id === size);
    const [d, h] = size.split('/').map(Number);
    let p = c.parseProjectFile(JSON.stringify(ex ? ex.open() : campus(d, h))).project;
    const change = {
      nom: () => ({ ...p, devices: p.devices.map((x, i) => (i === 1 ? { ...structuredClone(x), hostname: `N${Math.random().toString(36).slice(2, 8)}` } : x)) }),
      cable: () => ({ ...p, devices: p.devices.map((x, i) => { if (i !== 1) return x; const y = structuredClone(x); if (y.kind === 'switch') y.trunks.reverse(); else y.interfaces.reverse(); return y; }) }),
      plan: () => ({ ...p, vlans: p.vlans.map((x, i) => (i ? x : { ...x, name: `V${Math.random()}` })) }),
    };
    const jobs = { alertes: () => c.validateProject(p), configurations: () => p.devices.map((x) => c.renderConfig(c.generateDevice(p, x), { comments: true })), cables: () => [...c.wiresOf(p), ...c.cordsOf(p)], cle: () => c.projectKey(p) };
    c.settle?.(p);
    for (const run of Object.values(jobs)) run();
    const n = p.devices.length > 200 ? 4 : 30;
    for (const [kind, next] of Object.entries(change)) {
      const t = {};
      for (let i = 0; i < n; i++) {
        p = next();
        c.settle?.(p);
        for (const [job, run] of Object.entries(jobs)) { const s = performance.now(); run(); (t[job] ??= []).push(performance.now() - s); }
      }
      for (const [job, l] of Object.entries(t)) (line[`${kind} ${job}`] ??= {})[v] = med(l);
    }
  }
  console.log(size.padEnd(13), Object.entries(line).map(([k, x]) => `${k} ${x.ref.toFixed(2)}→${x.new.toFixed(2)}`).join(' | '));
}
