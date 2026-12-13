import { globSync, readFileSync } from 'node:fs';
import { parse } from 'svelte/compiler';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const components = globSync('src/**/*.svelte').map((path) => ({ path: path.replaceAll('\\', '/'), text: read(path) }));

type Node = { type: string; name?: string; start: number; end: number; attributes?: { name?: string; start: number; end: number }[] };
/** Tous les boutons d'un composant, avec la balise qui les contient directement (les blocs {#if}, {#each} ne comptent pas). */
function buttonsOf(text: string) {
  const found: { attr: (name: string) => string; label: string; parent: string }[] = [];
  const attrOf = (el: Node | undefined, name: string) => { const a = el?.attributes?.find((x) => x.name === name); return a ? text.slice(a.start, a.end) : ''; };
  const walk = (n: unknown, parent?: Node): void => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (const x of n) walk(x, parent); return; }
    const el = n as Node;
    const tag = el.type === 'RegularElement' || el.type === 'Component';
    if (el.type === 'RegularElement' && el.name === 'button')
      found.push({ attr: (name) => attrOf(el, name), parent: attrOf(parent, 'class'), label: text.slice(el.start, el.end).replace(/^<button(?:=>|[^>])*>|<[^>]*>/g, '').trim() });
    for (const v of Object.values(el)) walk(v, tag ? el : parent);
  };
  walk(parse(text, { modern: true }).fragment);
  return found;
}
const buttons = components.flatMap(({ path, text }) => buttonsOf(text).map((b) => ({ path, ...b })));

it('un bouton désactivé ne réagit pas au survol', () => {
  expect(read('src/ui/theme.css')).toMatch(/^button:hover:where\(:not\(:disabled\)\) \{/m);
});

it('le lien-icône « Voir la configuration » suit la taille tactile, comme la corbeille à côté', () => {
  expect(read('src/ui/DeviceForm.svelte')).toMatch(/\.to-config \{ display: inline-grid;[^}]*min-width: var\(--target-size\); min-height: var\(--target-size\);/);
});

it('les bandeaux n’écrasent pas leur bouton, précédent et suivant passent à la ligne plutôt que de s’étirer', () => {
  expect(read('src/ui/theme.css')).toMatch(/^\.banner > button \{ flex: none; \}/m);
  expect(read('src/ui/UpdateBanner.svelte')).toMatch(/button \{ flex: none; \}/);
  expect(read('src/ui/DeviceForm.svelte')).toMatch(/\.pager \{ display: flex; flex-wrap: wrap;/);
  expect(read('src/ui/DeviceForm.svelte')).toMatch(/\.pager button \{ overflow-wrap: anywhere; \}/);
});

describe('tailles de bouton partagées', () => {
  it('trois tailles et leurs variantes vivent dans theme.css', () => {
    const css = read('src/ui/theme.css');
    for (const name of ['small', 'icon-btn', 'primary', 'add', 'remove', 'danger']) expect(css).toMatch(new RegExp(`^button\\.${name}(:hover)? \\{`, 'm'));
  });

  it('aucun composant ne redéfinit la taille d’un bouton d’action', () => {
    const own = components.flatMap(({ path, text }) =>
      [...(text.match(/<style>([\s\S]*)<\/style>/)?.[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        // Les onglets de catégorie ne sont pas des boutons d'action ; « padding: 0 » : bouton réduit à son icône.
        .filter(([, sel, body]) => /(\bbutton|\.(small|icon-btn|remove|add|primary|danger))(?![\w-])/.test(sel) && !sel.includes('.tabs') && /padding: (?!0;)|font-size/.test(body))
        .map(([, sel]) => `${path} ${sel.trim()}`));
    expect(own).toEqual([]);
  });

  it('la grille des champs n’enferme aucun bouton au libellé long dans une colonne', () => {
    expect(buttons.length).toBeGreaterThan(70);
    expect(buttons.filter((b) => /"entry\b/.test(b.parent) && b.label.length > 20).map((b) => `${b.path} ${b.label}`)).toEqual([]);
  });

  it('un bouton « Retirer » ou « Supprimer » porte le style de retrait, icônes comprises', () => {
    const removals = buttons.filter((b) => /^(Retirer|Supprimer)/.test(b.label) || /="(Retirer|Supprimer)/.test(b.attr('aria-label') + b.attr('title')));
    expect(removals.length).toBeGreaterThan(15);
    expect(removals.filter((b) => !/"(small|icon-btn) remove"/.test(b.attr('class'))).map((b) => `${b.path} ${b.label}`)).toEqual([]);
  });
});
