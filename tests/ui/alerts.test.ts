import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { openTab } from './tab';
import { alertPanel, app, closeProject, openProject } from '../../src/ui/state.svelte';
import { alertsByVlanRow, alertsBySection } from '../../src/ui/devices';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import { validateProject } from '../../src/validation';
import type { SwitchDevice } from '../../src/model/types';
import type { Alert } from '../../src/validation/types';
import { answerDialog } from './dialog-helpers';

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function secure(sw: SwitchDevice) {
  sw.security.enableSecret = 'Secret1';
  sw.security.consolePassword = 'Console1';
  sw.security.vtyPassword = 'Vty1';
}

/** Un switch complet, plus des réglages au choix. */
function project(change: (sw: SwitchDevice) => void = () => {}) {
  const p = newProject('TP', 'project');
  p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24' });
  const sw = newSwitch() as SwitchDevice;
  sw.vlanIds = [10];
  secure(sw);
  change(sw);
  p.devices.push(sw);
  openProject(p);
  render(App);
}
const summary = () => within(screen.getByRole('region', { name: 'Alertes' })).getByRole('status');

describe('bandeau des alertes (points 12 et 24)', () => {
  it('seuls les comptes non nuls sont affichés', async () => {
    project((sw) => { sw.security.enableSecret = ''; });
    expect(summary().textContent).toBe('1 avertissement');
    app.project!.devices[0].kind === 'switch' && (app.project!.devices[0].mgmt = { vlanId: 10, ip: 'x', defaultGateway: '' });
    await tick();
    expect(summary().textContent).toBe('1 erreur, 1 avertissement');
    app.project!.devices[0].security.enableSecret = 'Secret1';
    await tick();
    expect(summary().textContent).toBe('1 erreur');
  });

  it('une seule zone d’annonce, toujours la même : seul son texte change', async () => {
    project();
    const zone = summary();
    expect(zone.textContent).toBe('Aucune alerte');
    app.project!.devices[0].security.enableSecret = '';
    await tick();
    expect(summary()).toBe(zone);
    expect(zone.textContent).toBe('1 avertissement');
  });
});

describe('liste des alertes (point 11)', () => {
  it('beaucoup d’alertes : rangées par endroit, seul le premier en erreur est ouvert', async () => {
    const p = newProject('Gros', 'project');
    const bad = newSwitch();
    bad.mgmt = { vlanId: 10, ip: 'x', defaultGateway: '' };
    p.devices.push(newSwitch(), newSwitch(), bad);
    p.devices.forEach((d, i) => { d.hostname = `SW${i + 1}`; });
    openProject(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Afficher les alertes' }));
    const groups = [...document.querySelectorAll<HTMLDetailsElement>('#alert-list details')];
    expect(groups.map((d) => [d.querySelector('summary strong')?.textContent, d.open])).toEqual([['SW1', false], ['SW2', false], ['SW3', true]]);
    // Les erreurs passent avant les avertissements.
    expect(within(groups[2]).getAllByRole('button')[0].textContent).toMatch(/^Erreur/);
    // Deux équipements du même nom : deux groupes, et ce qui est ouvert le reste.
    groups[0].open = true;
    groups[2].open = false;
    app.project!.devices[1].hostname = 'SW1';
    await tick();
    expect([...document.querySelectorAll<HTMLDetailsElement>('#alert-list details')].map((d) => d.open)).toEqual([true, false, false]);
  });


  it('se referme quand on clique une alerte', async () => {
    project((sw) => { sw.security.enableSecret = ''; });
    await fireEvent.click(screen.getByRole('button', { name: 'Afficher les alertes' }));
    expect(alertPanel.open).toBe(true);
    await fireEvent.click(within(screen.getByRole('group', { name: 'Liste des alertes' })).getByRole('button'));
    expect(alertPanel.open).toBe(false);
    expect(screen.queryByRole('group', { name: 'Liste des alertes' })).toBeNull();
  });
});

describe('zones d’annonce toujours présentes (point 24)', () => {
  it('plan : « Plan mis à jour » s’écrit dans une zone déjà présente', async () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'A', network: '', hostsWanted: 10 });
    openProject(p);
    render(App);
    const zone = document.querySelector('.plan-status[role="status"]');
    expect(zone).toBeTruthy();
    expect(zone!.textContent).toBe('');
    await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
    expect(document.querySelector('.plan-status[role="status"]')).toBe(zone);
    await fireEvent.input(screen.getByLabelText('Réseau de départ'), { target: { value: '10.0.0.0/24' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Appliquer au plan' }));
    expect(document.querySelector('.plan-status[role="status"]')).toBe(zone);
    expect(zone!.textContent).toBe('Plan mis à jour : 1 VLAN.');
  });

  it('tableau VLSM : « Tableau copié » s’écrit dans une zone déjà présente', async () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'A', network: '', hostsWanted: 10 });
    openProject(p);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
    await fireEvent.input(screen.getByLabelText('Réseau de départ'), { target: { value: '10.0.0.0/24' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    const zone = document.querySelector('.vlsm-actions [role="status"]');
    expect(zone).toBeTruthy();
    expect(zone!.textContent).toBe('');
    await fireEvent.click(screen.getByRole('button', { name: 'Copier le tableau' }));
    expect(await screen.findByText('Tableau copié.')).toBe(zone);
  });

  it('ajout rapide de VLAN : « VLAN 10 ajouté » s’écrit dans une zone déjà présente', async () => {
    const p = newProject('Seul', 'single');
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    await openTab('vlans');
    const editor = screen.getByRole('group', { name: 'VLANs' });
    const zone = within(editor).getByRole('status');
    expect(zone.textContent).toBe('');
    await fireEvent.input(within(editor).getByLabelText('ID du VLAN'), { target: { value: '10' } });
    await fireEvent.click(within(editor).getByRole('button', { name: 'Ajouter le VLAN' }));
    expect(within(editor).getByRole('status')).toBe(zone);
    expect(zone.textContent).toBe('VLAN 10 ajouté.');
  });
});

describe('alertes regroupées une seule fois (point 35)', () => {
  const a = (field: string, deviceId?: string): Alert => ({ level: 'error', code: 'ip-invalid', message: field, field, ...(deviceId ? { deviceId } : {}) });

  it('par ligne du plan', () => {
    const map = alertsByVlanRow([a('vlans[0].network'), a('vlans[2].gateway'), a('vlans[0].id'), a('hostname', 'd'), a('vlans[1]')]);
    expect(map.get(0)?.map((x) => x.field)).toEqual(['vlans[0].network', 'vlans[0].id']);
    expect(map.get(2)?.map((x) => x.field)).toEqual(['vlans[2].gateway']);
    // « vlans[1] » sans sous-champ n'est pas une alerte de champ de la ligne.
    expect(map.has(1)).toBe(false);
  });

  it('par section du formulaire', () => {
    const p = newProject('TP', 'project');
    const sw = newSwitch() as SwitchDevice;
    sw.hostname = 'mauvais nom';
    sw.trunks.push({ iface: 'Fa9/9', allowedVlans: [], nativeVlan: 1 });
    sw.mgmt = { vlanId: 1, ip: 'x', defaultGateway: '' };
    p.devices.push(sw, newRouter());
    const list = validateProject(p);
    const map = alertsBySection(list, sw, p);
    expect(map.get('trunks')?.length).toBeGreaterThan(0);
    expect(map.get('mgmt')?.length).toBeGreaterThan(0);
    const total = [...map.values()].reduce((n, l) => n + l.length, 0);
    expect(total).toBe(list.filter((x) => x.deviceId === sw.id).length);
  });
});

describe('copier ou télécharger avec des erreurs (point 20)', () => {
  const withError = () => project((sw) => { sw.mgmt = { vlanId: 10, ip: 'x', defaultGateway: '' }; });

  it('affiche le nombre d’erreurs à côté des boutons', () => {
    withError();
    const output = document.querySelector<HTMLElement>('.output')!;
    expect(within(output).getByText('1 erreur sur cet équipement')).toBeTruthy();
  });

  it('sans erreur : pas de compteur, pas de question', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: write } });
    project();
    expect(screen.queryByText(/erreurs? sur cet équipement/)).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(write).toHaveBeenCalled();
  });

  it('Copier demande confirmation ; « Annuler » ne copie rien', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: write } });
    withError();
    await fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
    expect(within(screen.getByRole('dialog')).getByRole('heading').textContent).toBe('SW1 a 1 erreur. Copier quand même ?');
    await answerDialog('Annuler');
    expect(write).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
    await answerDialog('Copier quand même');
    await vi.waitFor(() => expect(write).toHaveBeenCalled());
  });

  it('Télécharger .txt demande aussi confirmation', async () => {
    const create = vi.fn(() => 'blob:x');
    const orig = URL.createObjectURL;
    URL.createObjectURL = create;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      withError();
      await fireEvent.click(screen.getByRole('button', { name: 'Télécharger .txt' }));
      expect(create).not.toHaveBeenCalled();
      await answerDialog('Télécharger quand même');
      await vi.waitFor(() => expect(create).toHaveBeenCalled());
    } finally {
      URL.createObjectURL = orig;
    }
  });
});
