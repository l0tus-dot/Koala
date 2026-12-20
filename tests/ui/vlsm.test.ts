import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { answerDialog } from './dialog-helpers';
import App from '../../src/App.svelte';
import { app, applyVlsm, closeProject, openProject } from '../../src/ui/state.svelte';
import { newProject } from '../../src/model/factories';
import { newSwitch } from '../../src/model/factories';
import { validateProject } from '../../src/validation';
import { generateDevice } from '../../src/generators/cisco-ios';
import { computeVlsm, vlsmTableText } from '../../src/addressing/vlsm';
import { defaultExclusions } from '../../src/generators/cisco-ios/router';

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

function projectWith(hosts: (number | undefined)[]) {
  const p = newProject('TP', 'project');
  hosts.forEach((h, i) => {
    p.vlans.push({ id: (i + 1) * 10, name: `V${i + 1}`, network: '', ...(h !== undefined ? { hostsWanted: h } : {}) });
  });
  openProject(p);
}

async function openAssistant(base: string) {
  render(App);
  await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
  await fireEvent.input(screen.getByLabelText('Réseau de départ'), { target: { value: base } });
}

describe('assistant VLSM', () => {
  it('erreur reliée au seul champ en cause : réseau de départ illisible, puis hôtes vides ou décimaux', async () => {
    projectWith([undefined, 2.5, 50]);
    await openAssistant('300.1.1.0/24');
    const bad = () => [...document.querySelectorAll('.assistant [aria-invalid="true"]')].map((e) => {
      const text = document.getElementById(e.getAttribute('aria-describedby')!)?.textContent?.trim();
      return [(e as HTMLInputElement).value, !!text];
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    expect(bad()).toEqual([['300.1.1.0/24', true]]);
    await fireEvent.input(screen.getByLabelText('Réseau de départ'), { target: { value: '10.0.0.0/8' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    expect(bad()).toEqual([['', true], ['2.5', true]]);
  });

  it('calcule et applique au plan', async () => {
    projectWith([100, 50]);
    await openAssistant('192.168.1.0/24');
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    expect(screen.getByText('192.168.1.0/25')).toBeTruthy();
    expect(screen.getByText('192.168.1.128/26')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Appliquer au plan' }));
    expect(screen.getByText('Plan mis à jour : 2 VLANs.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Assistant VLSM' })).toBeTruthy();
    expect(app.project!.vlans.map((v) => [v.network, v.gateway])).toEqual([
      ['192.168.1.0/25', '192.168.1.126'],
      ['192.168.1.128/26', '192.168.1.190'],
    ]);
  });

  it('passerelle par défaut = dernière adresse utilisable, exclue du pool DHCP', async () => {
    projectWith([100]);
    await openAssistant('192.168.1.0/24');
    expect((screen.getByLabelText('Dernière adresse utilisable') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Première adresse utilisable') as HTMLInputElement).checked).toBe(false);
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Appliquer au plan' }));
    const vlan = app.project!.vlans[0];
    expect(vlan.network).toBe('192.168.1.0/25');
    expect(vlan.gateway).toBe('192.168.1.126');
    // la passerelle en fin de plage reçoit sa propre exclusion DHCP
    expect(defaultExclusions(vlan)).toEqual([
      { from: '192.168.1.1', to: '192.168.1.10' },
      { from: '192.168.1.126', to: '192.168.1.126' },
    ]);
  });

  it('la première adresse utilisable reste disponible', async () => {
    projectWith([100]);
    await openAssistant('192.168.1.0/24');
    await fireEvent.click(screen.getByLabelText('Première adresse utilisable'));
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Appliquer au plan' }));
    expect(app.project!.vlans[0].gateway).toBe('192.168.1.1');
  });

  it('signale le dépassement et bloque Appliquer', async () => {
    projectWith([200, 60]);
    await openAssistant('192.168.1.0/24');
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    expect(screen.getByText('Il manque 64 adresses : choisis un réseau de départ plus grand.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Appliquer au plan' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('propose le réseau corrigé quand la base est mal alignée', async () => {
    projectWith([10]);
    await openAssistant('192.168.1.5/24');
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Utiliser 192.168.1.0/24' }));
    expect((screen.getByLabelText('Réseau de départ') as HTMLInputElement).value).toBe('192.168.1.0/24');
    expect(screen.getByText('192.168.1.0/28')).toBeTruthy();
  });

  it('signale une base illisible', async () => {
    projectWith([10]);
    await openAssistant('pas une adresse');
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    expect(screen.getByText('Réseau de départ illisible (format attendu : 192.168.1.0/24).')).toBeTruthy();
  });

  it('signale des hôtes manquants', async () => {
    projectWith([undefined]);
    await openAssistant('192.168.1.0/24');
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    expect(screen.getByText('Indique au moins 1 hôte pour V1.')).toBeTruthy();
  });

  it('surligne un VLAN presque plein et copie le tableau', async () => {
    projectWith([62]);
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await openAssistant('192.168.1.0/24');
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    expect(screen.getByText(/Plus de 90 % utilisé : aucune marge pour de nouveaux postes\./)).toBeTruthy();
    expect(screen.getByText('100 %')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Copier le tableau' }));
    const rows = computeVlsm('192.168.1.0/24', [{ label: 'V1', hosts: 62, kind: 'vlan', vlanId: 10 }], 'last').rows;
    expect(writeText).toHaveBeenCalledWith(vlsmTableText(rows));
    expect(screen.getByText('192.168.1.0/26')).toBeTruthy();
    expect(await screen.findByText('Tableau copié.')).toBeTruthy();
  });

  it('Fermer l’assistant revient à la liste des VLANs', async () => {
    projectWith([10]);
    await openAssistant('192.168.1.0/24');
    await fireEvent.click(screen.getByRole('button', { name: "Fermer l'assistant" }));
    expect(screen.getByRole('button', { name: '+ VLAN' })).toBeTruthy();
  });

  it('le nom saisi est reporté sur le VLAN existant (C5)', async () => {
    projectWith([10, 20]);
    await openAssistant('192.168.1.0/24');
    await fireEvent.input(screen.getByLabelText('Nom du besoin 1'), { target: { value: 'Admin' } });
    await fireEvent.input(screen.getByLabelText('Nom du besoin 2'), { target: { value: '  ' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Appliquer au plan' }));
    // Nom vide : le VLAN garde le sien, pas « besoin 2 ».
    expect(app.project!.vlans.map((v) => v.name)).toEqual(['Admin', 'V2']);
  });

  it('fermer puis rouvrir l’assistant garde la saisie (C5)', async () => {
    projectWith([10]);
    await openAssistant('10.0.0.0/16');
    await fireEvent.input(screen.getByLabelText('Hôtes du besoin 1'), { target: { value: '42' } });
    await fireEvent.click(screen.getByLabelText('Première adresse utilisable'));
    await fireEvent.click(screen.getByRole('button', { name: '+ Besoin' }));
    await fireEvent.input(screen.getByLabelText('Nom du besoin 2'), { target: { value: 'WAN' } });
    await fireEvent.click(screen.getByRole('button', { name: "Fermer l'assistant" }));
    await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
    expect((screen.getByLabelText('Réseau de départ') as HTMLInputElement).value).toBe('10.0.0.0/16');
    expect((screen.getByLabelText('Hôtes du besoin 1') as HTMLInputElement).value).toBe('42');
    expect((screen.getByLabelText('Nom du besoin 2') as HTMLInputElement).value).toBe('WAN');
    expect((screen.getByLabelText('Première adresse utilisable') as HTMLInputElement).checked).toBe(true);
  });

  it('plan modifié pendant la fermeture : besoins repris du plan, base et passerelle gardées (R1)', async () => {
    projectWith([10, 20]);
    await openAssistant('10.0.0.0/16');
    await fireEvent.input(screen.getByLabelText('Hôtes du besoin 1'), { target: { value: '42' } });
    await fireEvent.click(screen.getByLabelText('Première adresse utilisable'));
    await fireEvent.click(screen.getByRole('button', { name: "Fermer l'assistant" }));
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer le VLAN 20' }));
    await answerDialog('Supprimer le VLAN 20');
    await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
    expect(screen.queryByLabelText('Nom du besoin 2')).toBeNull();
    expect((screen.getByLabelText('Réseau de départ') as HTMLInputElement).value).toBe('10.0.0.0/16');
    expect((screen.getByLabelText('Première adresse utilisable') as HTMLInputElement).checked).toBe(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Appliquer au plan' }));
    // Le VLAN 20 supprimé n'est pas recréé.
    expect(app.project!.vlans.map((v) => v.id)).toEqual([10]);
  });

  it('VLAN renommé ou ajouté au plan pendant la fermeture : pris en compte (R1)', async () => {
    projectWith([10]);
    await openAssistant('10.0.0.0/16');
    await fireEvent.click(screen.getByRole('button', { name: "Fermer l'assistant" }));
    await fireEvent.input(screen.getByLabelText('Nom du VLAN 10'), { target: { value: 'Admin' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
    expect((screen.getByLabelText('Nom du besoin 1') as HTMLInputElement).value).toBe('Admin');
    await fireEvent.click(screen.getByRole('button', { name: "Fermer l'assistant" }));
    await fireEvent.click(screen.getByRole('button', { name: '+ VLAN' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
    expect((screen.getByLabelText('VLAN du besoin 2') as HTMLInputElement).value).toBe('20');
  });

  it('un autre projet ouvert pendant que l’assistant est affiché le ferme (R3)', async () => {
    projectWith([10]);
    await openAssistant('10.0.0.0/16');
    const other = newProject('Autre', 'project');
    other.vlans.push({ id: 30, name: 'C', network: '' });
    openProject(other);
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Assistant VLSM' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Assistant VLSM' })).toBeTruthy();
    expect((screen.getByLabelText('ID du VLAN 30') as HTMLInputElement).value).toBe('30');
  });

  it('un autre projet ouvert repart d’une saisie neuve (C5)', async () => {
    projectWith([10]);
    await openAssistant('10.0.0.0/16');
    await fireEvent.click(screen.getByRole('button', { name: "Fermer l'assistant" }));
    cleanup();
    projectWith([10]);
    await openAssistant('');
    expect((screen.getByLabelText('Réseau de départ') as HTMLInputElement).value).toBe('');
  });
});

describe('assistant VLSM : robustesse', () => {
  const calc = () => fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));

  it('signale un échec de copie', async () => {
    projectWith([10]);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn().mockRejectedValue(new Error('no')) } });
    await openAssistant('192.168.1.0/24');
    await calc();
    await fireEvent.click(screen.getByRole('button', { name: 'Copier le tableau' }));
    expect(await screen.findByText('Copie impossible : sélectionne le tableau et copie-le à la main.')).toBeTruthy();
    expect(screen.queryByText('Tableau copié.')).toBeNull();
  });

  it('signale une absence de presse-papiers', async () => {
    projectWith([10]);
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });
    await openAssistant('192.168.1.0/24');
    await calc();
    await fireEvent.click(screen.getByRole('button', { name: 'Copier le tableau' }));
    expect(await screen.findByText(/Copie impossible/)).toBeTruthy();
  });

  it('prévient pour les besoins sans numéro de VLAN', async () => {
    projectWith([10]);
    await openAssistant('192.168.1.0/24');
    await fireEvent.click(screen.getByRole('button', { name: '+ Besoin' }));
    await fireEvent.input(screen.getByLabelText('Hôtes du besoin 2'), { target: { value: '20' } });
    await calc();
    expect(screen.getByText('1 besoin(s) sans numéro de VLAN ne seront pas appliqués au plan.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Appliquer au plan' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('les champs ont des libellés accessibles', async () => {
    projectWith([10]);
    await openAssistant('192.168.1.0/24');
    for (const l of ['Nom du besoin 1', 'Hôtes du besoin 1', 'Type du besoin 1', 'VLAN du besoin 1', 'Première adresse utilisable', 'Dernière adresse utilisable']) {
      expect(screen.getByLabelText(l)).toBeTruthy();
    }
  });

  it('un résultat périmé disparaît après modification', async () => {
    projectWith([10]);
    await openAssistant('192.168.1.0/24');
    await calc();
    expect(screen.getByText('192.168.1.0/28')).toBeTruthy();
    await fireEvent.input(screen.getByLabelText('Hôtes du besoin 1'), { target: { value: '20' } });
    expect(screen.queryByText('192.168.1.0/28')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Appliquer au plan' })).toBeNull();
  });

  it('refuse un VLAN en double ou hors plage', async () => {
    projectWith([10, 10]);
    await openAssistant('192.168.1.0/24');
    await fireEvent.input(screen.getByLabelText('VLAN du besoin 2'), { target: { value: '10' } });
    await calc();
    expect(screen.getByText('Le VLAN 10 apparaît dans plusieurs besoins.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Appliquer au plan' }) as HTMLButtonElement).disabled).toBe(true);
    await fireEvent.input(screen.getByLabelText('VLAN du besoin 2'), { target: { value: '5000' } });
    await calc();
    expect(screen.getByText('Numéro de VLAN invalide pour V2.')).toBeTruthy();
  });

  it('nomme « besoin N » quand le nom est vide', async () => {
    projectWith([10]);
    await openAssistant('192.168.1.0/24');
    await fireEvent.input(screen.getByLabelText('Nom du besoin 1'), { target: { value: '' } });
    await fireEvent.input(screen.getByLabelText('Hôtes du besoin 1'), { target: { value: '' } });
    await calc();
    expect(screen.getByText('Indique au moins 1 hôte pour besoin 1.')).toBeTruthy();
  });
});

describe('VLAN sans identifiant', () => {
  it('lève vlan-id-invalid sans faire planter le générateur', () => {
    const p = newProject('x', 'project');
    p.vlans.push({ id: null as unknown as number, name: 'X', network: '10.0.0.0/24' });
    const sw = newSwitch();
    sw.vlanIds = [null as unknown as number];
    p.devices.push(sw);
    expect(validateProject(p).some((a) => a.code === 'vlan-id-invalid')).toBe(true);
    expect(() => generateDevice(p, sw)).not.toThrow();
  });
});

describe('liste des VLANs', () => {
  it('ajoute, édite, supprime et affiche les alertes', async () => {
    openProject(newProject('TP', 'project'));
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: '+ VLAN' }));
    expect(app.project!.vlans).toHaveLength(1);
    await fireEvent.input(screen.getByLabelText('Nom du VLAN 10'), { target: { value: 'Profs' } });
    expect(app.project!.vlans[0].name).toBe('Profs');
    await fireEvent.input(screen.getByLabelText('Réseau du VLAN 10'), { target: { value: '300.1.1.1/24' } });
    await fireEvent.focusOut(screen.getByLabelText('Réseau du VLAN 10'));
    const describedby = screen.getByLabelText('Réseau du VLAN 10').getAttribute('aria-describedby');
    expect(document.getElementById(describedby!)?.textContent).toContain('300.1.1.1/24');
    await fireEvent.input(screen.getByLabelText('Passerelle du VLAN 10'), { target: { value: '' } });
    expect(app.project!.vlans[0].gateway).toBeUndefined();
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer le VLAN 10' }));
    await answerDialog('Supprimer le VLAN 10');
    expect(app.project!.vlans).toHaveLength(0);
  });

  it('est masqué en mode single', () => {
    openProject(newProject('S', 'single'));
    render(App);
    expect(screen.queryByRole('button', { name: '+ VLAN' })).toBeNull();
  });
});

describe('applyVlsm', () => {
  it('ignore les liaisons et crée les VLANs manquants', () => {
    const p = newProject('x', 'project');
    const { rows } = computeVlsm(
      '10.0.0.0/24',
      [
        { label: 'Admin', hosts: 20, kind: 'vlan', vlanId: 20 },
        { label: 'WAN', hosts: 2, kind: 'link' },
      ],
      'last',
    );
    applyVlsm(p, rows);
    expect(p.vlans).toEqual([{ id: 20, name: 'Admin', network: '10.0.0.0/27', gateway: '10.0.0.30', hostsWanted: 20 }]);
  });
});

describe('focus après suppression ou fermeture (C6)', () => {
  it('supprimer un VLAN du plan : focus sur la ligne suivante, puis sur « + VLAN »', async () => {
    projectWith([10, 20]);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer le VLAN 10' }));
    await answerDialog('Supprimer le VLAN 10');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('ID du VLAN 20')));
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer le VLAN 20' }));
    await answerDialog('Supprimer le VLAN 20');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: '+ VLAN' })));
  });

  it('retirer un besoin : focus sur le besoin suivant, puis sur « + Besoin »', async () => {
    projectWith([10, 20]);
    await openAssistant('192.168.1.0/24');
    await fireEvent.click(screen.getByRole('button', { name: 'Retirer le besoin 1' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Nom du besoin 1')));
    await fireEvent.click(screen.getByRole('button', { name: 'Retirer le besoin 1' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: '+ Besoin' })));
  });

  it('fermer ou appliquer l’assistant : focus sur « Assistant VLSM »', async () => {
    projectWith([10]);
    await openAssistant('192.168.1.0/24');
    await fireEvent.click(screen.getByRole('button', { name: "Fermer l'assistant" }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Assistant VLSM' })));
    await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Appliquer au plan' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Assistant VLSM' })));
  });
});
