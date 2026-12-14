import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { answerDialog } from './dialog-helpers';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import { alertsBySection, deviceStatus, renderedSections, sectionFor, sectionOf, changeModel } from '../../src/ui/devices';
import { openTab, panel, tabOf } from './tab';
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
    expect(sw1.textContent).toContain('Switch 2960-24TT');
    expect(within(sw1).getByText('Prêt')).toBeTruthy();
    // Routeur neuf : mots de passe vides, des avertissements mais pas d'erreur.
    expect(within(card('R1')).getByText('3 avertissements')).toBeTruthy();
    expect(card('R1').querySelector('.state')?.classList.contains('warning')).toBe(true);
  });

  it('un équipement en erreur porte un badge d’erreur', async () => {
    threeDevices();
    (app.project!.devices[1] as RouterDevice).defaultRoute = 'x';
    await tick();
    expect(within(card('R1')).getByText('1 erreur')).toBeTruthy();
    expect(card('R1').querySelector('.state')?.classList.contains('error')).toBe(true);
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
    expect(head.textContent!.replace(/\s+/g, ' ')).toContain('R1 Routeur 2911');
    expect(head.classList.contains('router')).toBe(true);
    await fireEvent.click(within(head).getByRole('button', { name: 'Supprimer R1' }));
    expect(within(screen.getByRole('dialog')).getByRole('heading').textContent).toBe('Supprimer R1 ?');
    await answerDialog('Supprimer R1');
    expect(app.project!.devices.map((d) => d.hostname)).toEqual(['SW1', 'SW2']);
  });
});

describe('navigation entre équipements', () => {
  it('un clic dans le menu suffit, même à la suite : menu, formulaire et sélection restent d’accord', async () => {
    threeDevices();
    const menu = screen.getByRole('navigation', { name: 'Projet' });
    for (const name of ['SW2', 'SW1', 'R1', 'R1', 'SW2']) {
      await fireEvent.click(card(name));
      expect(menu.querySelectorAll('.card[aria-current="true"]')).toHaveLength(1);
      expect(card(name).getAttribute('aria-current')).toBe('true');
      expect(header().textContent).toContain(name);
      expect(app.project!.devices.find((d) => d.id === app.selectedDeviceId)!.hostname).toBe(name);
    }
    // Le menu est le seul sélecteur : plus de boutons voisins en bas du formulaire.
    expect(screen.queryByRole('navigation', { name: 'Autres équipements' })).toBeNull();
  });

  it('autre équipement : formulaire et configuration repartent du haut ; même équipement : rien ne bouge', async () => {
    threeDevices();
    const panes = [...document.querySelectorAll('.pane.editor, .pane.output')];
    expect(panes).toHaveLength(2);
    for (const p of panes) p.scrollTop = 300;
    await fireEvent.click(card('SW1'));
    app.project!.devices[0].security.enableSecret = 'Autre1';
    await tick();
    expect(panes.map((p) => p.scrollTop)).toEqual([300, 300]);
    await fireEvent.click(card('R1'));
    expect(panes.map((p) => p.scrollTop)).toEqual([0, 0]);
  });

  it('équipement changé hors du menu : le menu défile juste assez pour le montrer', async () => {
    threeDevices();
    const menu = screen.getByRole('navigation', { name: 'Projet' });
    const at = (top: number, bottom: number) => () => ({ top, bottom }) as DOMRect;
    menu.getBoundingClientRect = at(0, 100);
    card('R1').getBoundingClientRect = at(130, 180);
    card('SW1').getBoundingClientRect = at(-40, 10);
    await fireEvent.keyDown(header(), { key: 'ArrowDown', altKey: true });
    await tick();
    expect(menu.scrollTop).toBe(80);
    await fireEvent.keyDown(header(), { key: 'ArrowUp', altKey: true });
    await tick();
    expect(menu.scrollTop).toBe(40);
  });

  it('Alt + ↑/↓ change d’équipement dans la colonne Équipements', async () => {
    threeDevices();
    expect(card('SW1').title).toContain('Alt + ↑/↓');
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
    await openTab('trunks');
    await fireEvent.click(screen.getByRole('button', { name: '+ Trunk' }));
    await fireEvent.keyDown(screen.getByLabelText('Interface du trunk 1'), { key: 'ArrowDown', altKey: true });
    expect(app.selectedDeviceId).toBe(app.project!.devices[0].id);
  });
});

describe('catégories', () => {
  it('une seule catégorie affichée, aucune section dépliante', async () => {
    threeDevices();
    expect(document.querySelector('.device-form details')).toBeNull();
    expect(panel().querySelector('h3')?.textContent).toBe('Général');
    expect(screen.queryByRole('button', { name: '+ Trunk' })).toBeNull();
    await openTab('trunks');
    expect(panel().querySelector('h3')?.textContent).toBe('Trunks');
    expect(tabOf('trunks').getAttribute('aria-selected')).toBe('true');
    expect(panel().getAttribute('aria-labelledby')).toBe(tabOf('trunks').id);
    expect(document.querySelectorAll('.device-form .section')).toHaveLength(1);
    expect(screen.queryByLabelText('Nom (hostname)')).toBeNull();
  });

  it('chaque équipement n’a que ses catégories', async () => {
    threeDevices();
    const keys = () => [...document.querySelectorAll<HTMLElement>('[data-cat]')].map((e) => e.dataset.cat);
    expect(keys()).toEqual(renderedSections(app.project!.devices[0], app.project!));
    expect(keys()).not.toContain('nat');
    await fireEvent.click(card('R1'));
    expect(keys()).toContain('nat');
    expect(keys()).not.toContain('trunks');
  });

  it('l’onglet dit si la catégorie est vide, configurée ou en erreur', async () => {
    const p = newProject('TP', 'project');
    const sw = newSwitch() as SwitchDevice;
    secure(sw);
    sw.trunks.push({ iface: 'Fa9/9', allowedVlans: [], nativeVlan: 1 }, { iface: 'Fa8/8', allowedVlans: [], nativeVlan: 1 });
    p.devices.push(sw, newRouter('2911'));
    openProject(p);
    render(App);
    expect(tabOf('trunks').textContent).toContain('2 erreurs');
    expect(tabOf('passwords').textContent).toContain('configuré');
    expect(tabOf('access').textContent).toContain('vide');
    await fireEvent.click(card('R1'));
    expect(tabOf('passwords').textContent).toContain('3 avertissements');
    expect(tabOf('interfaces').textContent).toContain('vide');
  });

  it('s’ouvre sur la première catégorie en erreur, sinon Général', async () => {
    threeDevices();
    expect(tabOf('general').getAttribute('aria-selected')).toBe('true');
    (app.project!.devices[1] as RouterDevice).defaultRoute = 'x';
    await tick();
    await fireEvent.click(card('R1'));
    expect(tabOf('routes').getAttribute('aria-selected')).toBe('true');
  });

  it('au clavier : un seul arrêt de tabulation, flèches, Début et Fin', async () => {
    threeDevices();
    expect(document.querySelectorAll('[data-cat][tabindex="0"]')).toHaveLength(1);
    tabOf('general').focus();
    await fireEvent.keyDown(tabOf('general'), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(tabOf('passwords'));
    expect(tabOf('passwords').getAttribute('aria-selected')).toBe('true');
    await fireEvent.keyDown(tabOf('passwords'), { key: 'End' });
    expect(document.activeElement).toBe(tabOf('acl'));
    await fireEvent.keyDown(tabOf('acl'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tabOf('general'));
  });

  it('la catégorie ouverte est retenue par équipement, pendant la session seulement', async () => {
    threeDevices();
    await openTab('trunks');
    await fireEvent.click(card('SW2'));
    expect(tabOf('general').getAttribute('aria-selected')).toBe('true');
    await fireEvent.click(card('SW1'));
    expect(tabOf('trunks').getAttribute('aria-selected')).toBe('true');
    const snap = JSON.parse(JSON.stringify(app.project)) as typeof app.project & object;
    expect(Object.keys(snap).sort()).toEqual(['app', 'devices', 'mode', 'name', 'schemaVersion', 'vlans']);
    expect(Object.keys(snap.devices[0]).sort()).toEqual(Object.keys(newSwitch()).sort());
    closeProject();
    expect(Object.keys(JSON.parse(localStorage.getItem('koala:draft')!).devices[0]).sort()).toEqual(Object.keys(snap.devices[0]).sort());
  });

  it('une catégorie qui disparaît avec le modèle laisse la place à Général', async () => {
    threeDevices();
    const sw = app.project!.devices[0] as SwitchDevice;
    changeModel(sw, '3560-24PS');
    await tick();
    await openTab('routing');
    changeModel(sw, '2960-24TT');
    await tick();
    expect(panel().querySelector('h3')?.textContent).toBe('Général');
  });

  it('une alerte d’équipement mène à sa catégorie, sur le champ concerné', async () => {
    threeDevices();
    (app.project!.devices[1] as RouterDevice).defaultRoute = 'x';
    await tick();
    await fireEvent.click(screen.getByRole('button', { name: 'Afficher les alertes' }));
    await fireEvent.click(screen.getByRole('button', { name: /^Erreur.*défaut/ }));
    await tick(); await tick();
    expect(app.selectedDeviceId).toBe(app.project!.devices[1].id);
    expect(tabOf('routes').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: /Route par défaut/ }));
  });
});

describe('recherche d’un réglage', () => {
  const box = () => screen.getByRole<HTMLInputElement>('combobox', { name: 'Rechercher un réglage' });
  const options = () => [...document.querySelectorAll('.found [role="option"]')];
  const find = async (text: string) => {
    await fireEvent.input(box(), { target: { value: text } });
    return options().map((o) => o.textContent?.replace(/\s+/g, ' ').trim());
  };
  it('trouve sans accents, par mot du formulaire ou commande Cisco, et ouvre le champ', async () => {
    threeDevices();
    expect((await find('banniere'))[0]).toContain('Bannière (MOTD)');
    expect((await find('enable secret'))[0]).toContain('Mot de passe enable');
    await fireEvent.keyDown(box(), { key: 'Enter' });
    await tick(); await tick();
    expect(panel().querySelector('h3')?.textContent).toBe('Mots de passe');
    expect(document.activeElement).toBe(screen.getByLabelText('Mot de passe enable'));
    expect(box().value).toBe('');
  });
  it('flèches pour choisir, Échap pour fermer, rien trouvé : c’est dit', async () => {
    threeDevices();
    await find('ssh');
    const first = box().getAttribute('aria-activedescendant');
    await fireEvent.keyDown(box(), { key: 'ArrowDown' });
    expect(box().getAttribute('aria-activedescendant')).not.toBe(first);
    expect(document.getElementById(box().getAttribute('aria-activedescendant')!)?.getAttribute('aria-selected')).toBe('true');
    await fireEvent.keyDown(box(), { key: 'Escape' });
    expect(options()).toEqual([]);
    expect(await find('zzz')).toEqual([]);
    expect(screen.getByText('Aucun réglage trouvé.')).toBeTruthy();
  });
  it('ne propose que les réglages de l’équipement, et trouve un port', async () => {
    threeDevices();
    expect(await find('nat statique')).toEqual([]);
    expect((await find('fa0/5'))[0]).toContain('Fa0/5');
    await fireEvent.keyDown(box(), { key: 'Enter' });
    await tick(); await tick();
    expect(panel().querySelector('h3')?.textContent).toContain('Fa0/5');
    expect((document.activeElement as HTMLElement).dataset.port).toBe('Fa0/5');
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
    expect(tabOf('vlans').getAttribute('aria-selected')).toBe('true');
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
