import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import { OPTIONS, isValid } from '../../src/ui/settings-list';
import { settings, settingsPage } from '../../src/ui/settings.svelte';
import { alertPanel, app, closeProject, openProject } from '../../src/ui/state.svelte';

/** Barre du projet : boutons surlignés (MarkerButton), et leurs trois dispositions (réglage « nav »). */
beforeEach(() => {
  localStorage.clear();
  settings.nav = 'bar';
  const p = newProject('TP', 'project');
  p.devices.push(newSwitch(), newRouter('2911'));
  openProject(p);
  render(App);
});
afterEach(() => { cleanup(); closeProject(); settingsPage.open = settingsPage.back = false; settings.nav = 'bar'; settings.menuCollapsed = false; });

const bar = () => within(screen.getByRole('banner'));
const names = () => bar().getAllByRole('button').map((b) => b.textContent?.trim() || b.getAttribute('aria-label'));
const side = () => within(screen.getByRole('navigation', { name: 'Projet' }));

describe('barre rangée (disposition d’origine)', () => {
  it('sortir à gauche, le projet et ses alertes au milieu, les réglages au bout', () => {
    expect(names()).toEqual(['Accueil', 'Ouvrir', 'Rien à annuler', 'Rien à rétablir', 'Enregistrer', expect.stringContaining('Afficher les alertes'), 'Paramètres']);
    const save = bar().getByRole('button', { name: 'Enregistrer' });
    expect(save.parentElement!.contains(bar().getByLabelText('Nom du projet'))).toBe(true);
  });

  it('« Enregistrer » : surligné et marqué d’un point seulement s’il y a un changement', async () => {
    const save = bar().getByRole('button', { name: 'Enregistrer' });
    expect(document.querySelector('.marker.main')).toBeNull();
    expect(save.querySelector('.dot.on')).toBeNull();
    app.project!.name = 'Autre';
    await tick();
    expect(document.querySelector('.marker.main')).toBe(save);
    expect(save.querySelector('.dot.on')).not.toBeNull();
  });
});

describe('alertes', () => {
  const open = async () => {
    const toggle = bar().getByRole('button', { name: 'Afficher les alertes' });
    await fireEvent.click(toggle);
    await tick();
    return toggle;
  };
  it('« Afficher les alertes » devient « Masquer les alertes » et garde son état lu', async () => {
    expect(bar().getByRole('button', { name: 'Afficher les alertes' }).getAttribute('aria-expanded')).toBe('false');
    const toggle = await open();
    expect(bar().getByRole('button', { name: 'Masquer les alertes' })).toBe(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('la liste suit son bouton : Tab y va directement', async () => {
    const toggle = await open();
    const list = document.getElementById('alert-list')!;
    const between = [...document.querySelectorAll('button')].filter((b) =>
      toggle.compareDocumentPosition(b) & 4 && list.compareDocumentPosition(b) & 2);
    expect(between).toEqual([]);
  });

  it('Échap sur le bouton, un clic à côté ou le focus qui sort la referment', async () => {
    const toggle = await open();
    await fireEvent.keyDown(toggle, { key: 'Escape' });
    expect(alertPanel.open).toBe(false);
    expect(document.activeElement).toBe(toggle);
    await open();
    await fireEvent.pointerDown(document.querySelector('.editor')!);
    expect(alertPanel.open).toBe(false);
    await open();
    await fireEvent.focusOut(toggle, { relatedTarget: bar().getByRole('button', { name: 'Paramètres' }) });
    expect(alertPanel.open).toBe(false);
  });
});

describe('disposition « menu Koala »', () => {
  const menu = () => bar().getByRole('button', { name: 'Koala' });
  beforeEach(async () => { settings.nav = 'menu'; await tick(); });

  it('Accueil, Ouvrir et Paramètres sont dans le menu ; Enregistrer et les alertes restent visibles', async () => {
    expect(names()).toEqual(['Koala', 'Rien à annuler', 'Rien à rétablir', expect.stringContaining('Afficher les alertes'), 'Enregistrer']);
    expect(menu().getAttribute('aria-expanded')).toBe('false');
    await fireEvent.click(menu());
    expect(menu().getAttribute('aria-expanded')).toBe('true');
    expect(names().slice(0, 4)).toEqual(['Koala', 'Accueil', 'Ouvrir', 'Paramètres']);
  });

  it('Échap referme et rend le focus ; un clic à côté referme', async () => {
    await fireEvent.click(menu());
    await fireEvent.keyDown(bar().getByRole('button', { name: 'Ouvrir' }), { key: 'Escape' });
    expect(menu().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(menu());
    await fireEvent.click(menu());
    await fireEvent.pointerDown(document.querySelector('.editor')!);
    expect(menu().getAttribute('aria-expanded')).toBe('false');
  });

  it('Accueil ferme le projet ; au retour des Paramètres, le focus revient au menu', async () => {
    await fireEvent.click(menu());
    await fireEvent.click(bar().getByRole('button', { name: 'Paramètres' }));
    expect(settingsPage.open).toBe(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Revenir au projet' }));
    expect(document.activeElement).toBe(menu());
    await fireEvent.click(menu());
    await fireEvent.click(bar().getByRole('button', { name: 'Accueil' }));
    await tick();
    expect(app.project).toBeNull();
  });
});

describe('disposition « dock »', () => {
  beforeEach(async () => { settings.nav = 'dock'; await tick(); });

  it('mêmes boutons dans la même navigation, en bas ; le menu de gauche disparaît, sans largeur à régler', () => {
    expect(document.querySelector('.workspace.docked')).not.toBeNull();
    for (const name of [/^Plan d'adressage/, 'Schéma', 'Configurations', /^SW1/, /^R1/, '+ Switch', '+ Routeur']) expect(side().getByRole('button', { name })).toBeTruthy();
    expect(screen.queryByRole('separator', { name: 'Largeur du menu' })).toBeNull();
    expect(names()).toEqual(['Accueil', 'Ouvrir', 'Rien à annuler', 'Rien à rétablir', 'Enregistrer', expect.stringContaining('Afficher les alertes'), 'Paramètres']);
  });

  it('« menu replié » n’y change rien, et l’infobulle d’une carte donne le modèle', async () => {
    settings.menuCollapsed = true;
    await tick();
    expect(document.querySelector('.workspace.collapsed')).toBeNull();
    expect(side().getByRole('button', { name: /^R1/ }).title).toContain('2911');
  });

  it('écran étroit : « Équipements » ouvre la liste, un choix la referme et rend le focus', async () => {
    const toggle = side().getByRole('button', { name: 'Équipements' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    await fireEvent.click(side().getByRole('button', { name: /^R1/ }));
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(app.view).toBe('device');
  });

  it('équipement seul : pas de vues, mais le passage en projet complet', async () => {
    const p = newProject('Seul', 'single');
    p.devices.push(newSwitch());
    openProject(p);
    await tick();
    expect(side().queryByRole('button', { name: 'Schéma' })).toBeNull();
    expect(side().getByRole('button', { name: 'Passer en projet complet' })).toBeTruthy();
  });
});

describe('réglage', () => {
  it('barre rangée par défaut, trois choix ; les réglages du menu de gauche disent qu’ils n’agissent pas avec le dock', () => {
    expect(OPTIONS.nav.default).toBe('bar');
    expect(OPTIONS.nav.options.map((o) => o.value)).toEqual(['bar', 'menu', 'dock']);
    expect(isValid('nav', 'autre')).toBe(false);
    for (const id of ['menuCollapsed', 'sideWidth'] as const) {
      expect(OPTIONS[id].idle({ nav: 'dock', menuCollapsed: false })).toBeTruthy();
      expect(OPTIONS[id].idle({ nav: 'bar', menuCollapsed: false })).toBeFalsy();
    }
  });
});
