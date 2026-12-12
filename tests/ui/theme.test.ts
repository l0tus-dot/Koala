import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(process.cwd(), 'src', 'ui', 'theme.css'), 'utf8').replace(/\r\n/g, '\n');
const assistant = readFileSync(join(process.cwd(), 'src', 'ui', 'VlsmAssistant.svelte'), 'utf8');

/** Variables d'un bloc :root (clair : le premier ; sombre : celui du media prefers-color-scheme: dark). */
function vars(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
}
const light = vars(css.slice(0, css.indexOf('@media')));
const dark = { ...light, ...vars(css.slice(css.indexOf('@media'), css.indexOf('}\n}') + 3)) };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe('bordures des champs (C6)', () => {
  for (const [name, theme] of [['clair', light], ['sombre', dark]] as const) {
    it(`contraste d'au moins 3:1 sur le fond et la surface, thème ${name}`, () => {
      expect(theme['field-border']).toBeDefined();
      expect(contrast(theme['field-border'], theme.surface)).toBeGreaterThanOrEqual(3);
      expect(contrast(theme['field-border'], theme.bg)).toBeGreaterThanOrEqual(3);
    });
  }

  it('les champs texte, nombre, mot de passe, listes et zones de texte utilisent cette bordure', () => {
    const fieldRules = [...css.matchAll(/([^{}]*(?:input|select|textarea)[^{}]*)\{([^}]*)\}/g)]
      .filter((m) => /border:/.test(m[2]));
    expect(fieldRules.length).toBeGreaterThan(0);
    for (const m of fieldRules) expect(m[2]).toContain('var(--field-border)');
    expect(css).toMatch(/textarea[^{]*\{[^}]*var\(--field-border\)/);
    expect(assistant).not.toMatch(/select \{[^}]*var\(--border\)/);
  });
});

describe('en-tête collant du formulaire', () => {
  const workspace = readFileSync(join(process.cwd(), 'src', 'ui', 'Workspace.svelte'), 'utf8').replace(/\r\n/g, '\n');
  it('les textes masqués (lecteurs d’écran) restent dans leur zone : la page ne défile pas dans le vide', () => {
    expect(workspace).toMatch(/\.pane \{[^}]*position: relative/);
  });
  it('grand écran : la zone du formulaire garde une marge de défilement', () => {
    expect(workspace).toMatch(/\.editor \{[^}]*scroll-padding-top/);
  });
  it('écran étroit : la page garde la même marge (c’est elle qui défile)', () => {
    const narrow = workspace.slice(workspace.indexOf('@media (max-width: 56.25rem)'));
    expect(narrow).toMatch(/:global\(html\) \{[^}]*scroll-padding-top/);
  });
});

describe('coloration de la configuration (direction « fibres »)', () => {
  it('ne reprend ni les teintes des brins ni le vert : mots-clés et adresses en texte, commentaires en gris', () => {
    expect(css).toMatch(/--code-keyword: var\(--text\)/);
    expect(css).toMatch(/--code-addr: var\(--text\)/);
    expect(css).toMatch(/--code-comment: var\(--muted\)/);
  });
});

describe('rail vert sapin et accent (direction « fibres »)', () => {
  for (const [name, theme] of [['clair', light], ['sombre', dark]] as const) {
    it(`textes lisibles (4,5:1) sur le rail et sur la plaque de sélection, thème ${name}`, () => {
      expect(contrast(theme['rail-ink'], theme.rail)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme['rail-muted'], theme.rail)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme['rail-on-ink'], theme['rail-on'])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme['rail-on-muted'], theme['rail-on'])).toBeGreaterThanOrEqual(4.5);
      // Anneau de focus clair (--accent redéfini sur le rail) : au moins 3:1 sur le rail.
      expect(contrast(theme['rail-ink'], theme.rail)).toBeGreaterThanOrEqual(3);
    });
    it(`accent et mots-clés lisibles sur la surface et le fond, thème ${name}`, () => {
      expect(contrast(theme.accent, theme.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme['accent-text'], theme.accent)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.muted, theme.bg)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
