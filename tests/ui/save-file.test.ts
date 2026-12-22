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
  await fireEvent.click(screen.getByRole('button', { name: /^Télécharger le projet/ }));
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
