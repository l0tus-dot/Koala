import { flushSync, tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { newProject } from '../../src/model/factories';
import { DRAFT_KEY, saveDraft } from '../../src/persistence/draft';
import { app, closeProject, initAutosave, notice, openProject } from '../../src/ui/state.svelte';
import { validProject } from '../validation/helpers';

const named = (name: string) => ({ ...validProject(), name });
const banner = () => document.querySelector('.banner')?.textContent ?? '';
/** Un autre onglet écrit le brouillon ; l'événement n'arrive que dans celui-ci, comme dans un navigateur. */
async function otherTab(name: string) {
  saveDraft(named(name));
  window.dispatchEvent(new StorageEvent('storage', { key: DRAFT_KEY, newValue: localStorage.getItem(DRAFT_KEY) }));
  await tick();
}
const refuse = () => vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError'); });
async function edit(name: string) {
  app.project!.name = name;
  flushSync();
  await vi.advanceTimersByTimeAsync(600);
}

beforeEach(async () => {
  vi.useFakeTimers();
  closeProject();
  localStorage.clear();
  notice.error = '';
  initAutosave();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

async function start(p = named('Ici')) {
  openProject(p);
  render(App);
  flushSync();
  await vi.advanceTimersByTimeAsync(600);
}

describe('deux onglets', () => {
  it('un autre onglet garde son travail à la place de celui-ci : c’est dit pendant le travail, une seule fois', async () => {
    await start();
    await otherTab('Ailleurs');
    expect(banner()).toContain('Un autre onglet de Koala');
    await fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    await otherTab('Ailleurs, suite');
    expect(banner()).toBe('');
  });

  it('même contenu, ou projet vide ici : rien à dire', async () => {
    await start();
    await otherTab('Ici');
    expect(banner()).toBe('');
    openProject(newProject('Vide', 'project'));
    await otherTab('Ailleurs');
    expect(banner()).toBe('');
  });
});

describe('le navigateur n’enregistre plus', () => {
  it('c’est dit dès la première modification ; le message part quand l’enregistrement reprend', async () => {
    await start();
    const spy = refuse();
    await edit('Un');
    expect(banner()).toContain('n’arrive plus à garder ton travail');
    spy.mockRestore();
    await edit('Deux');
    expect(banner()).toBe('');
  });

  it('message fermé : il ne revient pas à chaque touche', async () => {
    await start();
    refuse();
    await edit('Un');
    await fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    await edit('Deux');
    expect(banner()).toBe('');
  });
});
