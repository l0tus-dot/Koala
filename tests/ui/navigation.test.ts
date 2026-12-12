import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { answerDialog } from './dialog-helpers';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import { alertsBySection, deviceStatus, renderedSections, sectionFor, sectionOf } from '../../src/ui/devices';
import { validateProject } from '../../src/validation';
import type { Alert } from '../../src/validation/types';
import type { Device, RouterDevice, SwitchDevice } from '../../src/model/types';

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function secure(d: Device) {
  d.security.enableSecret = 'Secret1';
  d.security.consolePassword = 'Console1';
  d.security.vtyPassword = 'Vty1';
}

/** SW1 (complet), R1 (sans mots de passe), SW2 (complet). */
function threeDevices() {
  const p = newProject('TP', 'project');
  const sw1 = newSwitch();
  secure(sw1);
  const r1 = newRouter('2911');
  const sw2 = newSwitch();
  sw2.hostname = 'SW2';
  secure(sw2);
  p.devices.push(sw1, r1, sw2);
  openProject(p);
  render(App);
  return p;
}

const card = (name: string) => screen.getAllByRole('button').find((b) => b.classList.contains('card') && b.querySelector('.host')?.textContent === name)!;
const header = () => document.querySelector<HTMLElement>('.device-head')!;
const section = (title: string) =>
  [...document.querySelectorAll<HTMLDetailsElement>('.device-form details.section')]
    .find((d) => d.querySelector('summary .title')?.textContent === title)!;

describe('état des équipements', () => {
  it('calcule Prêt, avertissements et erreurs', () => {
    const a = (level: Alert['level'], deviceId?: string): Alert => ({ level, code: 'ip-invalid', message: 'x', deviceId });
    expect(deviceStatus([], 'd')).toEqual({ level: 'ok', text: 'Prêt', errors: 0, warnings: 0 });
    expect(deviceStatus([a('warning', 'd'), a('error', 'autre')], 'd').text).toBe('1 avertissement');
    expect(deviceStatus([a('warning', 'd'), a('warning', 'd')], 'd').text).toBe('2 avertissements');
    expect(deviceStatus([a('error', 'd'), a('warning', 'd')], 'd')).toMatchObject({ level: 'error', text: '1 erreur' });
    expect(deviceStatus([a('error', 'd'), a('error', 'd'), a('error')], 'd').text).toBe('2 erreurs');
  });

  it('range chaque champ dans sa section', () => {
    expect(sectionOf('hostname')).toBe('general');
    expect(sectionOf('security.enableSecret')).toBe('passwords');
    expect(sectionOf('security.ssh.userSecret')).toBe('ssh');
    expect(sectionOf('security.ssh')).toBe('ssh');
    expect(sectionOf('access[0].ports')).toBe('access');
    expect(sectionOf('trunks[1].link')).toBe('trunks');
    expect(sectionOf('mgmt.ip')).toBe('mgmt');
    expect(sectionOf('parkUnused.vlanId')).toBe('park');
    expect(sectionOf('vlanIds')).toBe('vlans');
    expect(sectionOf('interfaces[0].ip')).toBe('interfaces');
    expect(sectionOf('roas.vlanIds')).toBe('roas');
    expect(sectionOf('staticRoutes[0].network')).toBe('routes');
    expect(sectionOf('defaultRoute')).toBe('routes');
    expect(sectionOf('dhcp[0].excluded[1]')).toBe('dhcp');
    expect(sectionOf(undefined)).toBeUndefined();
  });

  it('une alerte sans section affichée retombe dans Général', () => {
    const a = (field?: string): Alert => ({ level: 'error', code: 'ip-invalid', message: 'x', deviceId: 'd', ...(field ? { field } : {}) });
    const shown = renderedSections(newRouter(), newProject('P', 'project'));
    expect(shown).not.toContain('vlans');
    expect(sectionFor(a(), shown)).toBe('general');
    expect(sectionFor(a('inconnu.champ'), shown)).toBe('general');
    expect(sectionFor(a('vlanIds'), shown)).toBe('general'); // section VLANs absente du formulaire routeur
    expect(sectionFor(a('roas.iface'), shown)).toBe('roas');
    const single = newProject('S', 'single');
    single.vlans.push({ id: 10, name: 'A', network: '' });
    expect(renderedSections(newRouter(), single)).toContain('vlans');
  });

  it('les compteurs des sections totalisent le badge de la carte', () => {
    const p = newProject('TP', 'project');
    const sw = newSwitch() as SwitchDevice;
    sw.hostname = 'mauvais nom';
    sw.trunks.push({ iface: 'Fa9/9', allowedVlans: [], nativeVlan: 1 });
    sw.mgmt = { vlanId: 1, ip: 'x', defaultGateway: '' };
    p.devices.push(sw);
    const list = validateProject(p);
    const groups = alertsBySection(list, sw, p);
    const total = renderedSections(sw, p).reduce((n, k) => n + (groups.get(k)?.length ?? 0), 0);
    expect(total).toBe(list.filter((a) => a.deviceId === sw.id).length);
    expect(total).toBeGreaterThan(3);
  });

  it('chaque carte affiche icône, hostname, modèle et badge texte', () => {
    threeDevices();
    const sw1 = card('SW1');
    expect(sw1.querySelector('svg')).toBeTruthy();
    expect(sw1.textContent).toContain('Switch Cisco 2960-24TT');
    expect(within(sw1).getByText('Prêt')).toBeTruthy();
    // Routeur neuf : mots de passe vides, des avertissements mais pas d'erreur.
    expect(within(card('R1')).getByText('3 avertissements')).toBeTruthy();
    expect(card('R1').querySelector('.badge')?.classList.contains('warning')).toBe(true);
  });

  it('un équipement en erreur porte un badge d’erreur', async () => {
    threeDevices();
    (app.project!.devices[1] as RouterDevice).defaultRoute = 'x';
    await tick();
    expect(within(card('R1')).getByText('1 erreur')).toBeTruthy();
    expect(card('R1').querySelector('.badge')?.classList.contains('error')).toBe(true);
  });

  it('la carte sélectionnée porte aria-current="true"', async () => {
    threeDevices();
    expect(card('SW1').getAttribute('aria-current')).toBe('true');
    expect(card('R1').hasAttribute('aria-current')).toBe(false);
    await fireEvent.click(card('R1'));
    expect(card('R1').getAttribute('aria-current')).toBe('true');
    expect(card('SW1').hasAttribute('aria-current')).toBe(false);
  });
});

describe('en-tête du formulaire', () => {
  it('affiche icône, « R1 — Routeur Cisco 2911 », badge et Supprimer', async () => {
    threeDevices();
    await fireEvent.click(card('R1'));
    const head = header();
    expect(head.querySelector('svg')).toBeTruthy();
    expect(head.textContent).toContain('R1 — Routeur Cisco 2911');
    expect(within(head).getByText('3 avertissements')).toBeTruthy();
    expect(head.classList.contains('router')).toBe(true);
    await fireEvent.click(within(head).getByRole('button', { name: 'Supprimer R1' }));
    expect(within(screen.getByRole('dialog')).getByRole('heading').textContent).toBe('Supprimer R1 ?');
    await answerDialog('Supprimer R1');
    expect(app.project!.devices.map((d) => d.hostname)).toEqual(['SW1', 'SW2']);
  });
});

describe('navigation entre équipements', () => {
  it('boutons précédent / suivant, masqués aux extrémités, focus sur l’en-tête', async () => {
    threeDevices();
    expect(screen.queryByRole('button', { name: /^Précédent/ })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Suivant : R1' }));
    expect(app.selectedDeviceId).toBe(app.project!.devices[1].id);
    await tick();
    expect(document.activeElement).toBe(header().querySelector('h2'));
    expect(header().textContent).toContain('R1');
    await fireEvent.click(screen.getByRole('button', { name: 'Suivant : SW2' }));
    expect(screen.queryByRole('button', { name: /^Suivant/ })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Précédent : R1' }));
    expect(app.selectedDeviceId).toBe(app.project!.devices[1].id);
  });

  it('Alt + ↑/↓ change d’équipement dans la colonne Équipements', async () => {
    threeDevices();
    expect(screen.getByText('Alt + ↑/↓ pour changer d’équipement')).toBeTruthy();
    card('SW1').focus();
    await fireEvent.keyDown(card('SW1'), { key: 'ArrowDown', altKey: true });
    expect(app.selectedDeviceId).toBe(app.project!.devices[1].id);
    await tick();
    expect(document.activeElement).toBe(card('R1'));
    await fireEvent.keyDown(screen.getByLabelText('Nom (hostname)'), { key: 'ArrowDown', altKey: true });
    expect(app.selectedDeviceId).toBe(app.project!.devices[2].id);
    await tick();
    expect(document.activeElement).toBe(header().querySelector('h2'));
    await fireEvent.keyDown(header(), { key: 'ArrowDown', altKey: true });
    expect(app.selectedDeviceId).toBe(app.project!.devices[2].id); // pas de boucle
    await fireEvent.keyDown(header(), { key: 'ArrowUp', altKey: true });
    expect(app.selectedDeviceId).toBe(app.project!.devices[1].id);
    await fireEvent.keyDown(header(), { key: 'ArrowUp' });
    expect(app.selectedDeviceId).toBe(app.project!.devices[1].id); // sans Alt : rien
  });

  it('Alt + ↓ sur une liste déroulante garde son comportement natif', async () => {
    threeDevices();
    await fireEvent.keyDown(screen.getByLabelText('Modèle'), { key: 'ArrowDown', altKey: true });
    expect(app.selectedDeviceId).toBe(app.project!.devices[0].id);
  });
});

describe('sections repliables', () => {
  it('Général ouvert, les autres fermés sur un équipement sans erreur', () => {
    threeDevices();
    expect(section('Général').open).toBe(true);
    expect(section('Mots de passe').open).toBe(false);
    expect(section('Trunks').open).toBe(false);
    expect(section('Ports inutilisés').open).toBe(false);
  });

  it('la première section contenant une erreur est ouverte, avec son compteur', async () => {
    const p = newProject('TP', 'project');
    const sw = newSwitch() as SwitchDevice;
    secure(sw);
    sw.trunks.push({ iface: 'Fa9/9', allowedVlans: [], nativeVlan: 1 }, { iface: 'Fa8/8', allowedVlans: [], nativeVlan: 1 });
    sw.access.push({ ports: 'Fa7/7', vlanId: 1 });
    p.devices.push(sw);
    openProject(p);
    render(App);
    expect(section('Général').open).toBe(true);
    expect(section("Ports d'accès").open).toBe(true);
    expect(section("Ports d'accès").querySelector('summary')?.textContent).toContain('1 erreur');
    expect(section('Trunks').open).toBe(false);
    expect(section('Trunks').querySelector('summary')?.textContent).toContain('2 erreurs');
    expect(section('Mots de passe').querySelector('summary .count')).toBeNull();
  });

  it('routeur sans mot de passe : de simples avertissements, Mots de passe reste fermé', () => {
    threeDevices();
    app.selectedDeviceId = app.project!.devices[1].id;
    return tick().then(() => {
      expect(section('Mots de passe').open).toBe(false);
      expect(section('Mots de passe').querySelector('summary')?.textContent).toContain('3 avertissements');
      expect(section('Interfaces').open).toBe(false);
    });
  });

  it('routeur en erreur : sa section en erreur est ouverte', async () => {
    threeDevices();
    (app.project!.devices[1] as RouterDevice).defaultRoute = 'x';
    await tick();
    app.selectedDeviceId = app.project!.devices[1].id;
    return tick().then(() => {
      expect(section('Routage statique').open).toBe(true);
      expect(section('Mots de passe').open).toBe(false);
      expect(section('Pools DHCP').open).toBe(false);
    });
  });

  it('l’état ouvert/fermé est mémorisé par équipement pendant la session', async () => {
    threeDevices();
    const gen = section('Général');
    gen.open = false;
    await fireEvent(gen, new Event('toggle'));
    const trunks = section('Trunks');
    trunks.open = true;
    await fireEvent(trunks, new Event('toggle'));
    await fireEvent.click(card('SW2'));
    expect(section('Général').open).toBe(true);
    expect(section('Trunks').open).toBe(false);
    await fireEvent.click(card('SW1'));
    expect(section('Général').open).toBe(false);
    expect(section('Trunks').open).toBe(true);
    // Mémoire de session seulement : rien dans le projet ni dans le brouillon enregistré.
    const snap = JSON.parse(JSON.stringify(app.project)) as typeof app.project & object;
    expect(Object.keys(snap).sort()).toEqual(['app', 'devices', 'mode', 'name', 'schemaVersion', 'vlans']);
    expect(Object.keys(snap.devices[0]).sort()).toEqual(Object.keys(newSwitch()).sort());
    closeProject();
    const draft = localStorage.getItem('koala:draft')!;
    expect(Object.keys(JSON.parse(draft).devices[0]).sort()).toEqual(Object.keys(snap.devices[0]).sort());
    expect(draft).not.toMatch(/"(general|trunks)":(true|false)/);
  });
});

describe('alerte sur le plan : le clic y mène', () => {
  const open = async (text: RegExp) => {
    await fireEvent.click(screen.getByRole('button', { name: 'Afficher les alertes' }));
    await fireEvent.click(screen.getByRole('button', { name: text }));
    await tick();
    await tick();
  };
  function plan(mode: 'project' | 'single', gateway = '10.0.0.1') {
    const p = newProject('TP', mode);
    p.vlans.push({ id: 10, name: 'A', network: '192.168.10.0/24' }, { id: 20, name: 'B', network: '192.168.20.0/24', gateway });
    const sw = newSwitch();
    secure(sw);
    sw.vlanIds = [10, 20];
    p.devices.push(sw);
    openProject(p);
    render(App);
  }

  it('projet : focus sur la ligne du VLAN', async () => {
    plan('project');
    await open(/la passerelle 10\.0\.0\.1 n'est pas dans le réseau/);
    expect(document.activeElement).toBe(screen.getByLabelText('ID du VLAN 20'));
  });

  it('projet : un second clic y ramène', async () => {
    plan('project');
    await open(/la passerelle 10\.0\.0\.1/);
    screen.getByLabelText('ID du VLAN 10').focus();
    // La liste s'est refermée au premier clic : on la rouvre.
    await fireEvent.click(screen.getByRole('button', { name: 'Afficher les alertes' }));
    await fireEvent.click(screen.getByRole('button', { name: /la passerelle 10\.0\.0\.1/ }));
    await tick();
    expect(document.activeElement).toBe(screen.getByLabelText('ID du VLAN 20'));
  });

  it('équipement seul : section des VLANs ouverte, focus sur le VLAN', async () => {
    plan('single');
    await open(/la passerelle 10\.0\.0\.1/);
    expect(section('VLANs').open).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Supprimer le VLAN 20' }));
  });

  it('assistant VLSM ouvert : il reste ouvert, focus sur le plan', async () => {
    plan('project');
    await fireEvent.click(screen.getByRole('button', { name: /^Plan d'adressage/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
    await open(/la passerelle 10\.0\.0\.1/);
    expect(screen.queryByLabelText('ID du VLAN 20')).toBeNull();
    expect(document.activeElement?.id).toBe('col-plan');
  });
});
