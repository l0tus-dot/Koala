import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { newProject, newSwitch } from '../../src/model/factories';
import { projectKey } from '../../src/persistence/file';
import { resetSettings, settings } from '../../src/ui/settings.svelte';
import { app, closeProject, launch, openFile, openProject } from '../../src/ui/state.svelte';

const { createObjectURL, revokeObjectURL } = URL;
beforeEach(() => {
  closeProject();
  localStorage.clear();
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  resetSettings();
  vi.restoreAllMocks();
  Object.assign(URL, { createObjectURL, revokeObjectURL });
});

const button = () => screen.getByRole('button', { name: 'Enregistrer' });
/** Surligné et annoncé, ou ni l'un ni l'autre. */
async function pending(): Promise<boolean> {
  await tick();
  const on = button().classList.contains('main');
  expect(button().title).toBe(on ? 'Changements à enregistrer dans un fichier' : 'Aucun changement à enregistrer');
  return on;
}
const file = (name = 'TP') => {
  const p = newProject(name, 'project');
  p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.254' });
  p.devices.push(newSwitch());
  return new File([JSON.stringify(p)], 'tp.json');
};
const rename = (value: string) => fireEvent.input(screen.getByLabelText('Nom du projet'), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
async function download() {
  await fireEvent.click(button());
  await click(/^Télécharger le projet/);
}

describe('« Enregistrer » : surligné seulement s’il y a un changement à enregistrer', () => {
  it('nouveau projet, fichier ouvert : au repos', async () => {
    render(App);
    await click(/^Nouveau projet/);
    expect(await pending()).toBe(false);
    await openFile(file());
    expect(await pending()).toBe(false);
  });

  it('modifié : surligné ; valeur rétablie : au repos ; téléchargé : au repos, puis surligné au changement suivant', async () => {
    render(App);
    await openFile(file());
    await tick();
    await rename('TP2');
    expect(await pending()).toBe(true);
    await rename('TP');
    expect(await pending()).toBe(false);
    await rename('TP2');
    await download();
    expect(await pending()).toBe(false);
    await rename('TP');
    expect(await pending()).toBe(true);
  });

  it('fenêtre : prévient que les mots de passe manqueront au fichier, seulement s’il y en a', async () => {
    const warning = () => screen.queryByText(/mots de passe ne seront pas dans le fichier/);
    render(App);
    await openFile(file());
    await fireEvent.click(button());
    expect(warning()).toBeNull();
    app.project!.devices[0].security.enableSecret = 'Lycee2026';
    await tick();
    expect(warning()).not.toBeNull();
    // Lu à l'ouverture, avec la description de la fenêtre.
    expect(screen.getByRole('dialog').getAttribute('aria-describedby')!.split(' ')).toContain(warning()!.id);
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Inclure les mots de passe' }));
    expect(warning()).toBeNull();
  });

  it('fenêtre annulée : toujours à enregistrer', async () => {
    render(App);
    await openFile(file());
    await tick();
    await rename('TP2');
    await fireEvent.click(button());
    await click('Annuler');
    expect(await pending()).toBe(true);
  });

  it('champ facultatif vidé puis ressaisi, ligne ajoutée puis retirée : au repos', async () => {
    render(App);
    await openFile(file());
    const v = app.project!.vlans[0];
    delete v.gateway;
    expect(await pending()).toBe(true);
    v.gateway = '192.168.10.254';
    expect(await pending()).toBe(false);
    app.project!.vlans.push({ id: 20, name: 'Profs', network: '' });
    expect(await pending()).toBe(true);
    app.project!.vlans.pop();
    expect(await pending()).toBe(false);
  });

  it('« Accueil » puis « Reprendre » : l’état est le même, modifié ou non', async () => {
    render(App);
    await openFile(file());
    await tick();
    app.project!.devices[0].security.enableSecret = 'Secret1';
    await download();
    for (const [name, on] of [['TP', false], ['TP2', true]] as const) {
      await rename(name);
      await click('Accueil');
      await click(/^Reprendre/);
      expect(await pending()).toBe(on);
    }
    await rename('TP');
    expect(await pending()).toBe(false);
  });

  it('page rechargée : l’état revient avec le brouillon ; sans trace d’un enregistrement, surligné', async () => {
    const reload = async () => {
      window.dispatchEvent(new Event('pagehide'));
      const kept = { ...localStorage };
      cleanup();
      // Mémoire de l'onglet remplacée par celle d'un autre projet, navigateur inchangé.
      openProject(newProject('Autre', 'project'));
      closeProject();
      localStorage.clear();
      for (const [k, v] of Object.entries(kept)) localStorage.setItem(k, v as string);
      render(App);
      await click(/^Reprendre/);
    };
    render(App);
    await openFile(file());
    await tick();
    app.project!.devices[0].security.enableSecret = 'Secret1';
    await download();
    expect(await pending()).toBe(false);
    await reload();
    expect(await pending()).toBe(false);
    expect(JSON.stringify({ ...localStorage })).not.toContain('Secret1');
    await rename('TP2');
    expect(await pending()).toBe(true);
    await reload();
    expect(await pending()).toBe(true);
    await rename('TP');
    expect(await pending()).toBe(false);
    localStorage.removeItem('koala:enregistre');
    await reload();
    expect(await pending()).toBe(true);
  });

  it('« reprendre au démarrage » : un projet modifié depuis son enregistrement est surligné', async () => {
    render(App);
    await openFile(file());
    await tick();
    await rename('TP2');
    await click('Accueil');
    settings.start = 'resume';
    launch();
    expect(await pending()).toBe(true);
  });

  it('tout effacé depuis un autre onglet : enregistrer le fichier ne remet rien dans le navigateur', async () => {
    render(App);
    await openFile(file());
    await tick();
    window.dispatchEvent(new Event('pagehide'));
    localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    await download();
    expect(Object.keys({ ...localStorage })).toEqual([]);
  });

  it('brouillon et fichier enregistré : ordre des champs et champs vides ne comptent pas, le reste si', () => {
    const p = newProject('TP', 'project');
    const { name, ...rest } = p;
    expect(projectKey({ ...rest, name, vlans: [{ id: 1, name: '', network: 'x' }] })).toBe(projectKey({ ...p, vlans: [{ network: 'x', id: 1 } as never] }));
    expect(projectKey({ ...p, name: 'TP2' })).not.toBe(projectKey(p));
  });
});
