import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { app, addDevice, closeProject, eraseAll, openFile, openProject, removeDevice } from '../../src/ui/state.svelte';
import { resetSettings, settingsPage, SETTINGS_KEY, WELCOME_KEY } from '../../src/ui/settings.svelte';
import { DRAFT_KEY, SAVED_KEY } from '../../src/persistence/draft';
import { serializeProject } from '../../src/persistence/file';
import { labProject } from './fixtures/lab-project';
import { changedPaths } from './fixtures/diff';

/**
 * Effets de bord des actions générales : réglages, effacement, enregistrement, ouverture d'un fichier, équipements.
 * Chaque action ne change que ce qu'elle annonce ; les données d'un autre site ou d'une autre application gardées
 * dans le même navigateur (même origine) ne sont jamais touchées.
 */

const FOREIGN = { 'autre-appli:donnees': '{"garder":true}', koalaPasPrefixe: 'x' };
const { createObjectURL, revokeObjectURL } = URL;
beforeEach(() => {
  closeProject();
  localStorage.clear();
  localStorage.setItem(WELCOME_KEY, '1');
  for (const [k, v] of Object.entries(FOREIGN)) localStorage.setItem(k, v);
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  resetSettings();
  settingsPage.open = false;
  vi.restoreAllMocks();
  Object.assign(URL, { createObjectURL, revokeObjectURL });
});

const project = () => JSON.parse(JSON.stringify(app.project));
const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null');
const foreignKept = () => expect(Object.fromEntries(Object.keys(FOREIGN).map((k) => [k, localStorage.getItem(k)]))).toEqual(FOREIGN);

describe('Paramètres : chaque commande ne change qu’un réglage, jamais le projet', () => {
  it('toutes les commandes de toutes les catégories', async () => {
    openProject(labProject());
    settingsPage.open = true;
    render(App);
    await tick();
    const tabs = [...document.querySelectorAll<HTMLElement>('nav[aria-label="Catégories de paramètres"] button')];
    expect(tabs.length).toBeGreaterThan(3);
    let poked = 0;
    for (const tab of tabs) {
      await fireEvent.click(tab);
      await tick();
      const page = document.querySelector<HTMLElement>('.settings-page main, main')!;
      for (const c of [...page.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')]) {
        if (c.disabled || c.type === 'search' || c.type === 'file' || (c.type === 'radio' && c.checked)) continue;
        const before = { project: project(), settings: stored(SETTINGS_KEY) ?? {}, draft: localStorage.getItem(DRAFT_KEY) };
        if (c instanceof HTMLSelectElement) {
          const other = [...c.options].find((o) => o.value !== c.value);
          if (!other) continue;
          await fireEvent.change(c, { target: { value: other.value } });
        } else if (c.type === 'checkbox' || c.type === 'radio') await fireEvent.click(c);
        else await fireEvent.input(c, { target: { value: c.type === 'range' ? c.max : 'Valeur' } });
        await tick();
        poked++;
        const label = c.getAttribute('aria-label') ?? c.closest('label')?.textContent?.trim() ?? c.name;
        expect(project(), `${label} : projet`).toEqual(before.project);
        expect(localStorage.getItem(DRAFT_KEY), `${label} : brouillon`).toBe(before.draft);
        expect(changedPaths(before.settings, stored(SETTINGS_KEY) ?? {}).length, `${label} : un seul réglage`).toBeLessThanOrEqual(1);
        foreignKept();
      }
    }
    expect(poked).toBeGreaterThan(20);
  });
});

describe('« Tout effacer »', () => {
  it('retire toutes les données de Koala, et seulement elles', async () => {
    openProject(labProject());
    localStorage.setItem(SETTINGS_KEY, '{"comments":false}');
    await tick();
    eraseAll();
    expect(Object.keys(localStorage).filter((k) => k.startsWith('koala:'))).toEqual([]);
    foreignKept();
    expect(app.project).toBeNull();
  });
});

describe('Enregistrer le projet', () => {
  it('ne modifie ni le projet ni les réglages ; le fichier ne contient pas les mots de passe par défaut', async () => {
    openProject(labProject());
    render(App);
    await tick();
    const before = project();
    const settings = localStorage.getItem(SETTINGS_KEY);
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return 'blob:x'; });
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await tick();
    await fireEvent.click(screen.getByRole('button', { name: 'Télécharger le projet (.json)' }));
    await vi.waitFor(() => expect(blobs).toHaveLength(1));
    expect(project()).toEqual(before);
    expect(localStorage.getItem(SETTINGS_KEY)).toBe(settings);
    foreignKept();
    const text = await blobs[0].text();
    for (const secret of ['enable1', 'console1', 'vty1', 'secret1']) expect(text).not.toContain(secret);
    // Le brouillon du navigateur n'a jamais de mot de passe, quoi qu'il arrive.
    for (const secret of ['enable1', 'console1', 'vty1', 'secret1']) expect(localStorage.getItem(DRAFT_KEY) ?? '').not.toContain(secret);
    expect(localStorage.getItem(SAVED_KEY) ?? '').not.toContain('enable1');
  });
});

describe('Ouvrir un fichier', () => {
  it('remplace le projet, mais ni les réglages ni les données des autres', async () => {
    localStorage.setItem(SETTINGS_KEY, '{"comments":false}');
    const file = new File([serializeProject(labProject(), { includePasswords: false })], 'tp.json', { type: 'application/json' });
    await openFile(file);
    expect(app.project?.devices.map((d) => d.hostname)).toEqual(['SW1', 'R1', 'R2', 'SW3']);
    expect(localStorage.getItem(SETTINGS_KEY)).toBe('{"comments":false}');
    foreignKept();
  });

  it('un fichier abîmé ne change rien du tout', async () => {
    openProject(labProject());
    const before = project();
    const storage = { ...localStorage };
    await openFile(new File(['{"app":"koala", cassé'], 'casse.json'));
    expect(project()).toEqual(before);
    expect({ ...localStorage }).toEqual(storage);
  });
});

describe('Équipements', () => {
  it('ajouter un équipement ne touche à aucun autre', () => {
    openProject(labProject());
    const before = project();
    addDevice('router');
    expect(changedPaths(before, project())).toEqual(['devices']);
    expect(project().devices.slice(0, 4)).toEqual(before.devices);
    expect(project().vlans).toEqual(before.vlans);
  });

  it('supprimer un équipement ne touche aux autres que pour défaire les liens vers lui', () => {
    openProject(labProject());
    const before = project();
    removeDevice('r2');
    const after = project();
    const kept = before.devices.filter((d: { id: string }) => d.id !== 'r2');
    expect(changedPaths(kept, after.devices).every((p) => /\.link$/.test(p))).toBe(true);
    expect(after.vlans).toEqual(before.vlans);
  });
});
