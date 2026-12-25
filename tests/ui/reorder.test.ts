import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App.svelte';
import { generateDevice } from '../../src/generators/cisco-ios';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import { loadDraft } from '../../src/persistence/draft';
import { parseProjectFile, serializeProject } from '../../src/persistence/file';
import { nearest } from '../../src/ui/motion/reorder';
import { clearToasts, toasts } from '../../src/ui/motion/toasts.svelte';
import { defaultSettings } from '../../src/ui/settings-list';
import { settings } from '../../src/ui/settings.svelte';
import { addDevice, app, closeProject, hasChanges, markSaved, moveDevice, openProject, projectSnapshot, removeDevice, selectDevice } from '../../src/ui/state.svelte';

function open(...names: string[]) {
  const p = newProject('TP', 'project');
  p.devices = names.map((n) => Object.assign(n.startsWith('R') ? newRouter() : newSwitch(), { hostname: n }));
  markSaved(p);
  openProject(p);
}
const names = () => app.project!.devices.map((d) => d.hostname).join(' ');
const id = (name: string) => app.project!.devices.find((d) => d.hostname === name)!.id;

beforeEach(() => {
  localStorage.clear();
  Object.assign(settings, defaultSettings());
  open('A', 'B', 'C', 'R1');
});
afterEach(() => {
  cleanup();
  clearToasts();
  closeProject();
  vi.restoreAllMocks();
  Object.assign(settings, defaultSettings());
});

describe('déplacer un équipement', () => {
  it.each([['R1', 0, 'R1 A B C'], ['A', 3, 'B C R1 A'], ['A', 2, 'B C A R1'], ['C', 1, 'A C B R1'], ['B', 1, 'A B C R1'], ['B', 9, 'A C R1 B']])(
    '%s à la place %i', (name, to, expected) => {
      moveDevice(id(name), to);
      expect(names()).toBe(expected);
    });

  it('enregistré aussitôt, gardé après rechargement et dans le fichier du projet', () => {
    moveDevice(id('R1'), 0);
    expect(loadDraft()!.devices.map((d) => d.hostname)).toEqual(['R1', 'A', 'B', 'C']);
    const file = parseProjectFile(serializeProject(projectSnapshot()!, { includePasswords: true }));
    expect(file.ok && file.project.devices.map((d) => d.hostname)).toEqual(['R1', 'A', 'B', 'C']);
  });

  it('compte comme une modification à enregistrer ; reposé à sa place, non', async () => {
    expect(hasChanges()).toBe(false);
    moveDevice(id('A'), 1);
    expect(hasChanges()).toBe(true);
    moveDevice(id('A'), 0);
    expect(hasChanges()).toBe(false);
  });

  it('sauvegarde refusée : ordre précédent rétabli, et un message', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('plein'); });
    expect(moveDevice(id('R1'), 0)).toBe(false);
    expect(names()).toBe('A B C R1');
    expect(toasts.list[0].text).toContain('ordre');
  });

  it('ajout à la fin ; suppression et annulation ne dérangent pas les autres', () => {
    moveDevice(id('R1'), 0);
    addDevice('switch');
    expect(names()).toBe('R1 A B C SW1');
    const undo = removeDevice(id('A'));
    expect(names()).toBe('R1 B C SW1');
    moveDevice(id('SW1'), 0);
    expect(names()).toBe('SW1 R1 B C');
    undo();
    expect(names()).toBe('SW1 R1 A B C');
  });

  it('les configurations générées ne changent pas', () => {
    const text = () => Object.fromEntries(app.project!.devices.map((d) => [d.hostname, generateDevice(app.project!, d)]));
    const before = JSON.stringify(Object.entries(text()).sort());
    moveDevice(id('R1'), 0);
    expect(JSON.stringify(Object.entries(text()).sort())).toBe(before);
  });

  it('équipement ouvert inchangé ; identifiant inconnu sans effet', () => {
    selectDevice(id('B'));
    moveDevice(id('B'), 0);
    expect(app.selectedDeviceId).toBe(id('B'));
    moveDevice('?', 0);
    expect(names()).toBe('B A C R1');
  });
});

it('emplacement le plus proche, dans une colonne ou une grille', () => {
  const column = [0, 50, 130].map((y) => ({ x: 0, y }));
  expect([-20, 24, 26, 89, 91, 500].map((y) => nearest(column, 0, y))).toEqual([0, 0, 1, 1, 2, 2]);
  const grid = [[0, 0], [100, 0], [0, 50]].map(([x, y]) => ({ x, y }));
  expect([nearest(grid, 90, 10), nearest(grid, 10, 40), nearest(grid, 90, 60)]).toEqual([1, 2, 1]);
});

describe('au clavier, dans le menu', () => {
  const grip = (name: string) => screen.getByRole('button', { name: `Déplacer ${name}` });
  const shown = () => [...document.querySelectorAll('.devices .host')].map((e) => e.textContent).join(' ');
  const said = () => document.querySelector('.devices ~ [role="status"]')!.textContent;
  const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
  beforeEach(() => { render(App); });

  it('saisir, déplacer, déposer : ordre, annonces et focus', async () => {
    grip('A').focus();
    await press(' ');
    expect(said()).toContain('place 1 sur 4');
    await press('ArrowUp');
    await press('ArrowDown');
    await press('ArrowDown');
    expect(said()).toContain('lace 3 sur 4');
    expect(names()).toBe('A B C R1');
    await press(' ');
    await tick();
    expect(names()).toBe('B C A R1');
    expect(shown()).toBe('B C A R1');
    expect(said()).toContain('déposé');
    expect(document.activeElement).toBe(grip('A'));
    expect(document.querySelector('[data-drag], .devices li[style*="order"]')).toBeNull();
  });

  it('Échap ou focus perdu : rien ne bouge', async () => {
    for (const leave of [() => press('Escape'), () => { (document.activeElement as HTMLElement).blur(); return tick(); }]) {
      grip('A').focus();
      await press('Enter');
      await press('ArrowDown');
      await leave();
      expect(names()).toBe('A B C R1');
      expect(document.querySelector('[data-drag], .devices li[style*="order"]')).toBeNull();
    }
  });

  it('liste changée pendant la saisie : abandon sans rien corrompre', async () => {
    grip('A').focus();
    await press(' ');
    await press('ArrowDown');
    addDevice('switch');
    await tick();
    grip('A').focus();
    await press(' ');
    expect(names()).toBe('A B C R1 SW1');
  });

  it('même ordre sur la page « Configurations »', async () => {
    moveDevice(id('R1'), 0);
    await fireEvent.click(within(document.querySelector<HTMLElement>('nav.side')!).getByRole('button', { name: /^Configurations/ }));
    const text = document.querySelector('main')!.lastElementChild!.parentElement!.textContent!;
    expect(text.lastIndexOf('R1')).toBeLessThan(text.lastIndexOf('C'));
  });

  it('pas de poignée avec un seul équipement, ni avec un tri automatique ; le tri ne touche pas l’ordre', async () => {
    expect(screen.getAllByRole('button', { name: /^Déplacer / })).toHaveLength(4);
    settings.deviceSort = 'name';
    await tick();
    expect(screen.queryByRole('button', { name: /^Déplacer / })).toBeNull();
    settings.deviceSort = 'added';
    open('A');
    await tick();
    expect(screen.queryByRole('button', { name: /^Déplacer / })).toBeNull();
    open();
    await tick();
    expect(document.querySelectorAll('.devices li:not([inert])')).toHaveLength(0);
  });
});

it('équipement saisi puis disparu (annulation) : déplacement annulé, sans erreur', async () => {
  const errors: string[] = [];
  const note = (e: ErrorEvent) => { errors.push(e.message); e.preventDefault(); };
  addEventListener('error', note);
  render(App);
  const grip = (name: string) => screen.getByRole('button', { name: `Déplacer ${name}` });
  await fireEvent.click(grip('R1'));
  removeDevice(id('R1'));
  await tick();
  await fireEvent.click(grip('A'));
  removeEventListener('error', note);
  expect(errors).toEqual([]);
  expect(names()).toBe('A B C');
});

it.each([['ArrowDown'], [' '], ['Escape']])('liste raccourcie pendant un déplacement, touche « %s » : annulé, et le bon nom est annoncé', async (key) => {
  const { container } = render(App);
  const grip = () => screen.getByRole('button', { name: 'Déplacer B' });
  grip().focus();
  await fireEvent.keyDown(grip(), { key: ' ' });
  removeDevice(id('A'));
  await tick();
  await fireEvent.keyDown(grip(), { key });
  expect(container.textContent).toContain('Déplacement annulé, B reste à sa place.');
  expect(names()).toBe('B C R1');
});
