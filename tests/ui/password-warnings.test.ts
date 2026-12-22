import { flushSync } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import type { Project } from '../../src/model/types';
import { resetSettings, settings } from '../../src/ui/settings.svelte';
import { closeProject, openProject, selectDevice } from '../../src/ui/state.svelte';
import { answerDialog } from './dialog-helpers';
import { validProject } from '../validation/helpers';

const { createObjectURL, revokeObjectURL } = URL;
const without = (p: Project) => {
  for (const d of p.devices) {
    Object.assign(d.security, { enableSecret: '', consolePassword: '', vtyPassword: '' });
    d.security.ssh.userSecret = '';
  }
  return p;
};
function open(p: Project) {
  openProject(p);
  selectDevice('sw1');
  render(App);
  flushSync();
}
const click = (name: string | RegExp) => fireEvent.click(screen.getAllByRole('button', { name })[0]);
const said = () => [...document.querySelectorAll('.msg')].map((m) => m.textContent).join('');

beforeEach(() => {
  closeProject();
  resetSettings();
  localStorage.clear();
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => {}) }, configurable: true });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (navigator as unknown as Record<string, unknown>).clipboard;
  Object.assign(URL, { createObjectURL, revokeObjectURL });
});
const settle = () => vi.waitFor(() => expect(said()).not.toBe(''));

it('copier avertit que des mots de passe sont en clair ; un bloc sans mot de passe, non', async () => {
  open(validProject());
  await click(/^Copier$/);
  await settle();
  expect(said()).toBe('Configuration copiée : colle-la sur un équipement vierge. Mots de passe en clair dans le presse-papiers.');
  await click(/^Copier le bloc Configuration de base/);
  await vi.waitFor(() => expect(said()).toContain('Bloc'));
  expect(said()).not.toContain('Mots de passe');
});

it('presse-papiers refusé : la copie à la main avertit aussi, et l’impression même zone repliée', async () => {
  (navigator.clipboard as unknown as { writeText: unknown }).writeText = vi.fn(async () => { throw new Error('refus'); });
  open(validProject());
  await click(/^Copier$/);
  await vi.waitFor(() => expect(said()).toContain('Copie impossible'));
  expect(said()).toContain('mots de passe en clair');
  cleanup();
  settings.hideSecrets = false;
  open(validProject());
  await click(/^Configurations/);
  await click(/^Copier \(SW1\)|^Copier.*SW1/);
  await vi.waitFor(() => expect(said()).toContain('Copie impossible'));
  expect(document.querySelector('textarea.manual')).not.toBeNull();
  expect(document.querySelectorAll('.print-secret')).toHaveLength(1);
});

it('presse-papiers refusé, mots de passe masqués : le texte n’est caché que s’il en contient', async () => {
  (navigator.clipboard as unknown as { writeText: unknown }).writeText = vi.fn(async () => { throw new Error('refus'); });
  settings.hideSecrets = true;
  const p = without(validProject());
  for (const d of p.devices) d.security.ssh.enabled = false;
  open(p);
  await click(/^Copier$/);
  await vi.waitFor(() => expect(said()).toContain('Copie impossible'));
  expect(said()).not.toContain('mots de passe');
  expect(document.querySelector('textarea.manual')!.classList.contains('concealed')).toBe(false);
});

it('aucun mot de passe : ni la copie, ni le fichier, ni l’impression n’en parlent', async () => {
  open(without(validProject()));
  await click(/^Copier$/);
  await settle();
  expect(said()).toBe('Configuration copiée : colle-la sur un équipement vierge.');
  await click(/^Télécharger/);
  await vi.waitFor(() => expect(said()).toBe('SW1.txt téléchargé.'));
  expect(document.querySelector('.print-secret')).toBeNull();
});

it('impression : une ligne prévient, sauf si les mots de passe sont masqués', () => {
  open(validProject());
  expect(document.querySelector('.print-secret')!.textContent).toBe('Cette page contient des mots de passe en clair : ne la partage pas.');
  settings.hideSecrets = true;
  flushSync();
  expect(document.querySelector('.print-secret')).toBeNull();
});

it('« Configurations », tout télécharger : même règle', async () => {
  const all = async (p: Project, errors = false) => {
    cleanup();
    open(p);
    await click(/^Configurations/);
    await click(/^Tout télécharger/);
    // SSH sans mot de passe : une erreur, donc une confirmation.
    if (errors) await answerDialog('Télécharger quand même');
    await settle();
    return said();
  };
  expect(await all(validProject())).toContain('mots de passe y sont en clair');
  expect(await all(without(validProject()), true)).not.toContain('mots de passe');
});
