// Filet de sécurité : la version en cours donne-t-elle exactement les résultats de la référence ? node bench/same.mjs [projets au hasard] [graine]
// Configurations (à l'octet), alertes et corrections, fichiers, câblage, places, image SVG, façades, chemins et pannes.
import { campus, fixIds, loadCore, mutate, random } from './projects.mjs';

const [count = 400, seed0 = 1] = process.argv.slice(2).map(Number);
const reset = fixIds();
const [ref, now] = [await loadCore('ref'), await loadCore('new')];
const models = ref.MODELS.map((m) => m.key);
console.error = () => {};

const measure = (s, size, weight) => s.length * size * (weight > 500 ? 0.62 : 0.56);
/** Tout ce qu'une version tire d'un projet, en textes. */
function results(c, text) {
  reset();
  const out = {};
  const r = c.parseProjectFile(text);
  out.lecture = r;
  if (!r.ok) return out;
  const p = r.project;
  const all = c.validateProject(p);
  out.alertes = all.map(({ fix, ...a }) => ({ ...a, fix: fix && { label: fix.label, safe: fix.safe } }));
  out.corrections = all.filter((a) => a.fix).slice(0, 25).map((a) => { const q = structuredClone(p); a.fix.apply(q); return q; });
  out.configurations = p.devices.map((d) => { try { return c.generateDevice(p, d); } catch (e) { return String(e); } });
  out.textes = out.configurations.map((b) => (typeof b === 'string' ? b : [true, false].map((comments) => c.renderConfig(b, { comments }) + c.renderConfig(c.withVlanDetails(b, p.vlans), { comments }))));
  out.fichier = [true, false].map((includePasswords) => c.serializeProject(p, { includePasswords }));
  out.cle = c.projectKey(p);
  const wires = c.wiresOf(p);
  const links = [...wires, ...c.cordsOf(p)];
  out.cables = links;
  out.plan = links.map((w) => `${c.endName(p, w.a)} -> ${c.endName(p, w.b)} (${c.wireTitle(w, p)}, ${c.wireText(w)})`);
  out.machines = (p.hosts ?? []).map((h) => [c.hostNet(p, h), c.hostSheet(p, h)]);
  out.places = [...c.layout(p, links)];
  const auto = new Map();
  out.placesLibres = [...c.places({ ...p, devices: p.devices.map((d, i) => (i % 3 ? d : { ...d, pos: { x: i * 130, y: (i % 4) * 90 } })) }, links, auto)];
  out.facades = p.devices.map((d) => [c.faceOf(d, links.filter((w) => w.a.id === d.id || w.b.id === d.id)), c.facePorts(p, d), c.featureLine(d, p)]);
  out.filtres = c.filterOptions(p);
  out.remarques = c.remarks(p, wires);
  const routers = c.routersOf(p);
  const ids = [...p.devices, ...(p.hosts ?? [])].map((d) => d.id);
  out.chemins = ids.slice(0, 12).map((a, i) => c.route(links, a, ids[(i * 7 + 3) % ids.length], routers));
  out.pannes = [...ids.slice(0, 8).filter((id) => p.devices.some((d) => d.id === id)).map((device) => c.impact(p, links, { device })), ...wires.slice(0, 8).map((w) => c.impact(p, links, { wire: w.id }))];
  out.svg = ['net', 'ports'].map((view) => { try { return c.schemaSvg(p, view === 'net' ? links : wires, new Map(out.places), (n) => n, measure, view); } catch (e) { return String(e); } });
  return out;
}
const plain = (x) => JSON.stringify(x, (k, v) => (v instanceof Map ? ['Map', ...v] : v instanceof Set ? ['Set', ...v] : typeof v === 'number' && !Number.isFinite(v) ? String(v) : v === undefined ? '∅' : v));

const cases = [];
const bases = ref.EXAMPLES.map((e) => [e.id, e.open()]);
for (const [name, p] of bases) cases.push([name, JSON.stringify(p)]);
for (const m of ref.MODELS) for (const [name, p] of bases) cases.push([`${name} tout en ${m.key}`, JSON.stringify({ ...p, devices: p.devices.map((d) => (d.kind === m.kind ? { ...d, model: m.key } : d)) })]);
for (const [name, p] of bases) for (const [i, d] of p.devices.entries()) cases.push([`${name}, équipement ${i} seul`, JSON.stringify({ ...p, mode: 'single', devices: [d], hosts: undefined, zones: undefined })]);
for (const [d, h] of [[0, 0], [12, 60], [35, 40]]) cases.push([`campus ${d}/${h}`, JSON.stringify(campus(d, h))]);
const sources = [...bases, ['campus', campus(12, 10)], ['campus moyen', campus(23, 25)]];
for (let i = 0; i < count; i++) {
  const rnd = random(seed0 * 100003 + i);
  const [name, p] = sources[Math.floor(rnd() * sources.length)];
  const n = 1 + Math.floor(rnd() ** 2 * 60);
  cases.push([`${name}, ${n} changements, graine ${seed0 * 100003 + i}`, JSON.stringify(mutate(p, seed0 * 100003 + i, n, models))]);
}
let bad = 0;
let alerts = 0;
const codes = new Set();
const start = Date.now();
let done = 0;
for (const [name, text] of cases) {
  // Une minute par lancement : le reste se couvre avec une autre graine.
  if (Date.now() - start > 90_000) break;
  done++;
  const [a, b] = [results(ref, text), results(now, text)];
  alerts += a.alertes?.length ?? 0;
  for (const x of a.alertes ?? []) codes.add(x.code);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const [x, y] = [plain(a[k]), plain(b[k])];
    if (x === y) continue;
    if (++bad <= 12) {
      let i = 0;
      while (x?.[i] === y?.[i]) i++;
      console.log(`DIFFÉRENT ${name} : ${k}\n  référence …${x?.slice(Math.max(0, i - 60), i + 100)}\n  en cours  …${y?.slice(Math.max(0, i - 60), i + 100)}`);
    }
  }
}
console.log(`${done} projets sur ${cases.length}, ${alerts} alertes de ${codes.size} sortes, ${bad} différence(s), ${((Date.now() - start) / 1000).toFixed(0)} s`);
process.exit(bad ? 1 : 0);
