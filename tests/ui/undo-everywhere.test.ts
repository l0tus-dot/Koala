import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { newSwitch } from '../../src/model/factories';
import { act, offerUndo, redo, undo, undoLabel } from '../../src/ui/history.svelte';
import { toasts, undoToast } from '../../src/ui/motion/toasts.svelte';
import { schema } from '../../src/ui/schema/schema.svelte';
import { app, closeProject, deleteDevice, openProject, portMemory, sectionMemory, selectDevice, showPlan } from '../../src/ui/state.svelte';
import { validProject } from '../validation/helpers';

const names = () => app.project!.devices.map((d) => d.hostname);
const z = (el: Element = document.body, o = {}) => fireEvent.keyDown(el, { key: 'z', ctrlKey: true, ...o });

beforeEach(() => {
  localStorage.clear();
  const p = validProject();
  p.devices.push({ ...newSwitch(), id: 'sw2', hostname: 'SW2' });
  openProject(p);
  render(App);
  flushSync();
});
afterEach(() => { cleanup(); closeProject(); });

describe('Ctrl+Z partout', () => {
  it('annule la dernière action, pas la suppression dont le message est encore là ; Ctrl+Maj+Z et Ctrl+Y rétablissent', async () => {
    deleteDevice('sw2');
    flushSync();
    app.project!.name = 'Autre';
    flushSync();
    await z();
    expect([app.project!.name, names()]).toEqual(['Test', ['SW1', 'R1']]);
    expect(toasts.list.map((t) => t.text)).toEqual(['Annulé : Nom du projet']);
    await z();
    expect(names()).toEqual(['SW1', 'R1', 'SW2']);
    await z(document.body, { shiftKey: true });
    expect(names()).toEqual(['SW1', 'R1']);
    await fireEvent.keyDown(document.body, { key: 'y', ctrlKey: true });
    expect(app.project!.name).toBe('Autre');
  });

  it('rétablir oublie aussi le brouillon de câble', async () => {
    act('Essai', () => (app.project!.name = 'Autre'));
    undo();
    schema.draft = { a: { id: 'sw1', port: 'Gi0/2' }, b: { id: 'sw2', port: 'Gi0/2' } } as typeof schema.draft;
    await fireEvent.keyDown(document.body, { key: 'y', ctrlKey: true });
    expect([schema.draft, app.project!.name]).toEqual([null, 'Autre']);
  });

  it('dans un champ de texte, le navigateur garde Ctrl+Z', async () => {
    deleteDevice('sw2');
    flushSync();
    await z(screen.getByTitle('Nom du projet'));
    expect(names()).toEqual(['SW1', 'R1']);
  });

  it('le bouton du message ramène toujours cet équipement', () => {
    deleteDevice('sw2');
    flushSync();
    app.project!.name = 'Autre';
    flushSync();
    undoToast(toasts.list[0].id);
    expect([app.project!.name, names()]).toEqual(['Autre', ['SW1', 'R1', 'SW2']]);
  });

  it('suppression annulée : réglages mis de côté et sélection reviennent', async () => {
    portMemory.set('sw2 test', { link: { deviceId: 'r1', iface: 'Gi0/1' } });
    selectDevice('sw2');
    app.project!.name = 'Un';
    flushSync();
    deleteDevice('sw2');
    flushSync();
    expect(portMemory.has('sw2 test')).toBe(false);
    undo();
    expect(portMemory.get('sw2 test')).toEqual({ link: { deviceId: 'r1', iface: 'Gi0/1' } });
    expect(app.selectedDeviceId).toBe('sw2');
    redo();
    expect(portMemory.has('sw2 test')).toBe(false);
  });

  it('enregistrement refusé pendant l’annulation : réglages, équipement et page restent ceux d’avant', () => {
    portMemory.set('sw2 test', { link: { deviceId: 'r1', iface: 'Gi0/1' } });
    selectDevice('sw2');
    flushSync();
    deleteDevice('sw2');
    flushSync();
    selectDevice('r1');
    showPlan();
    flushSync();
    const before = [names(), portMemory.size, app.selectedDeviceId, app.view];
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('plein'); });
    expect(undo()).toBeNull();
    vi.restoreAllMocks();
    expect([names(), portMemory.size, app.selectedDeviceId, app.view]).toEqual(before);
    expect(undoLabel()).toBe('Suppression de SW2');
  });

  it('suppression annulée : ses mots de passe reviennent, jamais dans le navigateur', () => {
    app.project!.devices[2].security.enableSecret = 'Tres-Secret-9';
    flushSync();
    deleteDevice('sw2');
    flushSync();
    undo();
    flushSync();
    expect(app.project!.devices[2].security.enableSecret).toBe('Tres-Secret-9');
    expect(JSON.stringify({ ...localStorage })).toContain('SW2');
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain('Tres-Secret-9');
  });

  it('suppression annulée : la rubrique ouverte revient, même si un autre équipement était affiché', () => {
    selectDevice('sw2');
    sectionMemory.sw2 = 'trunks';
    flushSync();
    selectDevice('r1');
    flushSync();
    deleteDevice('sw2');
    flushSync();
    expect(sectionMemory.sw2).toBeUndefined();
    undo();
    expect([sectionMemory.sw2, app.selectedDeviceId]).toEqual(['trunks', 'r1']);
  });

  it('annuler ne change pas d’équipement affiché quand rien n’est revenu', () => {
    selectDevice('r1');
    flushSync();
    app.project!.devices[0].hostname = 'X';
    flushSync();
    selectDevice('sw2');
    flushSync();
    undo();
    expect(app.selectedDeviceId).toBe('sw2');
  });

  it('brouillon de câble : Ctrl+Z l’oublie sans toucher au projet', async () => {
    app.project!.name = 'Autre';
    flushSync();
    schema.draft = { a: { id: 'sw1', port: 'Gi0/2' }, b: { id: 'sw2', port: 'Gi0/2' } } as typeof schema.draft;
    await z();
    expect([schema.draft, app.project!.name]).toEqual([null, 'Autre']);
  });
});

it('message d’une étape : retiré dès qu’une autre modification est faite', () => {
  act('Correction', () => (app.project!.name = 'Corrigé'));
  offerUndo('Corrigé');
  flushSync();
  expect(toasts.list).toHaveLength(1);
  app.project!.vlans[0].name = 'Neuf';
  flushSync();
  expect(toasts.list).toEqual([]);
});

it('boutons de la barre : grisés sans étape, sinon nommés, et utilisables', async () => {
  const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
  const off = (name: string) => button(name).getAttribute('aria-disabled');
  expect([off('Rien à annuler'), off('Rien à rétablir')]).toEqual(['true', 'true']);
  await fireEvent.click(button('Rien à annuler'));
  await fireEvent.click(button('Rien à annuler'));
  expect(toasts.list.map((t) => t.text)).toEqual(['Rien à annuler']);
  act('Modèle de SW1', () => (app.project!.name = 'Autre'));
  flushSync();
  button('Annuler : Modèle de SW1').focus();
  await fireEvent.click(document.activeElement!);
  expect(document.activeElement).toBe(button('Rien à annuler'));
  expect([app.project!.name, undoLabel()]).toEqual(['Test', null]);
  await fireEvent.click(button('Rétablir : Modèle de SW1'));
  expect(app.project!.name).toBe('Autre');
  showPlan();
});
