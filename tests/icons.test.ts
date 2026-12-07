import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Les tests tournent depuis la racine du projet (npm test).
const at = (path: string) => resolve(process.cwd(), path);
const read = (path: string) => readFileSync(at(path), 'utf8');

/** Largeur et hauteur lues dans l'en-tête IHDR d'un PNG. */
function pngSize(path: string): [number, number] {
  const bytes = readFileSync(at(path));
  expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

/** Icônes déclarées dans le manifeste de vite.config.ts, quel que soit l'ordre des clés. */
function manifestIcons(): { src: string; sizes: string; purpose?: string }[] {
  const config = read('vite.config.ts');
  const block = config.slice(config.indexOf('icons:'));
  const entries = block.slice(0, block.indexOf(']')).match(/\{[^}]*\}/g) ?? [];
  const field = (entry: string, key: string) => entry.match(new RegExp(`${key}:\\s*['"]([^'"]+)['"]`))?.[1];
  return entries.map((entry) => ({
    src: field(entry, 'src') ?? '',
    sizes: field(entry, 'sizes') ?? '',
    purpose: field(entry, 'purpose'),
  }));
}

describe('icônes de Koala', () => {
  it("l'icône d'onglet est le koala, lisible aussi sur un onglet sombre", () => {
    const svg = read('public/favicon.svg');
    expect(svg).toContain('<title>Koala</title>');
    expect(svg).toContain('#2F5D50');
    expect(svg).not.toContain('#1d4ed8');
    expect(svg).toMatch(/prefers-color-scheme:\s*dark/);
  });

  it('la couleur de thème (manifeste et page) est celle du logo', () => {
    expect(read('vite.config.ts')).toContain("theme_color: '#2F5D50'");
    expect(read('index.html')).toContain('<meta name="theme-color" content="#2F5D50" />');
  });

  it('chaque icône du manifeste existe dans public/ et a la taille annoncée', () => {
    const icons = manifestIcons();
    expect(icons.length).toBeGreaterThan(0);
    for (const { src, sizes } of icons) {
      expect(existsSync(at(`public/${src}`)), src).toBe(true);
      const [w, h] = sizes.split('x').map(Number);
      expect(pngSize(`public/${src}`), src).toEqual([w, h]);
    }
  });

  it("l'icône « maskable » est séparée de l'icône normale", () => {
    const purposes = manifestIcons().map((icon) => icon.purpose ?? 'any');
    expect(purposes).toContain('maskable');
    expect(purposes).toContain('any');
    expect(purposes.some((p) => p.split(/\s+/).length > 1)).toBe(false);
  });
});
