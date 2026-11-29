import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { app, closeProject, openProject, upsertVlan } from '../../src/ui/state.svelte';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import { defaultExclusions } from '../../src/generators/cisco-ios/router';
import type { RouterDevice, SwitchDevice } from '../../src/model/types';

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function routerProject() {
  const p = newProject('TP', 'project');
  p.vlans.push(
    { id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.254' },
    { id: 20, name: 'Profs', network: '192.168.20.0/24', gateway: '192.168.20.1' },
  );
  p.devices.push(newRouter('2911'));
  openProject(p);
  render(App);
}

const router = () => app.project!.devices[0] as RouterDevice;

describe('formulaire routeur', () => {
  it('ROAS sur VLAN 10 et 20 puis pool DHCP avec exclusions par défaut', async () => {
    routerProject();
    await fireEvent.click(screen.getByLabelText('Activer le router-on-a-stick'));
    await fireEvent.change(screen.getByLabelText('Interface ROAS'), { target: { value: 'Gi0/1' } });
    const vlans = screen.getByRole('group', { name: 'VLANs du ROAS' });
    await fireEvent.click(within(vlans).getByLabelText('10 – Admin'));
    await fireEvent.click(within(vlans).getByLabelText('20 – Profs'));
    expect(router().roas).toMatchObject({ iface: 'Gi0/1', vlanIds: [10, 20] });

    await fireEvent.change(screen.getByLabelText('VLAN du nouveau pool'), { target: { value: '10' } });
    await fireEvent.click(screen.getByRole('button', { name: '+ Pool DHCP' }));
    const vlan10 = app.project!.vlans[0];
    expect(router().dhcp).toHaveLength(1);
    expect(router().dhcp[0].vlanId).toBe(10);
    expect(router().dhcp[0].excluded).toEqual(defaultExclusions(vlan10));
    expect((screen.getByLabelText("Début de l'exclusion 1 du pool 1") as HTMLInputElement).value).toBe('192.168.10.1');
  });

  it("ne propose que les interfaces du modèle choisi", async () => {
    routerProject();
    await fireEvent.change(screen.getByLabelText('Modèle'), { target: { value: '4321' } });
    expect(router().model).toBe('4321');
    await fireEvent.click(screen.getByRole('button', { name: '+ Interface' }));
    const select = screen.getByLabelText("Nom de l'interface 1") as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(['Gi0/0/0', 'Gi0/0/1']);
  });

  it("garde une interface absente du nouveau modèle et l'alerte s'affiche", async () => {
    routerProject();
    await fireEvent.click(screen.getByRole('button', { name: '+ Interface' }));
    await fireEvent.change(screen.getByLabelText("Nom de l'interface 1"), { target: { value: 'Gi0/2' } });
    await fireEvent.change(screen.getByLabelText('Modèle'), { target: { value: '4321' } });
    expect(router().interfaces[0].iface).toBe('Gi0/2');
    expect(screen.getByText(/l'interface « Gi0\/2 » n'existe pas sur ce modèle/)).toBeTruthy();
  });

  it('affiche une alerte de validation sous le champ en erreur', async () => {
    routerProject();
    await fireEvent.click(screen.getByRole('button', { name: '+ Interface' }));
    await fireEvent.input(screen.getByLabelText("Adresse IP/CIDR de l'interface 1"), { target: { value: '300.1.1.1/24' } });
    expect(screen.getByText(/est illisible/)).toBeTruthy();
  });

  it('relie une interface à un autre équipement via le LinkPicker', async () => {
    routerProject();
    const sw = newSwitch();
    app.project!.devices.push(sw);
    await fireEvent.click(screen.getByRole('button', { name: '+ Interface' }));
    await fireEvent.change(screen.getByLabelText("Équipement relié à l'interface 1"), { target: { value: sw.id } });
    await fireEvent.change(screen.getByLabelText("Interface reliée à l'interface 1"), { target: { value: 'Gi0/1' } });
    expect(router().interfaces[0].link).toEqual({ deviceId: sw.id, iface: 'Gi0/1' });
    await fireEvent.change(screen.getByLabelText("Équipement relié à l'interface 1"), { target: { value: '' } });
    expect(router().interfaces[0].link).toBeUndefined();
  });
});

describe('formulaire switch', () => {
  it('signale en ligne une spec de ports illisible', async () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24' });
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: "+ Ports d'accès" }));
    await fireEvent.input(screen.getByLabelText("Ports d'accès 1"), { target: { value: 'Fa0/abc' } });
    expect(screen.getByText('Saisie illisible : écris par exemple Fa0/1-10 ou Fa0/5.')).toBeTruthy();
    expect((app.project!.devices[0] as SwitchDevice).access[0].vlanId).toBe(10);
  });

  it('mot de passe masqué avec bouton Afficher', async () => {
    const p = newProject('TP', 'project');
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    const input = screen.getByLabelText('Mot de passe enable') as HTMLInputElement;
    expect(input.type).toBe('password');
    const toggle = screen.getByRole('button', { name: 'Afficher le mot de passe enable' });
    await fireEvent.click(toggle);
    expect(input.type).toBe('text');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('liste des équipements', () => {
  it('ajoute un routeur et supprime après confirmation', async () => {
    const p = newProject('TP', 'project');
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: '+ Routeur' }));
    expect(app.project!.devices.map((d) => d.hostname)).toEqual(['SW1', 'R1']);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer R1' }));
    expect(confirm).toHaveBeenCalledWith('Supprimer R1 ?');
    expect(app.project!.devices.map((d) => d.hostname)).toEqual(['SW1']);
  });
});

describe('mode équipement seul', () => {
  it('saisit un VLAN dans le formulaire du switch puis passe en projet complet', async () => {
    const p = newProject('Seul', 'single');
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    expect(screen.queryByRole('button', { name: '+ VLAN' })).toBeNull();
    const editor = screen.getByRole('group', { name: 'VLANs' });
    await fireEvent.input(within(editor).getByLabelText('ID du VLAN'), { target: { value: '10' } });
    await fireEvent.input(within(editor).getByLabelText('Nom du VLAN'), { target: { value: 'Admin' } });
    await fireEvent.input(within(editor).getByLabelText('Réseau du VLAN'), { target: { value: '192.168.10.0/24' } });
    await fireEvent.click(within(editor).getByRole('button', { name: 'Ajouter le VLAN' }));
    expect(app.project!.vlans).toEqual([{ id: 10, name: 'Admin', network: '192.168.10.0/24' }]);
    expect((app.project!.devices[0] as SwitchDevice).vlanIds).toEqual([10]);

    await fireEvent.click(screen.getByRole('button', { name: 'Passer en projet complet' }));
    expect(app.project!.mode).toBe('project');
    expect(screen.getByRole('button', { name: '+ VLAN' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Passer en projet complet' })).toBeNull();
  });
});

describe('upsertVlan', () => {
  it('met à jour un VLAN existant ou en ajoute un', () => {
    const p = newProject('TP', 'single');
    upsertVlan(p, { id: 10, name: 'A', network: '10.0.0.0/24' });
    upsertVlan(p, { id: 10, name: 'B', network: '10.0.1.0/24', gateway: '10.0.1.1' });
    upsertVlan(p, { id: 20, name: 'C', network: '' });
    expect(p.vlans).toEqual([
      { id: 10, name: 'B', network: '10.0.1.0/24', gateway: '10.0.1.1' },
      { id: 20, name: 'C', network: '' },
    ]);
  });
});
