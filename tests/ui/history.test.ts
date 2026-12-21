import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, MERGE_DELAY, redo, redoLabel, undo, undoLabel } from '../../src/ui/history.svelte';
import { toasts } from '../../src/ui/motion/toasts.svelte';
import { app, closeProject, openProject, removeDevice } from '../../src/ui/state.svelte';
import { loadDraft } from '../../src/persistence/draft';
import { projectKey } from '../../src/persistence/file';
import { validProject } from '../validation/helpers';

const key = () => projectKey(plain());
const plain = () => JSON.parse(JSON.stringify(app.project));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  openProject(validProject());
  flushSync();
});
afterEach(() => {
  closeProject();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('annuler et rétablir', () => {
  it('déplacement, ajout, suppression : chaque étape revient, dans l’ordre, et repart', () => {
    const states = [key()];
    act('Déplacement de SW1', () => (app.project!.devices[0].pos = { x: 10, y: 20 }));
    states.push(key());
    act('Suppression de R1', () => void removeDevice('r1'));
    states.push(key());
    expect(undoLabel()).toBe('Suppression de R1');
    expect(undo()).toBe('Suppression de R1');
    expect(key()).toBe(states[1]);
    expect(undo()).toBe('Déplacement de SW1');
    expect(key()).toBe(states[0]);
    expect(undo()).toBeNull();
    expect(redoLabel()).toBe('Déplacement de SW1');
    redo();
    redo();
    expect(key()).toBe(states[2]);
    expect(redo()).toBeNull();
  });

  it('le brouillon suit aussitôt, à l’aller comme au retour', () => {
    act('Déplacement', () => (app.project!.devices[0].pos = { x: 10, y: 20 }));
    expect(loadDraft()!.devices[0].pos).toEqual({ x: 10, y: 20 });
    undo();
    expect(loadDraft()!.devices[0].pos).toBeUndefined();
  });

  it('modification faite dans un formulaire : annulable aussi, la frappe réunie en une étape', () => {
    for (const name of ['S', 'SW', 'SW-A']) {
      app.project!.devices[0].hostname = name;
      flushSync();
      vi.advanceTimersByTime(MERGE_DELAY / 4);
    }
    expect(undoLabel()).toMatch(/^Modification de/);
    undo();
    expect(app.project!.devices[0].hostname).toBe('SW1');
    expect(undo()).toBeNull();
  });

  it('une nouvelle modification efface ce qui était annulé', () => {
    act('Un', () => (app.project!.name = 'Un'));
    undo();
    act('Deux', () => (app.project!.name = 'Deux'));
    expect(redoLabel()).toBeNull();
  });

  it('équipements inchangés : le même objet, les formulaires ouverts ne bougent pas', () => {
    const r = app.project!.devices[1];
    act('Déplacement', () => (app.project!.devices[0].pos = { x: 1, y: 1 }));
    undo();
    expect(app.project!.devices[1]).toBe(r);
  });

  it('mots de passe gardés', () => {
    act('Suppression', () => void removeDevice('sw1'));
    undo();
    expect(app.project!.devices[0].security.enableSecret).toBe('enable1');
  });

  it('le navigateur refuse d’enregistrer : la modification est défaite et un message le dit', () => {
    const before = key();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('plein'); });
    expect(act('Déplacement', () => (app.project!.devices[0].pos = { x: 10, y: 20 }))).toBe(false);
    expect(key()).toBe(before);
    expect(undoLabel()).toBeNull();
    expect(toasts.list[0].text).toContain('annulée');
  });

  it('erreur au milieu d’une modification : le projet revient entier', () => {
    const before = key();
    expect(() => act('Cassé', () => { app.project!.devices.pop(); throw new Error('non'); })).toThrow('non');
    expect(key()).toBe(before);
  });

  it('autre projet : l’historique repart de zéro', () => {
    act('Déplacement', () => (app.project!.devices[0].pos = { x: 10, y: 20 }));
    openProject(validProject());
    flushSync();
    expect(undoLabel()).toBeNull();
    expect(undo()).toBeNull();
  });
});
