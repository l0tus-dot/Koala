import { flushSync } from 'svelte';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { resetSettings } from '../../src/ui/settings.svelte';
import { closeProject, openProject, selectDevice } from '../../src/ui/state.svelte';
import { validProject } from '../validation/helpers';

beforeEach(() => {
  closeProject();
  resetSettings();
  localStorage.clear();
  openProject(validProject());
  selectDevice('sw1');
  render(App);
  flushSync();
});
afterEach(cleanup);
const more = () => screen.getByRole('button', { name: 'Réglages de la configuration' });

it('réglages rangés dans un menu : ouverts à la demande, refermés par Échap, le focus revient', async () => {
  expect(more().getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('button', { name: 'Explications' })).toBeNull();
  await fireEvent.click(more());
  expect(more().getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByRole('button', { name: 'Explications' })).toBeTruthy();
  expect(screen.getByRole('checkbox', { name: 'Commentaires' })).toBeTruthy();
  expect(screen.getByText('Avant de coller')).toBeTruthy();
  await fireEvent.keyDown(screen.getByRole('checkbox', { name: 'Commentaires' }), { key: 'Escape' });
  expect(more().getAttribute('aria-expanded')).toBe('false');
  expect(document.activeElement).toBe(more());
});

it('un clic ailleurs referme le menu', async () => {
  await fireEvent.click(more());
  await fireEvent.pointerDown(document.querySelector('.blocks')!);
  expect(more().getAttribute('aria-expanded')).toBe('false');
});

it('chaque bloc garde sa case, son explication et sa copie, même sans la souris dessus', () => {
  const block = document.querySelector('article[data-block="base"]')!;
  expect(screen.getByRole('checkbox', { name: /Inclure le bloc Configuration de base/ })).toBeTruthy();
  expect(block.querySelector('details summary')!.textContent).toContain('Explication');
  expect(screen.getByRole('button', { name: /Copier le bloc Configuration de base/ })).toBeTruthy();
});
