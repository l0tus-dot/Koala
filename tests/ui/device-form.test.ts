import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { answerDialog } from './dialog-helpers';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { choose, openTab, pickModel, startAt } from './tab';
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
  startAt('interfaces');
  render(App);
}

const router = () => app.project!.devices[0] as RouterDevice;

describe('formulaire routeur', () => {
  it('ROAS sur VLAN 10 et 20 puis pool DHCP avec exclusions par défaut', async () => {
    routerProject();
    await openTab('roas');
    await fireEvent.click(screen.getByLabelText('Activer le router-on-a-stick'));
    const from = router().roas!.iface;
    router().aclBindings = [{ aclId: 'a', iface: `${from}.10`, direction: 'in' }];
    await fireEvent.change(screen.getByLabelText('Interface ROAS'), { target: { value: 'Gi0/1' } });
    expect(from).not.toBe('Gi0/1');
    expect(router().aclBindings![0].iface).toBe('Gi0/1.10');
    const vlans = screen.getByRole('group', { name: 'VLANs du ROAS' });
    await fireEvent.click(within(vlans).getByLabelText('10 – Admin'));
    await fireEvent.click(within(vlans).getByLabelText('20 – Profs'));
    expect(router().roas).toMatchObject({ iface: 'Gi0/1', vlanIds: [10, 20] });
await openTab('dhcp');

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
    await pickModel('4321');
    expect(router().model).toBe('4321');
    await fireEvent.click(screen.getByRole('button', { name: '+ Interface' }));
    const select = screen.getByLabelText('Interface 1') as HTMLSelectElement;
    expect([...select.options].map((o) => o.value)).toEqual(['Gi0/0/0', 'Gi0/0/1']);
  });

  it("garde une interface absente du nouveau modèle et l'alerte s'affiche", async () => {
    routerProject();
    await fireEvent.click(screen.getByRole('button', { name: '+ Interface' }));
    await fireEvent.change(screen.getByLabelText('Interface 1'), { target: { value: 'Gi0/2' } });
    await pickModel('4321');
    expect(router().interfaces[0].iface).toBe('Gi0/2');
    expect(screen.getByText(/l'interface « Gi0\/2 » n'existe pas sur ce modèle/i)).toBeTruthy();
  });

  it('affiche une alerte de validation sous le champ en erreur', async () => {
    routerProject();
    await fireEvent.click(screen.getByRole('button', { name: '+ Interface' }));
    await fireEvent.input(screen.getByLabelText("IP/CIDR de l'interface 1"), { target: { value: '300.1.1.1/24' } });
    await fireEvent.focusOut(screen.getByLabelText("IP/CIDR de l'interface 1"));
    const msg = screen.getByText(/est illisible/);
    const input = screen.getByLabelText("IP/CIDR de l'interface 1");
    expect(msg.closest('[id]')!.id).toBe(input.getAttribute('aria-describedby'));
    expect(within(screen.getByRole('region', { name: /^R1/ })).queryAllByRole('alert')).toEqual([]);
  });

  it('relier depuis le formulaire : aucun port d’office, rien d’écrit avant de le choisir, l’ancien câble reste si l’on abandonne', async () => {
    routerProject();
    const [sw, sw2] = [newSwitch(), newSwitch()];
    sw.hostname = 'SW1';
    sw2.hostname = 'SW2';
    app.project!.devices.push(sw, sw2);
    await fireEvent.click(screen.getByRole('button', { name: '+ Interface' }));
    const device = () => screen.getByLabelText<HTMLSelectElement>("Équipement relié à l'interface 1");
    const port = () => screen.getByLabelText<HTMLSelectElement>("Interface reliée à l'interface 1");
    const abandon = [
      () => fireEvent.keyDown(port(), { key: 'Escape' }),
      () => fireEvent.change(device(), { target: { value: router().interfaces[0].link?.deviceId ?? '' } }),
    ];
    for (const linked of [false, true]) {
      if (linked) {
        await fireEvent.change(device(), { target: { value: sw.id } });
        await fireEvent.change(port(), { target: { value: 'Gi0/1' } });
      }
      const before = JSON.stringify(app.project);
      for (const leave of abandon) {
        await fireEvent.change(device(), { target: { value: sw2.id } });
        expect(device().value).toBe(sw2.id);
        expect(port().value).toBe('');
        expect(screen.getByText(/^Pas encore enregistré : choisis le port de SW2\./).textContent!.includes('Le câble vers SW1 reste en place')).toBe(linked);
        expect(JSON.stringify(app.project)).toBe(before);
        await leave();
        expect(device().value).toBe(linked ? sw.id : '');
        expect(JSON.stringify(app.project)).toBe(before);
      }
    }
    await fireEvent.change(device(), { target: { value: sw2.id } });
    await fireEvent.change(port(), { target: { value: 'Fa0/3' } });
    expect(router().interfaces[0].link).toEqual({ deviceId: sw2.id, iface: 'Fa0/3' });
    expect(JSON.stringify(app.project!.devices[1])).not.toContain('"link"');
    expect(screen.getByText(/^Écrit des deux côtés/)).toBeTruthy();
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
    expect('link' in router().interfaces[0]).toBe(false);
  });
});

describe('formulaire switch', () => {
  it('signale en ligne une spec de ports illisible', async () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24' });
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    await openTab('access');
    await fireEvent.click(screen.getByRole('button', { name: "+ Ports d'accès" }));
    await fireEvent.input(screen.getByLabelText("Ports d'accès 1"), { target: { value: 'Fa0/abc' } });
    await fireEvent.focusOut(screen.getByLabelText("Ports d'accès 1"));
    await tick();
    expect(screen.getByText('Saisie illisible : écris par exemple Fa0/1-10 ou Fa0/5.')).toBeTruthy();
    expect((app.project!.devices[0] as SwitchDevice).access[0].vlanId).toBe(10);
  });

  it('mot de passe masqué avec bouton Afficher', async () => {
    const p = newProject('TP', 'project');
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    await openTab('passwords');
    const input = screen.getByLabelText('Mot de passe enable') as HTMLInputElement;
    expect(input.type).toBe('password');
    const toggle = screen.getByRole('button', { name: 'Afficher le mot de passe enable' });
    await fireEvent.click(toggle);
    expect(input.type).toBe('text');
    // Le nom suit le texte affiché (WCAG 2.5.3).
    expect(toggle.getAttribute('aria-label')).toBe('Masquer le mot de passe enable');
    expect(toggle.textContent).toBe('Masquer');
  });
});

describe('section Mots de passe', () => {
  it("sans « ? » sur enable et chiffrement ; l'interrupteur masque les champs", async () => {
    const p = newProject('TP', 'project');
    p.devices.push(newSwitch());
    openProject(p);
    startAt('passwords');
    render(App);
    expect(screen.queryByRole('button', { name: 'Aide : Mot de passe enable' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Aide : Chiffrer les mots de passe/ })).toBeNull();
    let toggle = screen.getByLabelText('Activer les mots de passe') as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    await fireEvent.click(toggle);
    expect(app.project!.devices[0].security.passwordsEnabled).toBe(false);
    expect(screen.queryByLabelText('Mot de passe enable')).toBeNull();
    expect(screen.queryByLabelText('Mot de passe console')).toBeNull();
    expect(screen.queryByLabelText(/^Chiffrer les mots de passe/)).toBeNull();
    expect(screen.queryByLabelText(/^Mot de passe VTY/)).toBeNull();
    await openTab('ssh');
    expect(screen.getByLabelText('Activer SSH (remplace le mot de passe VTY)')).toBeTruthy();
    await openTab('passwords');
    toggle = screen.getByLabelText('Activer les mots de passe') as HTMLInputElement;
    await fireEvent.click(toggle);
    // Case à cocher : aria-expanded n'y est pas autorisé par ARIA, l'état coché suffit.
    expect(toggle.hasAttribute('aria-expanded')).toBe(false);
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)).toBeTruthy();
    expect(screen.getByLabelText('Mot de passe enable')).toBeTruthy();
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
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer R1' }));
    expect(within(screen.getByRole('dialog')).getByRole('heading').textContent).toBe('Supprimer R1 ?');
    await answerDialog('Supprimer R1');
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
    await openTab('vlans');
    const editor = screen.getByRole('group', { name: 'VLANs' });
    await fireEvent.input(within(editor).getByLabelText('ID du VLAN'), { target: { value: '10' } });
    await fireEvent.input(within(editor).getByLabelText('Nom du VLAN'), { target: { value: 'Admin' } });
    await fireEvent.input(within(editor).getByLabelText('Réseau du VLAN'), { target: { value: '192.168.10.0/24' } });
    await fireEvent.input(within(editor).getByLabelText('ID du VLAN'), { target: { value: '1002' } });
    await fireEvent.click(within(editor).getByRole('button', { name: 'Ajouter le VLAN' }));
    expect(within(editor).getByText('Numéro de VLAN entre 1 et 4094, hors 1002 à 1005.')).toBeTruthy();
    expect(app.project!.vlans).toEqual([]);
    await fireEvent.input(within(editor).getByLabelText('ID du VLAN'), { target: { value: '10' } });
    await fireEvent.click(within(editor).getByRole('button', { name: 'Ajouter le VLAN' }));
    expect(app.project!.vlans).toEqual([{ id: 10, name: 'Admin', network: '192.168.10.0/24' }]);
    expect((app.project!.devices[0] as SwitchDevice).vlanIds).toEqual([10]);

    await fireEvent.click(screen.getByRole('button', { name: 'Passer en projet complet' }));
    expect(app.project!.mode).toBe('project');
    await fireEvent.click(screen.getByRole('button', { name: /^Plan d'adressage/ }));
    expect(screen.getByRole('button', { name: '+ VLAN' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Passer en projet complet' })).toBeNull();
  });
});

describe('mode équipement seul : plan dans l’éditeur de VLAN (M8)', () => {
  function single(kind: 'switch' | 'router') {
    const p = newProject('Seul', 'single');
    p.vlans.push(
      { id: 10, name: 'A', network: '192.168.10.0/24' },
      { id: 20, name: 'B', network: '192.168.10.0/25' },
      { id: 30, name: 'C', network: 'abc' },
    );
    p.devices.push(kind === 'switch' ? newSwitch() : newRouter('2911'));
    openProject(p);
    render(App);
  }

  it('liste les VLAN du plan avec leurs alertes et permet de les supprimer', async () => {
    single('switch');
    await openTab('vlans');
    const editor = screen.getByRole('group', { name: 'VLANs' });
    expect(within(editor).getByText(/se chevauchent/)).toBeTruthy();
    expect(within(editor).getByText(/« abc » est illisible/)).toBeTruthy();
    const msg = within(editor).getByText(/« abc » est illisible/);
    const del = within(editor).getByRole('button', { name: 'Supprimer le VLAN 30' });
    expect(msg.closest('[id]')!.id).toBe(del.getAttribute('aria-describedby'));
    await fireEvent.click(del);
    // Même confirmation qu'au plan d'adressage : rien n'est supprimé avant la réponse.
    expect(within(screen.getByRole('dialog')).getByRole('heading').textContent).toMatch(/^Supprimer le VLAN 30/);
    expect(app.project!.vlans.map((v) => v.id)).toEqual([10, 20, 30]);
    await answerDialog('Supprimer le VLAN 30');
    expect(app.project!.vlans.map((v) => v.id)).toEqual([10, 20]);
    expect(within(editor).queryByText(/« abc » est illisible/)).toBeNull();
  });

  it('aussi dans l’éditeur du ROAS d’un routeur seul', async () => {
    single('router');
    await openTab('roas');
    await fireEvent.click(screen.getByLabelText('Activer le router-on-a-stick'));
    const editor = screen.getByRole('group', { name: 'Ajouter un VLAN au ROAS' });
    expect(within(editor).getByText(/se chevauchent/)).toBeTruthy();
    await fireEvent.click(within(editor).getByRole('button', { name: 'Supprimer le VLAN 20' }));
    await answerDialog('Supprimer le VLAN 20');
    expect(app.project!.vlans.map((v) => v.id)).toEqual([10, 30]);
  });

  it('supprimer un VLAN le retire aussi du switch', async () => {
    single('switch');
    (app.project!.devices[0] as SwitchDevice).vlanIds = [10, 20];
    await tick();
    await openTab('vlans');
    const editor = screen.getByRole('group', { name: 'VLANs' });
    await fireEvent.click(within(editor).getByRole('button', { name: 'Supprimer le VLAN 20' }));
    await answerDialog('Supprimer le VLAN 20');
    expect((app.project!.devices[0] as SwitchDevice).vlanIds).toEqual([10]);
  });

  it('supprimer un VLAN le retire du ROAS, natif compris', async () => {
    single('router');
    const r = app.project!.devices[0] as RouterDevice;
    r.roas = { iface: 'Gi0/0', vlanIds: [10, 20], nativeVlan: 20, helperAddress: '' };
    await tick();
    await openTab('roas');
    const editor = screen.getByRole('group', { name: 'Ajouter un VLAN au ROAS' });
    await fireEvent.click(within(editor).getByRole('button', { name: 'Supprimer le VLAN 20' }));
    await answerDialog('Supprimer le VLAN 20');
    expect(r.roas.vlanIds).toEqual([10]);
    expect('nativeVlan' in r.roas).toBe(false);
  });

  it('routeur seul sans ROAS : les VLAN du plan et leurs alertes restent visibles', async () => {
    single('router');
    await openTab('vlans');
    const plan = screen.getByRole('group', { name: 'VLANs du plan' });
    expect(within(plan).getByText(/se chevauchent/)).toBeTruthy();
    await fireEvent.click(within(plan).getByRole('button', { name: 'Supprimer le VLAN 30' }));
    await answerDialog('Supprimer le VLAN 30');
    expect(app.project!.vlans.map((v) => v.id)).toEqual([10, 20]);
    await openTab('roas');
    await fireEvent.click(screen.getByLabelText('Activer le router-on-a-stick'));
    expect(screen.queryByRole('group', { name: 'VLANs du plan' })).toBeNull();
  });
});

function switchProject(mode: 'project' | 'single' = 'project') {
  const p = newProject('TP', mode);
  p.vlans.push(
    { id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.254' },
    { id: 20, name: 'Profs', network: '192.168.20.0/24', gateway: '192.168.20.1' },
  );
  const s = newSwitch();
  s.vlanIds = [10, 20];
  p.devices.push(s);
  openProject(p);
  render(App);
}
const sw = () => app.project!.devices[0] as SwitchDevice;

describe('corrections de la revue', () => {
  it('trunk : ajout, VLANs autorisés, VLAN natif invalide refusé, retrait', async () => {
    switchProject();
    await openTab('trunks');
    await fireEvent.click(screen.getByRole('button', { name: '+ Trunk' }));
    expect(sw().trunks[0]).toMatchObject({ iface: 'Gi0/1', allowedVlans: [10, 20], nativeVlan: 1 });
    expect(document.activeElement).toBe(screen.getByLabelText('Interface du trunk 1'));
    const allowed = screen.getByRole('group', { name: 'VLANs autorisés sur le trunk 1' });
    await fireEvent.click(within(allowed).getByLabelText('10 – Admin'));
    expect(sw().trunks[0].allowedVlans).toEqual([20]);
    const native = screen.getByLabelText('VLAN natif du trunk 1');
    await fireEvent.input(native, { target: { value: '' } });
    expect(screen.getByText('Numéro de VLAN entre 1 et 4094, hors 1002 à 1005.')).toBeTruthy();
    await fireEvent.input(native, { target: { value: '5000' } });
    expect(sw().trunks[0].nativeVlan).toBe(1);
    await fireEvent.input(native, { target: { value: '1003' } });
    expect(sw().trunks[0].nativeVlan).toBe(1);
    expect(native.getAttribute('aria-invalid')).toBe('true');
    await fireEvent.input(native, { target: { value: '99' } });
    expect(sw().trunks[0].nativeVlan).toBe(99);
    expect(screen.queryByText('Numéro de VLAN entre 1 et 4094, hors 1002 à 1005.')).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Retirer le trunk 1' }));
    expect(sw().trunks).toEqual([]);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '+ Trunk' }));
  });

  it('retirer une ligne du milieu garde les bonnes données et place le focus', async () => {
    switchProject();
    await openTab('access');
    for (let i = 0; i < 3; i++) await fireEvent.click(screen.getByRole('button', { name: "+ Ports d'accès" }));
    for (const [i, v] of ['Fa0/1', 'Fa0/2', 'Fa0/3'].entries()) {
      await fireEvent.input(screen.getByLabelText(`Ports d'accès ${i + 1}`), { target: { value: v } });
    }
    await fireEvent.click(screen.getByRole('button', { name: "Retirer les ports d'accès 2" }));
    expect(sw().access.map((a) => a.ports)).toEqual(['Fa0/1', 'Fa0/3']);
    const second = screen.getByLabelText("Ports d'accès 2") as HTMLInputElement;
    expect(second.value).toBe('Fa0/3');
    expect(document.activeElement).toBe(second);
  });

  it('parking : un numéro hors plage est refusé', async () => {
    switchProject();
    await openTab('park');
    await fireEvent.click(screen.getByLabelText('Ranger les ports inutilisés dans un VLAN et les éteindre'));
    await fireEvent.input(screen.getByLabelText('VLAN des ports inutilisés'), { target: { value: '0' } });
    expect(sw().parkUnused!.vlanId).toBe(999);
    expect(screen.getByText('Numéro de VLAN entre 1 et 4094, hors 1002 à 1005.')).toBeTruthy();
  });

  it("mode équipement seul : pas d'ajout d'équipement, rétabli en projet complet", async () => {
    switchProject('single');
    expect(screen.queryByRole('button', { name: '+ Switch' })).toBeNull();
    expect(screen.queryByRole('button', { name: '+ Routeur' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Passer en projet complet' }));
    expect(screen.getByRole('button', { name: '+ Routeur' })).toBeTruthy();
  });

  it("après suppression, le focus va sur l'équipement sélectionné, sinon sur « + Switch »", async () => {
    switchProject();
    await fireEvent.click(screen.getByRole('button', { name: '+ Routeur' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer R1' }));
    await answerDialog('Supprimer R1');
    await tick();
    expect(document.activeElement?.textContent).toContain('SW1');
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer SW1' }));
    await answerDialog('Supprimer SW1');
    await tick();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '+ Switch' }));
  });

  it('mode équipement seul : VLAN saisi dans le ROAS ajouté au plan et coché', async () => {
    const p = newProject('Seul', 'single');
    p.devices.push(newRouter('2911'));
    openProject(p);
    startAt('interfaces');
    render(App);
    await openTab('roas');
    await fireEvent.click(screen.getByLabelText('Activer le router-on-a-stick'));
    const editor = screen.getByRole('group', { name: 'Ajouter un VLAN au ROAS' });
    await fireEvent.input(within(editor).getByLabelText('ID du VLAN'), { target: { value: '30' } });
    await fireEvent.input(within(editor).getByLabelText('Réseau du VLAN'), { target: { value: '10.0.30.0/24' } });
    await fireEvent.input(within(editor).getByLabelText('Passerelle du VLAN'), { target: { value: '10.0.30.1' } });
    await fireEvent.click(within(editor).getByRole('button', { name: 'Ajouter le VLAN' }));
    expect(app.project!.vlans).toEqual([{ id: 30, name: '', network: '10.0.30.0/24', gateway: '10.0.30.1' }]);
    expect(router().roas!.vlanIds).toEqual([30]);
    // Mise à jour : seuls les champs remplis remplacent l'existant.
    await fireEvent.input(within(editor).getByLabelText('ID du VLAN'), { target: { value: '30' } });
    await fireEvent.input(within(editor).getByLabelText('Nom du VLAN'), { target: { value: 'Wifi' } });
    await fireEvent.click(within(editor).getByRole('button', { name: 'Ajouter le VLAN' }));
    expect(app.project!.vlans).toEqual([{ id: 30, name: 'Wifi', network: '10.0.30.0/24', gateway: '10.0.30.1' }]);
  });

  it('nouveau pool : VLAN par défaut = premier VLAN du ROAS sans pool', async () => {
    routerProject();
    await openTab('roas');
    await fireEvent.click(screen.getByLabelText('Activer le router-on-a-stick'));
    await fireEvent.click(within(screen.getByRole('group', { name: 'VLANs du ROAS' })).getByLabelText('20 – Profs'));
    await openTab('dhcp');
    expect((screen.getByLabelText('VLAN du nouveau pool') as HTMLSelectElement).value).toBe('20');
    await fireEvent.click(screen.getByRole('button', { name: '+ Pool DHCP' }));
    expect(router().dhcp.map((d) => d.vlanId)).toEqual([20]);
    expect((screen.getByLabelText('VLAN du nouveau pool') as HTMLSelectElement).value).toBe('10');
  });

  it('ROAS : décocher le VLAN natif le retire comme natif', async () => {
    routerProject();
    await openTab('roas');
    await fireEvent.click(screen.getByLabelText('Activer le router-on-a-stick'));
    const vlans = screen.getByRole('group', { name: 'VLANs du ROAS' });
    await fireEvent.click(within(vlans).getByLabelText('10 – Admin'));
    await fireEvent.change(screen.getByLabelText('VLAN natif du ROAS'), { target: { value: '10' } });
    expect(router().roas!.nativeVlan).toBe(10);
    await fireEvent.click(within(vlans).getByLabelText('10 – Admin'));
    expect('nativeVlan' in router().roas!).toBe(false);
  });

  it('ROAS : un natif non coché (fichier) reste visible dans la liste (C2)', async () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.254' });
    const r = newRouter('2911');
    r.roas = { iface: 'Gi0/0', vlanIds: [10], nativeVlan: 99, helperAddress: '' };
    p.devices.push(r);
    openProject(p);
    startAt('interfaces');
    render(App);
    await openTab('roas');
    const select = screen.getByLabelText('VLAN natif du ROAS') as HTMLSelectElement;
    expect(select.value).toBe('99');
    expect(select.selectedOptions[0].textContent).toContain('99');
  });

  it('ROAS : natif illisible montré même si la liste cochée contient aussi un numéro illisible (R4)', async () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.254' });
    const r = newRouter('2911');
    r.roas = { iface: 'Gi0/0', vlanIds: [10, NaN], nativeVlan: NaN, helperAddress: '' };
    p.devices.push(r);
    openProject(p);
    startAt('interfaces');
    render(App);
    await openTab('roas');
    const select = screen.getByLabelText('VLAN natif du ROAS') as HTMLSelectElement;
    expect(select.selectedOptions[0].textContent).toBe('numéro illisible');
  });
});

describe('finitions du plan et des champs VLAN', () => {
  function planProject() {
    const p = newProject('TP', 'project');
    p.vlans.push(
      { id: 10, name: 'A', network: '192.168.10.0/24' },
      { id: 20, name: 'B', network: 'abc' },
      { id: 30, name: 'C', network: '192.168.30.0/24' },
    );
    openProject(p);
    render(App);
  }

  it('plan : le nom du champ ID ne change pas pendant la frappe, seulement à la sortie du champ', async () => {
    planProject();
    const input = screen.getByLabelText('ID du VLAN 10') as HTMLInputElement;
    await fireEvent.focusIn(input);
    await fireEvent.input(input, { target: { value: '1' } });
    await fireEvent.input(input, { target: { value: '15' } });
    expect(app.project!.vlans[0].id).toBe(15);
    expect(screen.getByLabelText('ID du VLAN 10')).toBe(input);
    // Les autres champs de la ligne et le bouton suivent le numéro.
    expect(screen.getByLabelText('Nom du VLAN 15')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Supprimer le VLAN 15' })).toBeTruthy();
    await fireEvent.focusOut(input);
    await tick();
    expect(screen.getByLabelText('ID du VLAN 15')).toBe(input);
  });

  it("VlanIdInput : une valeur changée de l'extérieur efface l'erreur et s'affiche", async () => {
    planProject();
    const input = screen.getByLabelText('ID du VLAN 10') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: '9999' } });
    expect(screen.getByText('Numéro de VLAN entre 1 et 4094, hors 1002 à 1005.')).toBeTruthy();
    app.project!.vlans[0].id = 40;
    await tick();
    expect(screen.queryByText('Numéro de VLAN entre 1 et 4094, hors 1002 à 1005.')).toBeNull();
    expect(input.value).toBe('40');
    expect(input.getAttribute('aria-invalid')).toBe('false');
  });

  it('plan : alertes statiques reliées aux champs, suppression au milieu correcte', async () => {
    planProject();
    const network = screen.getByLabelText('Réseau du VLAN 20');
    const msg = screen.getByText(/abc/);
    expect(msg.closest('[id]')!.id).toBe(network.getAttribute('aria-describedby'));
    expect(screen.queryAllByRole('alert')).toEqual([]);
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer le VLAN 20' }));
    await answerDialog('Supprimer le VLAN 20');
    expect(app.project!.vlans.map((v) => v.name)).toEqual(['A', 'C']);
    expect((screen.getByLabelText('Nom du VLAN 30') as HTMLInputElement).value).toBe('C');
    // L'alerte de l'ancienne ligne 2 (« abc ») ne reste pas sur celle qui prend sa place.
    expect(screen.queryByText(/abc/)).toBeNull();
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

describe('relecture : erreurs locales à la sortie du champ', () => {
  const PORTS_ERR = 'Saisie illisible : écris par exemple Fa0/1-10 ou Fa0/5.';
  const VLAN_ERR = 'Numéro de VLAN entre 1 et 4094, hors 1002 à 1005.';

  it("ports d'accès : rien pendant la frappe, erreur à la sortie du champ, retirée dès que la saisie est valide", async () => {
    switchProject();
    await openTab('access');
    await fireEvent.click(screen.getByRole('button', { name: "+ Ports d'accès" }));
    const input = screen.getByLabelText("Ports d'accès 1");
    await fireEvent.focusIn(input);
    await fireEvent.input(input, { target: { value: 'Fa0/abc' } });
    expect(screen.queryByText(PORTS_ERR)).toBeNull();
    expect(input.getAttribute('aria-invalid')).toBe('false');
    await fireEvent.focusOut(input);
    await tick();
    expect(screen.getByText(PORTS_ERR)).toBeTruthy();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    // Erreur déjà affichée : elle reste pendant la frappe tant que la saisie est fausse, puis disparaît tout de suite.
    await fireEvent.focusIn(input);
    await fireEvent.input(input, { target: { value: 'Fa0/ab' } });
    expect(screen.getByText(PORTS_ERR)).toBeTruthy();
    await fireEvent.input(input, { target: { value: 'Fa0/1' } });
    expect(screen.queryByText(PORTS_ERR)).toBeNull();
  });

  it('numéro de VLAN : rien pendant la frappe, erreur à la sortie du champ, retirée dès que la saisie est valide', async () => {
    switchProject();
    await openTab('trunks');
    await fireEvent.click(screen.getByRole('button', { name: '+ Trunk' }));
    const native = screen.getByLabelText('VLAN natif du trunk 1');
    await fireEvent.focusIn(native);
    await fireEvent.input(native, { target: { value: '5000' } });
    expect(screen.queryByText(VLAN_ERR)).toBeNull();
    expect(native.getAttribute('aria-invalid')).toBe('false');
    expect(sw().trunks[0].nativeVlan).toBe(1);
    await fireEvent.focusOut(native);
    await tick();
    expect(screen.getByText(VLAN_ERR)).toBeTruthy();
    expect(native.getAttribute('aria-invalid')).toBe('true');
    await fireEvent.focusIn(native);
    await fireEvent.input(native, { target: { value: '500' } });
    expect(screen.queryByText(VLAN_ERR)).toBeNull();
    expect(sw().trunks[0].nativeVlan).toBe(500);
  });
});
