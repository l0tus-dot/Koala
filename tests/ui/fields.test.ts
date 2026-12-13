import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { openTab, startAt } from './tab';
import { renderedSections } from '../../src/ui/devices';
import { alerts, app, closeProject, fieldEdit, openProject } from '../../src/ui/state.svelte';
import { HELP } from '../../src/ui/help';
import { newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { RouterDevice, SwitchDevice } from '../../src/model/types';

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Switch avec une adresse d'administration vide. */
function mgmtSwitch() {
  const p = newProject('TP', 'project');
  p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24' });
  const sw = newSwitch() as SwitchDevice;
  sw.vlanIds = [10];
  sw.mgmt = { vlanId: 10, ip: '', defaultGateway: '' };
  p.devices.push(sw);
  openProject(p);
  startAt('mgmt');
  render(App);
  return screen.getByLabelText('Adresse IP/CIDR') as HTMLInputElement;
}
const illisible = () => screen.queryByText(/adresse d'administration « .* » est illisible/i);

describe('erreur d’un champ affichée à sa sortie (point 1)', () => {
  it('pas d’erreur pendant la frappe, elle apparaît quand on quitte le champ', async () => {
    vi.useFakeTimers();
    const input = mgmtSwitch();
    input.focus();
    await fireEvent.input(input, { target: { value: '192.168.10' } });
    await vi.advanceTimersByTimeAsync(500);
    // Le calcul est fait (compteur global à jour), mais rien sous le champ tant qu'on y tape.
    expect(alerts().some((a) => a.field === 'mgmt.ip' && a.code === 'ip-invalid')).toBe(true);
    expect(illisible()).toBeNull();
    await fireEvent.focusOut(input);
    await tick();
    expect(illisible()).toBeTruthy();
  });

  it('quitter le champ ne modifie aucun état pendant l’événement (champ retiré de la page par Svelte)', async () => {
    const input = mgmtSwitch();
    input.focus();
    await fireEvent.input(input, { target: { value: '192.168.10' } });
    // focusout survient aussi pendant la destruction d'un champ : l'état ne doit changer qu'après.
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(fieldEdit.known).not.toBeNull();
    await Promise.resolve();
    expect(fieldEdit.known).toBeNull();
  });

  it('l’erreur déjà affichée disparaît dès que la saisie redevient valide, sans quitter le champ', async () => {
    vi.useFakeTimers();
    const input = mgmtSwitch();
    await fireEvent.input(input, { target: { value: 'x' } });
    await fireEvent.focusOut(input);
    expect(illisible()).toBeTruthy();
    input.focus();
    await fireEvent.input(input, { target: { value: '192.168.10.2/24' } });
    await vi.advanceTimersByTimeAsync(200);
    expect(illisible()).toBeNull();
  });
});

describe('alertes sous un champ sans le nom de l’équipement (point 7)', () => {
  it('« SW1 : » est retiré sous le champ, gardé dans la liste globale', async () => {
    const input = mgmtSwitch();
    await fireEvent.input(input, { target: { value: 'x' } });
    await fireEvent.focusOut(input);
    const under = document.getElementById(input.getAttribute('aria-describedby')!)!;
    expect(under.textContent).toMatch(/^L'adresse d'administration « x » est illisible/);
    expect(under.textContent).not.toContain('SW1 :');
    await fireEvent.click(screen.getByRole('button', { name: 'Afficher les alertes' }));
    const list = screen.getByRole('list', { name: 'Liste des alertes' });
    expect(within(list).getByText(/SW1 : l'adresse d'administration « x »/)).toBeTruthy();
  });
});

describe('mots de passe (points 6 et 10)', () => {
  function router() {
    const p = newProject('TP', 'project');
    p.devices.push(newRouter());
    openProject(p);
    render(App);
  }

  it('le libellé VTY est court, la précision est dans l’aide', async () => {
    router();
    await openTab('passwords');
    expect(screen.getByLabelText('Mot de passe VTY')).toBeTruthy();
    expect(screen.queryByText(/VTY \(accès à distance\)/)).toBeNull();
    expect(HELP.vtyPassword).toMatch(/accès à distance/);
  });

  it('le nom du bouton Afficher/Masquer suit le texte affiché', async () => {
    router();
    await openTab('passwords');
    const button = screen.getByRole('button', { name: 'Afficher le mot de passe enable' });
    expect(button.textContent).toBe('Afficher');
    expect(button.hasAttribute('aria-pressed')).toBe(false);
    await fireEvent.click(button);
    expect(button.textContent).toBe('Masquer');
    expect(button.getAttribute('aria-label')).toBe('Masquer le mot de passe enable');
    expect((screen.getByLabelText('Mot de passe enable') as HTMLInputElement).type).toBe('text');
  });

  it('mots de passe et champs techniques : ni correcteur ni majuscule automatique', async () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'A', network: '192.168.10.0/24' });
    const r = newRouter() as RouterDevice;
    r.interfaces.push({ iface: 'Gi0/0', ip: '', description: '' });
    r.staticRoutes.push({ network: '', nextHop: '' });
    r.roas = { iface: 'Gi0/1', vlanIds: [10], helperAddress: '' };
    r.security.ssh.enabled = true;
    const sw = newSwitch('3560-24PS') as SwitchDevice;
    sw.l3 = newSwitchL3();
    sw.mgmt = { vlanId: 10, ip: '', defaultGateway: '' };
    p.devices.push(r, sw);
    openProject(p);
    render(App);
    let seen = 0;
    const check = () => {
      const fields = [...document.querySelectorAll<HTMLInputElement>('.device-form input[type="text"], .device-form input[type="password"]')];
      seen += fields.length;
      // Textes libres (bannière, description, remarque) : le correcteur reste utile.
      const free = /Bannière|Description|description|Remarque|remarque/;
      for (const f of fields) {
        const name = f.getAttribute('aria-label') ?? document.querySelector(`label[for="${f.id}"]`)?.textContent ?? f.id;
        if (free.test(name)) continue;
        expect([name, f.getAttribute('spellcheck')]).toEqual([name, 'false']);
        expect([name, f.getAttribute('autocapitalize')]).toEqual([name, 'off']);
      }
    };
    for (const d of p.devices) {
      app.selectedDeviceId = d.id;
      await tick();
      for (const key of renderedSections(d, p)) {
        await openTab(key);
        check();
      }
    }
    expect(seen).toBeGreaterThan(20);
  });
});

describe('consignes visibles, texte grisé réservé aux exemples (point 14)', () => {
  it('aucun texte grisé ne donne de consigne', () => {
    const dir = join(process.cwd(), 'src', 'ui');
    const files = [...readdirSync(dir).map((f) => join(dir, f)), ...readdirSync(join(dir, 'forms')).map((f) => join(dir, 'forms', f))]
      .filter((f) => f.endsWith('.svelte'));
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(/placeholder="([^"]*)"/g)) expect([f, m[1]]).not.toEqual([f, expect.stringMatching(/vide|laisser|si /)]);
    }
  });

  it('route par défaut : la consigne est une aide visible reliée au champ', async () => {
    const p = newProject('TP', 'project');
    p.devices.push(newRouter());
    openProject(p);
    render(App);
    await openTab('routes');
    const input = screen.getByLabelText('Route par défaut (prochain saut)');
    const ids = (input.getAttribute('aria-describedby') ?? '').split(' ');
    expect(ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ')).toMatch(/vide si aucune/i);
  });

  it('ROAS et SVI : l’aide « vide si … distribue » est visible et reliée', async () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'A', network: '192.168.10.0/24', gateway: '192.168.10.1' });
    const r = newRouter() as RouterDevice;
    r.roas = { iface: 'Gi0/1', vlanIds: [10], helperAddress: '' };
    const sw = newSwitch('3560-24PS') as SwitchDevice;
    sw.vlanIds = [10];
    sw.l3 = newSwitchL3();
    sw.l3.svis = [{ vlanId: 10, helperAddress: '' }];
    p.devices.push(r, sw);
    openProject(p);
    startAt('mgmt');
    render(App);
    const described = (label: string) => (screen.getByLabelText(label).getAttribute('aria-describedby') ?? '').split(' ')
      .map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
    await openTab('roas');
    expect(described('Serveur DHCP (helper) du ROAS')).toMatch(/vide si le routeur distribue/i);
    app.selectedDeviceId = p.devices[1].id;
    await tick();
    await openTab('routing');
    expect(described('Serveur DHCP (helper) de la SVI du VLAN 10')).toMatch(/vide si le switch distribue/i);
  });
});

describe('ajout rapide de VLAN : erreur annoncée (point 23)', () => {
  it('numéro invalide : focus sur le champ ID, relié au message', async () => {
    const p = newProject('Seul', 'single');
    p.devices.push(newSwitch());
    openProject(p);
    startAt('mgmt');
    render(App);
    await openTab('vlans');
    const id = screen.getByLabelText('ID du VLAN') as HTMLInputElement;
    await fireEvent.input(id, { target: { value: '1003' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Ajouter le VLAN' }));
    await waitFor(() => expect(document.activeElement).toBe(id));
    expect(document.getElementById(id.getAttribute('aria-describedby')!)?.textContent).toMatch(/hors 1002 à 1005/);
  });
});

describe('assistant VLSM : VLAN réservés refusés (point 33)', () => {
  it('le VLAN 1003 est refusé comme numéro de besoin', async () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 1003, name: 'Reserve', network: '', hostsWanted: 10 });
    openProject(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
    await fireEvent.input(screen.getByLabelText('Réseau de départ'), { target: { value: '10.0.0.0/24' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    expect(screen.getByText('Numéro de VLAN invalide pour Reserve.')).toBeTruthy();
  });
});
