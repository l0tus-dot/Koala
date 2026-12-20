import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App.svelte';
import { newProject, newRouter } from '../../src/model/factories';
import { DECORS, motif } from '../../src/ui/decor';
import { OPTIONS } from '../../src/ui/settings-list';
import { SETTINGS_KEY, resetSettings, settings, settingsPage } from '../../src/ui/settings.svelte';
import { app, closeProject, openProject, showConfigs, showPlan } from '../../src/ui/state.svelte';

beforeEach(() => {
  localStorage.clear();
  resetSettings();
  settingsPage.open = false;
  app.project = null;
  // jsdom ne mesure rien : chaque zone verte a 400 px libres sous son contenu.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return { top: 0, bottom: this.matches('nav, .hero') ? 700 : 300, left: 0, right: 0, width: 0, height: 0 } as DOMRect;
  });
});
afterEach(() => {
  cleanup();
  closeProject();
  vi.restoreAllMocks();
});

/** Zones décorées de l'écran affiché, hors vignettes des Paramètres. */
const zones = () => [...document.querySelectorAll<HTMLElement>('.decor')].filter((e) => !e.closest('.mini')).map((e) => e.dataset.zone).sort();
function open() {
  const p = newProject('TP', 'project');
  p.devices = [newRouter()];
  openProject(p);
}

describe('dessins', () => {
  it('chaque choix a ses dessins, et des nombres lisibles seulement', () => {
    for (const { value } of DECORS) for (const zone of ['page', 'rail', 'hero', 'title'] as const) {
      const m = motif(value, zone);
      if (value === 'none') expect(m).toBeNull();
      if (m) for (const p of m.groups.flatMap((g) => g.paths)) expect(p.d, `${value} ${zone}`).toMatch(/^M[-\d. MCLQZ]+$/);
    }
  });
});

describe('zones décorées', () => {
  it.each([
    ['leaves', ['hero', 'page', 'title'], ['page', 'title']],
    ['undergrowth', ['hero', 'page', 'title'], ['page', 'rail', 'title']],
    ['wood', ['hero', 'page', 'title'], ['page', 'rail', 'title']],
    ['wave', ['title'], ['title']],
    ['none', [], []],
  ] as const)('%s : accueil, plan et configurations', async (value, home, plan) => {
    settings.decor = value;
    render(App);
    await tick();
    expect(zones()).toEqual(home);
    open();
    showPlan();
    await tick();
    expect(zones()).toEqual(plan);
    showConfigs();
    await tick();
    expect(zones()).toEqual(plan);
  });

  it('un équipement : pas de dessin à côté de son nom', async () => {
    render(App);
    open();
    app.view = 'device';
    await tick();
    expect(zones()).not.toContain('title');
  });

  it('ignorées des lecteurs d’écran, sans changer le nom des titres', async () => {
    render(App);
    open();
    showPlan();
    await tick();
    for (const e of document.querySelectorAll<HTMLElement>('.decor')) {
      expect(e.getAttribute('aria-hidden')).toBe('true');
      // Les quatre bords : sinon le dessin irait jusqu'au bout de la grille.
      if (e.dataset.zone !== 'title') expect(e.style.gridArea.split('/')).toHaveLength(4);
    }
    expect(screen.getByRole('heading', { name: "Plan d'adressage" })).toBeTruthy();
  });

  it('menu trop rempli : le dessin de son pied disparaît', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 700 } as DOMRect);
    render(App);
    open();
    showPlan();
    await tick();
    expect(zones()).toEqual(['page', 'title']);
  });
});

describe('choix dans les Paramètres', () => {
  it('cinq choix avec aperçu ; appliqué tout de suite, retenu, annulable', async () => {
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Paramètres' }));
    const group = screen.getByRole('radiogroup', { name: 'Décorations' });
    const radios = within(group).getAllByRole<HTMLInputElement>('radio');
    expect(radios).toHaveLength(5);
    expect(group.querySelectorAll('.mini')).toHaveLength(5);
    expect(radios.filter((r) => r.checked).map((r) => r.value)).toEqual([OPTIONS.decor.default]);
    expect(zones()).toEqual(['page', 'rail', 'title']);

    await fireEvent.click(within(group).getByRole('radio', { name: /^Aucune/ }));
    expect(zones()).toEqual([]);
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!)).toEqual({ decor: 'none' });

    await fireEvent.click(within(document.querySelector<HTMLElement>('[data-option="decor"]')!).getByRole('button', { name: 'Remettre « Bois et collines » Décorations' }));
    expect(settings.decor).toBe(OPTIONS.decor.default);
    expect(localStorage.getItem(SETTINGS_KEY)).toBeNull();
  });
});
