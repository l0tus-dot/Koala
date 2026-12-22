import { flushSync, tick } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { app, closeProject, hasChanges, notice, openFile, openProject } from '../../src/ui/state.svelte';
import { validProject } from '../validation/helpers';

const { createObjectURL, revokeObjectURL } = URL;
const win = window as unknown as { showSaveFilePicker?: unknown };
let written = '';
let clicks: ReturnType<typeof vi.spyOn>;
const handle = (close = async () => {}) => ({ createWritable: async () => ({ write: async (t: string) => { written = t; }, close, abort: async () => {} }) });

beforeEach(() => {
  closeProject();
  localStorage.clear();
  written = '';
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  clicks = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  openProject(validProject());
  render(App);
  app.project!.name = 'Modifié';
  flushSync();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete win.showSaveFilePicker;
  Object.assign(URL, { createObjectURL, revokeObjectURL });
});
const dialog = () => document.querySelector<HTMLDialogElement>('dialog.save')!;
async function save(picker?: () => Promise<unknown>) {
  if (picker) win.showSaveFilePicker = vi.fn(picker);
  await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
  await fireEvent.click(screen.getByRole('button', { name: /^Enregistrer le projet/ }));
  await new Promise((r) => setTimeout(r, 20));
  await tick();
}

it('fichier écrit : enregistré, avec le nom proposé, sans second téléchargement', async () => {
  await save(async () => handle());
  expect(JSON.parse(written).name).toBe('Modifié');
  expect(win.showSaveFilePicker).toHaveBeenCalledWith(expect.objectContaining({ suggestedName: expect.stringMatching(/\.json$/) }));
  expect([hasChanges(), dialog().open, clicks.mock.calls.length]).toEqual([false, false, 0]);
});

it('choix du fichier annulé : toujours à enregistrer, la fenêtre reste', async () => {
  await save(async () => { throw new DOMException('', 'AbortError'); });
  expect([hasChanges(), dialog().open, clicks.mock.calls.length]).toEqual([true, true, 0]);
  expect(notice.error).toBe('');
});

it('écriture impossible (clé USB retirée, disque plein) : c’est dit, et toujours à enregistrer', async () => {
  await save(async () => handle(async () => { throw new DOMException('', 'QuotaExceededError'); }));
  expect(hasChanges()).toBe(true);
  expect(dialog().textContent).toContain('n’a pas pu être écrit');
});

it('fenêtre de choix refusée par le navigateur, ou absente : téléchargement comme avant', async () => {
  await save(async () => { throw new DOMException('', 'SecurityError'); });
  expect([hasChanges(), dialog().open, clicks.mock.calls.length]).toEqual([false, false, 1]);
});

it('fichier d’un Koala plus récent : la fenêtre d’enregistrement le rappelle, pas pour un autre projet', async () => {
  await openFile(new File([JSON.stringify({ ...validProject(), koalaVersion: '99.0.0' })], 'tp.json'));
  await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
  expect(dialog().textContent).toContain('Koala 99.0.0');
  openProject(validProject());
  await tick();
  expect(dialog().textContent).not.toContain('99.0.0');
});

/** Fichier choisi sous Windows : garde ce qui y est écrit, comme un vrai. */
const disk = (name: string) => {
  const f = { name, text: '', writes: 0, broken: false, createWritable: async () => {
    if (f.broken) throw new DOMException('', 'NotFoundError');
    let next = '';
    return { write: async (t: string) => { next = t; }, close: async () => { f.text = next; f.writes++; } };
  } };
  return f;
};
const click = async (name: string | RegExp) => {
  await fireEvent.click(screen.getByRole('button', { name }));
  await new Promise((r) => setTimeout(r, 20));
  await tick();
};
const openSave = () => click('Enregistrer');
const box = () => screen.getByRole('checkbox', { name: 'Inclure les mots de passe' }) as HTMLInputElement;
const edit = (name: string) => { app.project!.name = name; flushSync(); };

it('deuxième enregistrement : le même fichier est remplacé, sans redemander où', async () => {
  const f = disk('tp.json');
  await save(async () => f);
  edit('Encore modifié');
  await openSave();
  expect(dialog().textContent).toContain('sera enregistré dans tp.json, à la place de sa version précédente');
  await click('Enregistrer dans tp.json');
  expect(win.showSaveFilePicker).toHaveBeenCalledTimes(1);
  expect([f.writes, JSON.parse(f.text).name, hasChanges(), dialog().open]).toEqual([2, 'Encore modifié', false, false]);
});

it('« Enregistrer sous… » : un autre fichier, retenu à son tour ; choix annulé, le premier reste', async () => {
  const [f, g] = [disk('tp.json'), disk('copie.json')];
  await save(async () => f);
  edit('Deux');
  await openSave();
  win.showSaveFilePicker = vi.fn(async () => { throw new DOMException('', 'AbortError'); });
  await click('Enregistrer sous…');
  expect([hasChanges(), dialog().open, !!screen.getByRole('button', { name: 'Enregistrer dans tp.json' })]).toEqual([true, true, true]);
  win.showSaveFilePicker = vi.fn(async () => g);
  await click('Enregistrer sous…');
  expect([JSON.parse(f.text).name, JSON.parse(g.text).name]).toEqual(['Modifié', 'Deux']);
  await openSave();
  expect(screen.getByRole('button', { name: 'Enregistrer dans copie.json' })).toBeTruthy();
});

it('fichier avec mots de passe : le choix est retenu, et les retirer est dit', async () => {
  const f = disk('tp.json');
  win.showSaveFilePicker = vi.fn(async () => f);
  await openSave();
  await fireEvent.click(box());
  await click(/^Enregistrer le projet/);
  await openSave();
  expect(box().checked).toBe(true);
  await fireEvent.click(box());
  expect(dialog().textContent).toContain('tp.json contient des mots de passe : ils en seront retirés');
});

it('fichier sans mot de passe : la case reste décochée', async () => {
  await save(async () => disk('tp.json'));
  await openSave();
  expect(box().checked).toBe(false);
});

it('fichier déplacé ou supprimé : c’est dit, rien n’est marqué enregistré, et un autre peut être choisi', async () => {
  const f = disk('tp.json');
  await save(async () => f);
  f.broken = true;
  edit('Deux');
  await openSave();
  await click('Enregistrer dans tp.json');
  expect([hasChanges(), dialog().open]).toEqual([true, true]);
  expect(dialog().textContent).toContain('n’a pas pu être écrit');
  expect(screen.getByRole('button', { name: 'Enregistrer sous…' })).toBeTruthy();
});

it('autre projet : le fichier est oublié ; « Accueil » puis « Reprendre » : il est gardé', async () => {
  await save(async () => disk('tp.json'));
  closeProject();
  await tick();
  await click(/^Reprendre/);
  await openSave();
  expect(screen.getByRole('button', { name: 'Enregistrer dans tp.json' })).toBeTruthy();
  openProject({ ...validProject(), name: 'Autre' });
  await tick();
  expect(screen.queryByRole('button', { name: 'Enregistrer dans tp.json' })).toBeNull();
});

it('navigateur sans fenêtre de choix : pas de fichier retenu', async () => {
  await save();
  await openSave();
  expect(screen.queryByRole('button', { name: 'Enregistrer sous…' })).toBeNull();
});

it('projet quitté sans être gardé : « Reprendre » rend l’ancien, sans le fichier de l’autre', async () => {
  closeProject();
  openProject({ ...validProject(), name: 'B' });
  await tick();
  await save(async () => disk('b.json'));
  edit('B modifié');
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('', 'QuotaExceededError'); });
  closeProject();
  full.mockRestore();
  await tick();
  await click(/^Reprendre/);
  expect(app.project!.name).toBe('Modifié');
  await openSave();
  expect(screen.queryByRole('button', { name: 'Enregistrer dans b.json' })).toBeNull();
});

/** Fichier dont l'écriture attend end(). */
function slow(name: string) {
  let end!: (failed?: boolean) => void;
  const wait = new Promise<void>((ok, no) => { end = (failed) => (failed ? no(new Error('disque')) : ok()); });
  return { file: { name, createWritable: async () => ({ write: async () => {}, close: () => wait }) }, end };
}

it('autre projet ouvert pendant l’écriture : il ne reçoit pas le fichier du premier', async () => {
  const s = slow('a.json');
  await save(async () => s.file);
  openProject({ ...validProject(), name: 'B' });
  flushSync();
  edit('B modifié');
  s.end();
  await new Promise((r) => setTimeout(r, 20));
  await openSave();
  expect(hasChanges()).toBe(true);
  expect(screen.queryByRole('button', { name: 'Enregistrer dans a.json' })).toBeNull();
});

it('« Annuler » puis échec de l’écriture : pas de vieux message à la réouverture', async () => {
  const s = slow('a.json');
  await save(async () => s.file);
  await click('Annuler');
  s.end(true);
  await new Promise((r) => setTimeout(r, 20));
  await openSave();
  expect(dialog().textContent).not.toContain('n’a pas pu être écrit');
});

it('fichier déposé pendant que « Enregistrer » est ouvert : ignoré', async () => {
  await openSave();
  const file = new File([JSON.stringify({ ...validProject(), name: 'Déposé' })], 'b.json');
  await fireEvent.dragEnter(window, { dataTransfer: { files: [file], types: ['Files'] } });
  expect(document.body.textContent).not.toContain('Dépose le fichier');
  await fireEvent.drop(window, { dataTransfer: { files: [file], types: ['Files'] } });
  await new Promise((r) => setTimeout(r, 20));
  expect(screen.queryByRole('button', { name: 'Remplacer le projet' })).toBeNull();
  expect(app.project!.name).toBe('Modifié');
});

it('fichier avec mots de passe, projet qui n’en a plus : pas d’alerte à tort', async () => {
  win.showSaveFilePicker = vi.fn(async () => disk('tp.json'));
  await openSave();
  await fireEvent.click(box());
  await click(/^Enregistrer le projet/);
  app.project!.devices = [];
  flushSync();
  await openSave();
  expect(dialog().textContent).not.toContain('mots de passe en clair');
});
