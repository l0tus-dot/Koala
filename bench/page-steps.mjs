// Gestes communs à page.mjs et profile.mjs.
import { campus, fixIds, loadCore } from './projects.mjs';

const reset = fixIds();
export const core = await loadCore('ref');

export function projectText(size) {
  reset();
  const example = core.EXAMPLES.find((e) => e.id === size);
  if (example) return JSON.stringify(example.open());
  const [, only] = /^seul:(.+)$/.exec(size) ?? [];
  if (only) {
    const p = campus(20, 0);
    const d = p.devices.find((x) => x.model === only) ?? { ...p.devices.find((x) => x.kind === core.MODELS.find((m) => m.key === only).kind), model: only };
    const { zones: _, ...rest } = p;
    return JSON.stringify({ ...rest, mode: 'single', devices: [{ ...d, zone: undefined }] });
  }
  const [d, h] = size.split('/').map(Number);
  return JSON.stringify(campus(d, h));
}

/** Dans la page : gestes et mesures. */
export const inPage = () => {
  const post = new MessageChannel();
  const text = (b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim();
  const k = window.__k = {
    longs: [], stamps: [],
    painted: () => new Promise((r) => requestAnimationFrame(() => { post.port1.onmessage = r; post.port2.postMessage(0); })),
    wait: (n) => new Promise((r) => setTimeout(r, n)),
    find: (re, sel = 'button, [role=radio], [role=menuitem]', root = document) => [...root.querySelectorAll(sel)].find((b) => re.test(text(b))),
    click: (re, sel) => { const b = k.find(re, sel); if (!b) throw new Error(`Introuvable : ${re}`); b.click(); },
    until: async (test) => { const end = performance.now() + 90000; while (!test()) { if (performance.now() > end) throw new Error('Trop long'); await new Promise((r) => requestAnimationFrame(r)); } },
    type: (el, v) => { el.focus(); el.value = v; el.dispatchEvent(new InputEvent('input', { bubbles: true, data: 'x', inputType: 'insertText' })); },
    async step(act, test) {
      k.longs.length = 0;
      const t = performance.now();
      await act();
      if (test) await k.until(test);
      await k.painted();
      return performance.now() - t;
    },
    async keys(find, prefix, n = 8) {
      k.longs.length = 0;
      const el = find();
      if (!el) throw new Error(`Champ introuvable : ${prefix}`);
      const l = [];
      for (let i = 0; i < n; i++) {
        const t = performance.now();
        k.type(find(), prefix + 'x'.repeat((i % 5) + 1));
        await k.painted();
        l.push(performance.now() - t);
        await k.wait(260);
      }
      return l.sort((a, b) => a - b)[n >> 1];
    },
    watch(type) { k.stamps.length = 0; k.on = (e) => { const t = performance.now(); void e; k.painted().then(() => k.stamps.push(performance.now() - t)); }; k.type_ = type; addEventListener(type, k.on, { capture: true, passive: true }); },
    unwatch() { removeEventListener(k.type_, k.on, { capture: true }); return [...k.stamps].sort((a, b) => a - b)[k.stamps.length >> 1] ?? null; },
  };
  try { new PerformanceObserver((l) => k.longs.push(...l.getEntries().map((e) => e.duration))).observe({ type: 'longtask' }); } catch { /* absent */ }
};
export const S = {
  ouvrir: (t) => window.__k.step(() => { const i = document.querySelector('input[type=file]'); const d = new DataTransfer(); d.items.add(new File([t], 'p.json', { type: 'application/json' })); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); }, () => document.querySelector('.card')),
};
export const steps = [
  ['frappe : nom de l’équipement', () => window.__k.keys(() => [...document.querySelectorAll('.editor input[type=text], .editor input:not([type])')][0], 'NOM-'), 8],
  ['case cochée', () => window.__k.step(() => document.querySelector('.editor input[type=checkbox]').click()), 1],
  ['autre rubrique', () => window.__k.step(() => { const b = [...document.querySelectorAll('.editor nav button, .editor [role=tab]')]; b[b.length - 1].click(); }), 1],
  ['autre équipement', () => window.__k.step(() => { const c = [...document.querySelectorAll('.card')]; c[Math.min(c.length - 1, 1)].click(); }), 1, 'project'],
  ['ajouter un switch', () => window.__k.step(() => window.__k.click(/Switch$/, '.rail-add, .side button')), 1, 'project'],
  ['annuler', () => window.__k.step(() => window.__k.click(/^Annuler/, 'button')), 1, 'project'],
  ['frappe : nom du projet', () => window.__k.keys(() => document.querySelector('.bar input, header input'), 'Projet '), 8],
  ['page plan', () => window.__k.step(() => window.__k.click(/^Plan/, '.plan-link'), () => document.querySelector('.editor.plan input')), 1, 'project'],
  ['frappe : plan d’adressage', () => window.__k.keys(() => [...document.querySelectorAll('.editor.plan input')].find((x) => /ADMIN|DIRECTION|PROFS|[A-Z]{3}/i.test(x.value)) ?? document.querySelectorAll('.editor.plan input')[1], 'VLAN-'), 8, 'project'],
  ['page Configurations', () => window.__k.step(() => window.__k.click(/^Configurations/, '.plan-link'), () => window.__k.find(/Tout télécharger/)), 1, 'project'],
  ['tout déplier', () => window.__k.step(() => window.__k.click(/^Tout déplier/)), 1, 'project small'],
  ['tout télécharger', () => window.__k.step(async () => { HTMLAnchorElement.prototype.click = function () { window.__sent = (window.__sent ?? 0) + 1; }; window.__sent = 0; window.__k.click(/^Tout télécharger/); await window.__k.painted(); window.__k.find(/quand même$/)?.click(); }, () => window.__sent), 1, 'project'],
  ['ouvrir le schéma', () => window.__k.step(() => window.__k.click(/^Schéma/, '.plan-link'), () => document.querySelectorAll('.svelte-flow__node').length && document.querySelectorAll('.svelte-flow__edge').length), 1, 'project'],
  ['choisir un équipement', () => window.__k.step(() => { const n = document.querySelector('.svelte-flow__node-device'); n.focus(); n.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true })); }, () => document.querySelector('.svelte-flow__node.selected')), 1, 'project'],
  ['frappe : nom sur le schéma', () => window.__k.keys(() => [...document.querySelectorAll('aside input[type=text], aside input:not([type])')][0], 'SCH-'), 8, 'project'],
  ['panne simulée', () => window.__k.step(() => window.__k.click(/Simuler sa panne/, 'aside button, aside label, aside input')), 1, 'project'],
  ['filtre', () => window.__k.step(() => { const s = document.querySelector('select[aria-label="Mettre en avant"]'); s.value = 'kind:router'; s.dispatchEvent(new Event('change', { bubbles: true })); }), 1, 'project'],
  ['frappe : recherche', () => window.__k.keys(() => document.querySelector('input[aria-label^="Chercher un équipement"]'), 'SW', 4), 4, 'project'],
  ['DRAG'], ['ZOOM'],
  ['organiser', () => window.__k.step(() => window.__k.click(/^Organiser/)), 1, 'project'],
  ['vue Ports', () => window.__k.step(() => window.__k.click(/^Ports$/, '[role=radio], label, input[type=radio]'), () => document.querySelector('[data-jack]') && document.querySelector('.svelte-flow__edge')), 1, 'project'],
  ['DRAG PORTS'],
  ['image PNG', () => window.__k.step(async () => { window.__png = 0; const f = URL.createObjectURL; URL.createObjectURL = (b) => { if (b.type === 'image/png') window.__png = b.size; return f.call(URL, b); }; window.__k.click(/image/i, '[role=toolbar] button'); }, () => window.__png || /n’a pas pu créer/.test(document.body.textContent)), 1, 'project'],
  ['enregistrer', () => window.__k.step(async () => { window.__json = 0; delete window.showSaveFilePicker; window.showSaveFilePicker = undefined; const f = URL.createObjectURL; URL.createObjectURL = (b) => { if (b.type === 'application/json') window.__json = 1; return f.call(URL, b); }; HTMLAnchorElement.prototype.click = () => {}; window.__k.click(/^Enregistrer$/); await window.__k.painted(); if (!window.__json) window.__k.click(/^Enregistrer (le projet|dans)/, 'dialog button'); }, () => window.__json), 1],
];

export const work = async (cdp) => { const { metrics } = await cdp.send('Performance.getMetrics'); const g = (n) => metrics.find((m) => m.name === n).value; return { task: g('TaskDuration') * 1000, heap: g('JSHeapUsedSize') / 1e6, nodes: g('Nodes') }; };
/** Plus rien ne tourne depuis 700 ms (15 s au plus) : validation, historique et brouillon sont faits. Vu de l'extérieur : ralentie, la page ne mesure pas ses propres minuteries. */
export const calm = async (cdp) => { for (let quiet = 0, n = 0, last = (await work(cdp)).task; quiet < 7 && n < 150; n++) { await new Promise((r) => setTimeout(r, 100)); const now = (await work(cdp)).task; quiet = now - last < 20 ? quiet + 1 : 0; last = now; } };
