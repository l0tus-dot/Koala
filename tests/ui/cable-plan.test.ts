import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App.svelte';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import type { Project, RouterDevice } from '../../src/model/types';
import { app, openProject, showConfigs, showPlan } from '../../src/ui/state.svelte';
import { answerDialog } from './dialog-helpers';

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** SW1 en trunk vers R1 (router-on-a-stick), R1 et R2 reliés par une liaison routée. */
function project(ips: [string, string] = ['', '']): Project {
  const p = newProject('TP', 'project');
  p.vlans = [{ id: 10, name: 'A', network: '192.168.10.0/24', gateway: '192.168.10.254', hostsWanted: 20 }];
  const sw = { ...newSwitch(), id: 'sw', hostname: 'SW1', vlanIds: [10] };
  sw.trunks = [{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1, link: { deviceId: 'r1', iface: 'Gi0/0' } }];
  const r1: RouterDevice = { ...newRouter(), id: 'r1', hostname: 'R1',
    roas: { iface: 'Gi0/0', vlanIds: [10], helperAddress: '', link: { deviceId: 'sw', iface: 'Gi0/1' } },
    interfaces: [{ iface: 'Gi0/1', ip: ips[0], description: '', link: { deviceId: 'r2', iface: 'Gi0/2' } }] };
  const r2: RouterDevice = { ...newRouter(), id: 'r2', hostname: 'R2', interfaces: [{ iface: 'Gi0/2', ip: ips[1], description: '' }] };
  p.devices = [sw, r1, r2];
  return p;
}
const ips = () => (app.project!.devices.slice(1) as RouterDevice[]).map((r) => r.interfaces[0].ip);

describe('plan de câblage', () => {
  it('un câble par ligne, même décrit des deux bouts ; cocher compte, et les coches restent au retour', async () => {
    openProject(project());
    render(App);
    showConfigs();
    await tick();
    const rows = () => within(screen.getByRole('table', { name: /Câbles à brancher/ })).getAllByRole('row').slice(1).map((r) => r.textContent!.trim().replace(/\s+/g, ' '));
    expect(rows()).toEqual(['SW1 Gi0/1R1 Gi0/0Router-on-a-stick, VLAN 10', 'R1 Gi0/1R2 Gi0/2Routé, sans adresse']);
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Câble de SW1 Gi0/1 vers R1 Gi0/0 branché' }));
    expect(screen.getByText('1 câble branché sur 2')).toBeTruthy();
    showPlan();
    await tick();
    showConfigs();
    await tick();
    expect((screen.getByRole('checkbox', { name: /SW1 Gi0\/1/ }) as HTMLInputElement).checked).toBe(true);
    // Fichier rouvert sans quitter la page : le projet repart sans coche.
    openProject(project());
    showConfigs();
    await tick();
    expect((screen.getByRole('checkbox', { name: /SW1 Gi0\/1/ }) as HTMLInputElement).checked).toBe(false);
  });

  it('se copie en texte, avec les coches', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
    openProject(project());
    render(App);
    showConfigs();
    await tick();
    await fireEvent.click(screen.getByRole('checkbox', { name: /R2 Gi0\/2/ }));
    await fireEvent.click(screen.getByRole('button', { name: /le plan$/ }));
    expect(writeText).toHaveBeenCalledWith('Plan de câblage : TP\n[ ] SW1 Gi0/1 -> R1 Gi0/0 (Router-on-a-stick, VLAN 10)\n[x] R1 Gi0/1 -> R2 Gi0/2 (Routé, sans adresse)\n');
  });

  it('aucun câble : pas de plan', async () => {
    const p = project();
    p.devices = [newSwitch()];
    openProject(p);
    render(App);
    showConfigs();
    await tick();
    expect(screen.queryByText(/Plan de câblage/)).toBeNull();
  });
});

describe('liaisons de l’assistant VLSM', () => {
  async function link(p: Project, pick = true) {
    openProject(p);
    render(App);
    showPlan();
    await tick();
    await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
    await fireEvent.input(screen.getByLabelText('Réseau de départ'), { target: { value: '10.0.0.0/24' } });
    await fireEvent.click(screen.getByRole('button', { name: '+ Besoin' }));
    await fireEvent.change(screen.getByLabelText('Type du besoin 2'), { target: { value: 'link' } });
    const select = screen.getByLabelText('Câble du besoin 2') as HTMLSelectElement;
    expect([...select.options].map((o) => o.textContent)).toEqual(['aucun', 'R1 Gi0/1 – R2 Gi0/2']);
    if (pick) await fireEvent.change(select, { target: { value: select.options[1].value } });
    else await fireEvent.input(screen.getByLabelText('Hôtes du besoin 2'), { target: { value: '2' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
  }
  const apply = () => fireEvent.click(screen.getByRole('button', { name: 'Appliquer au plan' }));

  it('écrit une adresse à chaque bout du câble choisi, sans question', async () => {
    await link(project());
    expect((screen.getByLabelText('Hôtes du besoin 2') as HTMLInputElement).value).toBe('2');
    await apply();
    expect(ips()).toEqual(['10.0.0.33/30', '10.0.0.34/30']);
    await tick();
    expect(screen.getByText('Plan mis à jour : 1 VLAN, adresses posées sur 1 liaison.')).toBeTruthy();
  });

  it('adresses déjà saisies : rien ne change sans accord', async () => {
    await link(project(['172.16.0.1/30', '10.0.0.34/30']));
    await apply();
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Remplacer une adresse déjà saisie ?');
    expect(dialog.textContent).toContain('Gi0/1 de R1 : 172.16.0.1/30 devient 10.0.0.33/30');
    expect(dialog.textContent).not.toContain('R2');
    await answerDialog('Annuler');
    await tick();
    expect(ips()).toEqual(['172.16.0.1/30', '10.0.0.34/30']);
    expect(app.project!.vlans[0].network).toBe('192.168.10.0/24');
    await apply();
    await answerDialog('Remplacer');
    await vi.waitFor(() => expect(ips()).toEqual(['10.0.0.33/30', '10.0.0.34/30']));
  });

  it('liaison sans câble : signalée, aucune adresse posée', async () => {
    await link(project(), false);
    expect(screen.getByText(/Une liaison n'a pas de câble/)).toBeTruthy();
    await apply();
    expect(ips()).toEqual(['', '']);
  });

  it('même câble dans deux besoins : refusé', async () => {
    await link(project());
    await fireEvent.click(screen.getByRole('button', { name: '+ Besoin' }));
    await fireEvent.change(screen.getByLabelText('Type du besoin 3'), { target: { value: 'link' } });
    const s = screen.getByLabelText('Câble du besoin 3') as HTMLSelectElement;
    await fireEvent.change(s, { target: { value: s.options[1].value } });
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    expect(screen.getByRole('alert').textContent).toBe('Le câble R1 Gi0/1 – R2 Gi0/2 apparaît dans plusieurs besoins.');
    expect((screen.getByRole('button', { name: 'Appliquer au plan' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
