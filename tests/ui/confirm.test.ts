import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { openTab } from './tab';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { newAcl, newProject, newRouter, newSwitch } from '../../src/model/factories';
import type { RouterDevice } from '../../src/model/types';

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const dialog = () => screen.getByRole('dialog');

/** Plan à deux VLAN, affiché. */
function plan() {
  const p = newProject('TP', 'project');
  p.vlans.push({ id: 10, name: 'ADMIN', network: '192.168.10.0/24' }, { id: 20, name: 'ELEVES', network: '192.168.20.0/24' });
  p.devices.push(newSwitch());
  openProject(p);
  app.view = 'plan';
  render(App);
}

describe('fenêtre de confirmation (point 2)', () => {
  it('supprimer un VLAN du plan demande « Supprimer le VLAN 20 – ELEVES ? », sans window.confirm', async () => {
    const native = vi.spyOn(window, 'confirm');
    plan();
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer le VLAN 20' }));
    expect(native).not.toHaveBeenCalled();
    expect(within(dialog()).getByRole('heading').textContent).toBe('Supprimer le VLAN 20 – ELEVES ?');
    expect(app.project!.vlans).toHaveLength(2);
    // Le focus va sur le bouton qui ne supprime rien.
    expect(document.activeElement).toBe(within(dialog()).getByRole('button', { name: 'Garder' }));
    await fireEvent.click(within(dialog()).getByRole('button', { name: 'Supprimer le VLAN 20' }));
    expect(app.project!.vlans.map((v) => v.id)).toEqual([10]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('« Garder » ne supprime rien et rend le focus au bouton de la ligne', async () => {
    plan();
    const del = screen.getByRole('button', { name: 'Supprimer le VLAN 10' });
    del.focus();
    await fireEvent.click(del);
    await fireEvent.click(within(dialog()).getByRole('button', { name: 'Garder' }));
    expect(app.project!.vlans).toHaveLength(2);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Supprimer le VLAN 10' }));
  });

  it('le focus revient au bouton de la ligne après la fermeture de la fenêtre modale, pas pendant', async () => {
    plan();
    const del = screen.getByRole('button', { name: 'Supprimer le VLAN 10' });
    del.focus();
    await fireEvent.click(del);
    const box = dialog();
    let openAtFocus: boolean | null = null;
    const focus = HTMLElement.prototype.focus;
    vi.spyOn(del, 'focus').mockImplementation(function (this: HTMLElement) {
      openAtFocus = box.hasAttribute('open');
      focus.call(this);
    });
    await fireEvent.click(within(box).getByRole('button', { name: 'Garder' }));
    await tick();
    expect(openAtFocus).toBe(false);
    expect(document.activeElement).toBe(del);
  });

  it('Échap referme la fenêtre sans rien supprimer', async () => {
    plan();
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer le VLAN 10' }));
    await fireEvent.keyDown(dialog(), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(app.project!.vlans).toHaveLength(2);
  });

  it('supprimer une ACL entière demande confirmation en la nommant', async () => {
    const p = newProject('TP', 'project');
    const r = newRouter() as RouterDevice;
    r.acls = [newAcl('standard', [])];
    p.devices.push(r);
    openProject(p);
    render(App);
    const ref = r.acls[0].number;
    await openTab('acl');
    await fireEvent.click(screen.getByRole('button', { name: `Supprimer l'ACL ${ref}` }));
    expect(within(dialog()).getByRole('heading').textContent).toBe(`Supprimer l'ACL ${ref} ?`);
    expect((app.project!.devices[0] as RouterDevice).acls).toHaveLength(1);
    await fireEvent.click(within(dialog()).getByRole('button', { name: `Supprimer l'ACL ${ref}` }));
    expect((app.project!.devices[0] as RouterDevice).acls).toBeUndefined();
  });

  it('supprimer un équipement : « Supprimer SW1 » ou « Garder », sans window.confirm', async () => {
    const native = vi.spyOn(window, 'confirm');
    const p = newProject('TP', 'project');
    p.devices.push(newSwitch(), newRouter());
    openProject(p);
    render(App);
    const head = document.querySelector<HTMLElement>('.device-head')!;
    await fireEvent.click(within(head).getByRole('button', { name: 'Supprimer SW1' }));
    expect(native).not.toHaveBeenCalled();
    expect(within(dialog()).getByRole('heading').textContent).toBe('Supprimer SW1 ?');
    await fireEvent.click(within(dialog()).getByRole('button', { name: 'Garder' }));
    expect(app.project!.devices).toHaveLength(2);
    await fireEvent.click(within(head).getByRole('button', { name: 'Supprimer SW1' }));
    await fireEvent.click(within(dialog()).getByRole('button', { name: 'Supprimer SW1' }));
    await tick();
    expect(app.project!.devices.map((d) => d.hostname)).toEqual(['R1']);
  });
});

describe('libellés de la ligne VLAN du plan (point 3)', () => {
  it('ils nomment le VLAN par son numéro, pas par sa position', () => {
    plan();
    for (const what of ['ID', 'Nom', 'Réseau', 'Passerelle']) {
      expect(screen.getByLabelText(`${what} du VLAN 20`)).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: 'Supprimer le VLAN 20' }).getAttribute('title')).toBe('Supprimer le VLAN 20');
    expect(screen.queryByLabelText('Nom du VLAN 2')).toBeNull();
  });

  it('deux lignes au même numéro restent distinctes', () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'A', network: '' }, { id: 10, name: 'B', network: '' });
    openProject(p);
    render(App);
    expect((screen.getByLabelText('Nom du VLAN 10 (ligne 1)') as HTMLInputElement).value).toBe('A');
    expect((screen.getByLabelText('Nom du VLAN 10 (ligne 2)') as HTMLInputElement).value).toBe('B');
  });
});

describe('passerelle du plan (point 5)', () => {
  it('le texte grisé est un exemple tiré du réseau de la ligne, marqué « ex. »', () => {
    plan();
    expect(screen.getByLabelText('Passerelle du VLAN 20').getAttribute('placeholder')).toBe('ex. 192.168.20.1');
  });

  it('sans réseau lisible : pas d’adresse qui ressemble à une valeur remplie', () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 30, name: 'C', network: '' });
    openProject(p);
    render(App);
    expect(screen.getByLabelText('Passerelle du VLAN 30').getAttribute('placeholder')).toBe('facultatif');
  });
});
