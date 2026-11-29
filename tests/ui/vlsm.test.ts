import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { app, applyVlsm, closeProject, openProject } from '../../src/ui/state.svelte';
import { newProject } from '../../src/model/factories';
import { computeVlsm, vlsmTableText } from '../../src/addressing/vlsm';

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
  it('calcule et applique au plan', async () => {
    projectWith([100, 50]);
    await openAssistant('192.168.1.0/24');
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    expect(screen.getByText('192.168.1.0/25')).toBeTruthy();
    expect(screen.getByText('192.168.1.128/26')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Appliquer au plan' }));
    expect(app.project!.vlans.map((v) => [v.network, v.gateway])).toEqual([
      ['192.168.1.0/25', '192.168.1.1'],
      ['192.168.1.128/26', '192.168.1.129'],
    ]);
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
    const rows = computeVlsm('192.168.1.0/24', [{ label: 'V1', hosts: 62, kind: 'vlan', vlanId: 10 }], 'first').rows;
    expect(writeText).toHaveBeenCalledWith(vlsmTableText(rows));
    expect(await screen.findByText('Tableau copié.')).toBeTruthy();
  });

  it('Fermer l’assistant revient à la liste des VLANs', async () => {
    projectWith([10]);
    await openAssistant('192.168.1.0/24');
    await fireEvent.click(screen.getByRole('button', { name: "Fermer l'assistant" }));
    expect(screen.getByRole('button', { name: '+ VLAN' })).toBeTruthy();
  });
});

describe('liste des VLANs', () => {
  it('ajoute, édite, supprime et affiche les alertes', async () => {
    openProject(newProject('TP', 'project'));
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: '+ VLAN' }));
    expect(app.project!.vlans).toHaveLength(1);
    await fireEvent.input(screen.getByLabelText('Nom du VLAN 1'), { target: { value: 'Profs' } });
    expect(app.project!.vlans[0].name).toBe('Profs');
    await fireEvent.input(screen.getByLabelText('Réseau du VLAN 1'), { target: { value: '300.1.1.1/24' } });
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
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
