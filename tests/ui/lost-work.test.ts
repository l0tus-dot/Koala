import { flushSync, tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { newProject } from '../../src/model/factories';
import { DRAFT_KEY, PREVIOUS_KEY, loadDraft, saveDraft } from '../../src/persistence/draft';
import { serializeProject } from '../../src/persistence/file';
import { app, closeProject, confirmReplace, initAutosave, markSaved, notice, openFile, openProject, projectSnapshot } from '../../src/ui/state.svelte';
import { settingsPage } from '../../src/ui/settings.svelte';
import { answerDialog } from './dialog-helpers';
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
    await edit('Ici, modifié');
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

it('projet déjà enregistré dans un fichier : un autre onglet ne lui fait rien perdre', async () => {
  await start();
  await edit('Modifié');
  markSaved(projectSnapshot()!);
  flushSync();
  await otherTab('Ailleurs');
  expect(banner()).toBe('');
});

it('le message ne reste pas à l’accueil, où il n’y a plus de projet à enregistrer', async () => {
  await start();
  const spy = refuse();
  await edit('Un');
  expect(banner()).not.toBe('');
  spy.mockRestore();
  closeProject();
  await tick();
  expect(banner()).toBe('');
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

describe('projet remplacé : il se reprend depuis l’accueil', () => {
  const previous = () => screen.queryByRole('button', { name: /^Revenir à « / });
  const newOne = () => fireEvent.click(screen.getByRole('button', { name: /^Nouveau projet/ }));

  it('remplacer, puis revenir : les deux projets s’échangent, sans mot de passe dans le navigateur', async () => {
    const p = named('Ancien');
    p.devices[0].security.enableSecret = 'Tres-Secret-9';
    await start(p);
    closeProject();
    await tick();
    expect(previous()).toBeNull();
    await newOne();
    expect(screen.getByRole('dialog').textContent).toContain('reprendre depuis l’accueil, sans ses mots de passe');
    await answerDialog('Remplacer le brouillon');
    await edit('Nouveau');
    app.project!.vlans.push({ id: 30, name: 'Neuf', network: '192.168.30.0/24', gateway: '192.168.30.1' });
    await edit('Nouveau');
    expect(JSON.stringify({ ...localStorage })).not.toContain('Tres-Secret-9');
    closeProject();
    await tick();
    expect(previous()!.textContent).toContain('Ancien');
    await fireEvent.click(previous()!);
    await answerDialog('Remplacer le brouillon');
    expect([app.project!.name, app.project!.devices.length]).toEqual(['Ancien', 2]);
    await vi.advanceTimersByTimeAsync(600);
    closeProject();
    await tick();
    expect(previous()!.textContent).toContain('Nouveau');
  });

  it('refuser le remplacement ne touche pas au précédent', async () => {
    saveDraft(named('Très ancien'), PREVIOUS_KEY);
    await start();
    closeProject();
    await tick();
    await newOne();
    await answerDialog('Garder');
    expect(loadDraft(PREVIOUS_KEY)!.name).toBe('Très ancien');
  });

  it('repris sans rien remplacer : il devient le projet en cours, et n’est plus proposé en double', async () => {
    saveDraft(named('Ancien'), PREVIOUS_KEY);
    render(App);
    await fireEvent.click(previous()!);
    expect(app.project!.name).toBe('Ancien');
    expect(loadDraft()!.name).toBe('Ancien');
    expect(localStorage.getItem(PREVIOUS_KEY)).toBeNull();
  });

  it('remplacement accepté mais rien d’ouvert (choix annulé, fichier abîmé) : le précédent reste', async () => {
    saveDraft(named('Très ancien'), PREVIOUS_KEY);
    await start();
    closeProject();
    await tick();
    await fireEvent.click(screen.getByRole('button', { name: /^Ouvrir un projet/ }));
    await answerDialog('Remplacer le brouillon');
    expect(loadDraft(PREVIOUS_KEY)!.name).toBe('Très ancien');
    await openFile(new File(['pas un projet'], 'x.json'));
    expect(loadDraft(PREVIOUS_KEY)!.name).toBe('Très ancien');
  });

  it('remplacement sans suite, puis « Reprendre » le projet modifié entre-temps : le précédent reste', async () => {
    saveDraft(named('Très ancien'), PREVIOUS_KEY);
    await start();
    const asked = confirmReplace();
    await tick();
    await answerDialog('Remplacer le projet');
    expect(await asked).toBe(true);
    await openFile(new File(['pas un projet'], 'x.json'));
    await edit('Ici, modifié');
    closeProject();
    await tick();
    await fireEvent.click(screen.getByRole('button', { name: /^Reprendre/ }));
    expect(loadDraft(PREVIOUS_KEY)!.name).toBe('Très ancien');
  });

  it('même projet rouvert : le précédent reste', async () => {
    saveDraft(named('Très ancien'), PREVIOUS_KEY);
    await start();
    const file = new File([serializeProject(app.project!, { includePasswords: true })], 'x.json');
    closeProject();
    await tick();
    await fireEvent.click(screen.getByRole('button', { name: /^Ouvrir un projet/ }));
    await answerDialog('Remplacer le brouillon');
    await openFile(file);
    expect(loadDraft(PREVIOUS_KEY)!.name).toBe('Très ancien');
  });

  it('tout effacé depuis un autre onglet : la raison dite est la vraie', async () => {
    await start();
    localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null }));
    void confirmReplace();
    await tick();
    expect(screen.getByRole('dialog').textContent).toContain('Tu as tout effacé depuis un autre onglet');
    await answerDialog('Garder');
  });

  it('« Tout effacer » nomme aussi le projet précédent', async () => {
    saveDraft(named('Très ancien'), PREVIOUS_KEY);
    await start();
    settingsPage.open = true;
    await tick();
    await fireEvent.input(screen.getByRole('searchbox', { name: 'Rechercher un paramètre' }), { target: { value: 'effacer' } });
    await tick();
    await fireEvent.click(screen.getByRole('button', { name: /^Tout effacer/ }));
    expect(screen.getByRole('dialog').textContent).toContain('« Ici » et « Très ancien »');
    await answerDialog('Garder');
    settingsPage.open = false;
  });

  it('copie impossible : la question le dit avant de remplacer', async () => {
    await start();
    closeProject();
    await tick();
    refuse();
    await newOne();
    expect(screen.getByRole('dialog').textContent).toContain('ne pourra pas être repris');
    await answerDialog('Garder');
    expect(app.project).toBeNull();
    expect(loadDraft()!.name).toBe('Ici');
  });
});
