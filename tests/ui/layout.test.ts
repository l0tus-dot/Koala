import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { answerDialog } from './dialog-helpers';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { alertPanel, app, closeProject, openProject } from '../../src/ui/state.svelte';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import type { RouterDevice, SwitchDevice } from '../../src/model/types';

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Projet complet : deux VLAN, un switch et un routeur. */
function twoDevices() {
  const p = newProject('TP', 'project');
  p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24' }, { id: 20, name: 'Profs', network: '192.168.20.0/24' });
  p.devices.push(newSwitch(), newRouter('2911'));
  openProject(p);
  render(App);
  return p;
}

const planButton = () => screen.getByRole('button', { name: /^Plan d'adressage/ });
const nav = () => screen.getByRole('navigation', { name: 'Projet' });

describe('organisation : barre latérale, éditeur, configuration', () => {
  it('la barre latérale mène au plan puis aux équipements', () => {
    twoDevices();
    const side = nav();
    expect(within(side).getByRole('button', { name: /^Plan d'adressage/ })).toBeTruthy();
    expect(within(side).getByRole('heading', { name: 'Équipements' })).toBeTruthy();
    expect(within(side).getByRole('button', { name: /^SW1/ })).toBeTruthy();
    expect(within(side).getByRole('button', { name: /^R1/ })).toBeTruthy();
  });

  it('le bouton du plan indique le nombre de VLAN', () => {
    twoDevices();
    expect(planButton().textContent).toContain('2 VLAN');
  });

  it('un projet avec équipements s’ouvre sur le premier équipement, plan masqué', () => {
    twoDevices();
    expect(app.view).toBe('device');
    expect(screen.queryByRole('heading', { name: "Plan d'adressage" })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Configuration générée' })).toBeTruthy();
    expect(document.querySelector('.device-form')).not.toBeNull();
  });

  it('un projet sans équipement s’ouvre sur le plan', () => {
    openProject(newProject('Vide', 'project'));
    render(App);
    expect(app.view).toBe('plan');
    expect(screen.getByRole('heading', { name: "Plan d'adressage" })).toBeTruthy();
  });

  it('choisir le plan : tableau pleine largeur, sans formulaire ni configuration', async () => {
    twoDevices();
    await fireEvent.click(planButton());
    expect(planButton().getAttribute('aria-current')).toBe('true');
    const table = screen.getByRole('table', { name: "Plan d'adressage" });
    const heads = within(table).getAllByRole('columnheader').map((h) => h.textContent?.trim());
    expect(heads).toEqual(['ID', 'Nom', 'Réseau', 'Passerelle', 'Actions']);
    expect(table.querySelectorAll('tr.vlan')).toHaveLength(2);
    expect(document.querySelector('.device-form')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Configuration générée' })).toBeNull();
  });

  it('les champs du plan gardent leur nom complet pour les lecteurs d’écran', async () => {
    twoDevices();
    await fireEvent.click(planButton());
    expect(screen.getByLabelText('Nom du VLAN 20')).toBeTruthy();
    const del = screen.getByRole('button', { name: 'Supprimer le VLAN 10' });
    expect(del.classList.contains('icon-btn')).toBe(true);
    expect(del.getAttribute('title')).toBe('Supprimer le VLAN 10');
  });

  it('choisir un équipement revient au formulaire', async () => {
    twoDevices();
    await fireEvent.click(planButton());
    const r1 = screen.getByRole('button', { name: /^R1/ });
    await fireEvent.click(r1);
    expect(app.view).toBe('device');
    expect(r1.getAttribute('aria-current')).toBe('true');
    expect(planButton().getAttribute('aria-current')).toBeNull();
    expect(screen.getByRole('heading', { name: /^R1/ })).toBeTruthy();
  });

  it('en vue plan, aucun équipement n’est marqué comme courant', async () => {
    twoDevices();
    await fireEvent.click(planButton());
    for (const name of [/^SW1/, /^R1/]) expect(screen.getByRole('button', { name }).hasAttribute('aria-current')).toBe(false);
  });

  it('ajouter un équipement depuis le plan ouvre son formulaire', async () => {
    twoDevices();
    await fireEvent.click(planButton());
    await fireEvent.click(screen.getByRole('button', { name: '+ Switch' }));
    expect(app.view).toBe('device');
    expect(screen.getByRole('heading', { name: /^SW2/ })).toBeTruthy();
  });

  it('équipement seul : pas de plan dans la barre latérale', () => {
    const p = newProject('Seul', 'single');
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    expect(screen.queryByRole('button', { name: /^Plan d'adressage/ })).toBeNull();
    expect(app.view).toBe('device');
  });

  it('passer en projet complet fait apparaître le plan dans la barre latérale', async () => {
    const p = newProject('Seul', 'single');
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Passer en projet complet' }));
    expect(planButton()).toBeTruthy();
  });

  it('le formulaire est une région nommée d’après l’équipement', () => {
    twoDevices();
    expect(screen.getByRole('region', { name: /^SW1/ })).toBeTruthy();
  });
});

describe('barre du projet', () => {
  it('porte le nom Koala, le résumé des alertes et les actions', () => {
    twoDevices();
    const bar = screen.getByRole('banner');
    expect(within(bar).getByText('Koala')).toBeTruthy();
    expect(within(bar).getByRole('region', { name: 'Alertes' })).toBeTruthy();
    expect(within(bar).getByRole('button', { name: 'Enregistrer' })).toBeTruthy();
  });

  it('l’astuce du glisser-déposer passe dans l’info-bulle d’Ouvrir', () => {
    twoDevices();
    const bar = screen.getByRole('banner');
    expect(within(bar).queryByText(/glisse un fichier/)).toBeNull();
    expect(within(bar).getByRole('button', { name: 'Ouvrir' }).getAttribute('title')).toMatch(/glisse/);
  });

  it('Échap referme la liste des alertes', async () => {
    twoDevices();
    await fireEvent.click(screen.getByRole('button', { name: 'Afficher les alertes' }));
    expect(document.getElementById('alert-list')).not.toBeNull();
    await fireEvent.keyDown(document.getElementById('alert-list')!, { key: 'Escape' });
    expect(document.getElementById('alert-list')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Afficher les alertes' }));
  });

  it('une alerte du plan ouvre la vue plan', async () => {
    twoDevices();
    const p = app.project!;
    p.vlans[1].gateway = '10.0.0.1';
    (p.devices[0] as SwitchDevice).vlanIds = [10, 20];
    await tick();
    expect(app.view).toBe('device');
    await fireEvent.click(screen.getByRole('button', { name: 'Afficher les alertes' }));
    await fireEvent.click(screen.getByRole('button', { name: /la passerelle 10\.0\.0\.1/ }));
    await tick();
    await tick();
    expect(app.view).toBe('plan');
    expect(document.activeElement).toBe(screen.getByLabelText('ID du VLAN 20'));
  });
});

describe('configuration générée', () => {
  it('nomme l’équipement dont elle montre la configuration', () => {
    twoDevices();
    const out = screen.getByRole('region', { name: 'Configuration générée' });
    expect(within(out).getByText('SW1', { selector: '.for strong' })).toBeTruthy();
  });

  it('regroupe les actions sur une seule ligne', () => {
    twoDevices();
    const bar = screen.getByRole('group', { name: 'Actions sur la configuration' });
    for (const name of ['Copier', 'Télécharger .txt']) expect(within(bar).getByRole('button', { name })).toBeTruthy();
    // « Tout télécharger » est sur la page « Configurations ».
    expect(screen.queryByRole('button', { name: 'Tout télécharger' })).toBeNull();
  });
});

describe('relecture : navigation et cas limites', () => {
  /** Trois équipements : SW1, R1, SW2. */
  function three() {
    const p = newProject('TP', 'project');
    const sw2 = newSwitch();
    sw2.hostname = 'SW2';
    p.devices.push(newSwitch(), newRouter('2911'), sw2);
    openProject(p);
    render(App);
  }

  it('vue plan : Alt+↓ depuis une carte part de cette carte', async () => {
    three();
    await fireEvent.click(planButton());
    const r1 = screen.getByRole('button', { name: /^R1/ });
    r1.focus();
    await fireEvent.keyDown(r1, { key: 'ArrowDown', altKey: true });
    await tick();
    expect(app.view).toBe('device');
    expect(screen.getByRole('heading', { name: /^SW2/ })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^SW2/ }));
  });

  it('vue plan : Alt+↑ depuis une carte part de cette carte', async () => {
    three();
    await fireEvent.click(planButton());
    const r1 = screen.getByRole('button', { name: /^R1/ });
    await fireEvent.keyDown(r1, { key: 'ArrowUp', altKey: true });
    await tick();
    expect(screen.getByRole('heading', { name: /^SW1/ })).toBeTruthy();
  });

  it('supprimer le dernier équipement d’un projet complet ramène au plan', async () => {
    const p = newProject('TP', 'project');
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer SW1' }));
    await answerDialog('Supprimer SW1');
    await tick();
    expect(app.view).toBe('plan');
    expect(screen.getByRole('heading', { name: "Plan d'adressage" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '+ Switch' }));
  });

  it('une alerte d’équipement cliquée depuis le plan rouvre son formulaire', async () => {
    twoDevices();
    // Un équipement neuf n'est pas en erreur : on en provoque une vraie (route par défaut illisible).
    (app.project!.devices[1] as RouterDevice).defaultRoute = 'x';
    await tick();
    await fireEvent.click(planButton());
    await fireEvent.click(screen.getByRole('button', { name: 'Afficher les alertes' }));
    await fireEvent.click(screen.getAllByRole('button', { name: /^Erreur : R1/ })[0]);
    await tick();
    expect(app.view).toBe('device');
    expect(screen.getByRole('heading', { name: /^R1/ })).toBeTruthy();
  });

  it('ouvrir un projet referme la liste des alertes et choisit la vue', async () => {
    twoDevices();
    await fireEvent.click(screen.getByRole('button', { name: 'Afficher les alertes' }));
    expect(alertPanel.open).toBe(true);
    openProject(newProject('Autre', 'project'));
    expect(alertPanel.open).toBe(false);
    expect(app.view).toBe('plan');
  });

  it('la liste des alertes se referme quand il n’y en a plus', async () => {
    const p = newProject('TP', 'project');
    const sw = newSwitch();
    sw.security.passwordsEnabled = false;
    sw.hostname = '';
    p.devices.push(sw);
    openProject(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Afficher les alertes' }));
    expect(alertPanel.open).toBe(true);
    app.project!.devices[0].hostname = 'SW1';
    await tick();
    await tick();
    expect(screen.getByText('Aucune alerte.')).toBeTruthy();
    expect(alertPanel.open).toBe(false);
  });

  it('« Passer en projet complet » met le focus sur le plan dans la barre latérale', async () => {
    const p = newProject('Seul', 'single');
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Passer en projet complet' }));
    await tick();
    expect(document.activeElement).toBe(planButton());
  });

  it('projet complet sans équipement : ni formulaire ni configuration', () => {
    openProject(newProject('Vide', 'project'));
    render(App);
    expect(document.querySelector('.device-form')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Configuration générée' })).toBeNull();
  });

  it('l’assistant VLSM reste ouvert quand on passe par un équipement', async () => {
    twoDevices();
    await fireEvent.click(planButton());
    await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
    await fireEvent.click(screen.getByRole('button', { name: /^R1/ }));
    await fireEvent.click(planButton());
    expect(screen.getByRole('form', { name: 'Assistant VLSM' })).toBeTruthy();
  });

  it('un seul message quand il n’y a aucun équipement', () => {
    openProject(newProject('Seul', 'single'));
    render(App);
    expect(screen.getAllByText(/Aucun équipement/)).toHaveLength(1);
  });

  it('écran de travail : un titre de niveau 1 et le nom du projet libellé à l’écran', () => {
    twoDevices();
    expect(screen.getByRole('heading', { level: 1, name: 'Koala' })).toBeTruthy();
    const label = screen.getByText('Nom du projet');
    expect(label.classList.contains('visually-hidden')).toBe(false);
  });

  it('l’en-tête du formulaire n’est pas une seconde région au même nom', () => {
    twoDevices();
    expect(screen.queryByRole('group', { name: /^SW1/ })).toBeNull();
  });
});
