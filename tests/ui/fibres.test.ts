import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { openTab, startAt } from './tab';
import { app, closeProject, openProject, selectDevice } from '../../src/ui/state.svelte';
import { outputPrefs } from '../../src/ui/output-prefs.svelte';
import { FIBERS, fiberOf, lineVlans, portVlans } from '../../src/ui/fibres';
import { newProject, newSwitch } from '../../src/model/factories';
import type { Project, SwitchDevice } from '../../src/model/types';

/** Direction « code couleur des fibres » : chaque VLAN a son brin de couleur, du plan à la configuration. */
beforeEach(() => {
  closeProject();
  app.comments = false;
  localStorage.clear();
  Object.assign(outputPrefs, { colors: true, lineNumbers: false, size: 'm', vlanDetails: false });
});
afterEach(() => cleanup());

function project(): Project {
  const p = newProject('TP', 'project');
  p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24' }, { id: 20, name: 'Profs', network: '192.168.20.0/24' });
  const sw = newSwitch() as SwitchDevice;
  sw.vlanIds = [10, 20];
  sw.access = [{ ports: 'Fa0/1-2', vlanId: 10 }, { ports: 'Fa0/3', vlanId: 20 }];
  sw.trunks = [{ iface: 'Gi0/1', allowedVlans: [10, 20], nativeVlan: 1 }];
  p.devices.push(sw);
  return p;
}

describe('couleur d’un VLAN', () => {
  it('suit l’ordre du plan, sans vert ni aqua (réservés au rail et aux succès)', () => {
    const p = project();
    expect(fiberOf(p.vlans, 10)).toBe(1);
    expect(fiberOf(p.vlans, 20)).toBe(2);
    expect(fiberOf(p.vlans, 99)).toBeNull();
    expect(FIBERS.map((f) => f.name)).not.toContain('vert');
    expect(FIBERS.map((f) => f.name)).not.toContain('aqua');
  });
  it('reprend au début après le dernier brin', () => {
    const vlans = Array.from({ length: FIBERS.length + 1 }, (_, i) => ({ id: i + 2, name: '', network: '' }));
    expect(fiberOf(vlans, FIBERS.length + 2)).toBe(1);
  });
});

describe('brins des lignes de configuration', () => {
  it('une strophe prend le VLAN qu’elle cite ; commentaires et lignes sans VLAN restent neutres', () => {
    expect(lineVlans([
      '! === VLAN ===', 'vlan 10', ' name Admin', 'vlan 20', ' name Profs',
      'interface range FastEthernet0/1 - 2', ' switchport mode access', ' switchport access vlan 10',
      'interface vlan 20', ' ip address 192.168.20.2 255.255.255.0',
      'interface GigabitEthernet0/1', ' switchport trunk allowed vlan 10,20', 'hostname SW1',
    ])).toEqual([null, 10, 10, 20, 20, 10, 10, 10, 20, 20, null, null, null]);
  });
});

describe('panneau de ports', () => {
  it('donne le VLAN de chaque port d’accès et repère les trunks', () => {
    const p = project();
    const map = portVlans(p, p.devices[0] as SwitchDevice);
    expect(map.get('Fa0/1')).toBe(10);
    expect(map.get('Fa0/3')).toBe(20);
    expect(map.get('Gi0/1')).toBe('trunk');
    expect(map.has('Fa0/4')).toBe(false);
  });

  it('suit la configuration générée : VLAN hors plan écarté, trunk importé en minuscules, parking, port routé', () => {
    const p = project();
    const sw = p.devices[0] as SwitchDevice;
    sw.access.push({ ports: 'Fa0/5', vlanId: 50 });
    sw.trunks = [{ iface: 'gi0/1', allowedVlans: [10], nativeVlan: 1 }];
    sw.parkUnused = { vlanId: 999, name: 'Inutilises' };
    expect(portVlans(p, sw).get('Fa0/5')).toBeUndefined();
    expect(portVlans(p, sw).get('Gi0/1')).toBe('trunk');
    expect(portVlans(p, sw).get('Fa0/10')).toBe('park');
    const l3 = newSwitch('3560-24PS') as SwitchDevice;
    l3.access = [{ ports: 'Fa0/1-2', vlanId: 10 }];
    l3.l3 = { ipRouting: true, svis: [], routedPorts: [{ iface: 'Fa0/1', ip: '10.0.0.1/30', description: '' }], staticRoutes: [], defaultRoute: '', dhcp: [] };
    expect(portVlans(p, l3).get('Fa0/1')).toBe('routed');
  });

  it('s’affiche dans le formulaire du switch, port par port', async () => {
    const p = project();
    openProject(p);
    selectDevice(p.devices[0].id);
    startAt('access');
    render(App);
    const panel = await screen.findByRole('group', { name: /^Façade de/ });
    const ports = [...panel.querySelectorAll('[data-port]')];
    expect(ports).toHaveLength(26);
    const said = ports.map((b) => b.getAttribute('aria-label')).join('\n');
    expect(said).toContain('VLAN 20 Profs');
    expect(said).toContain('trunk');
    // Le VLAN est écrit sous le brin, pas seulement porté par la couleur.
    expect(ports[0].querySelector('.mark')?.textContent).toBe('10');
  });

  it('la configuration générée porte les brins des VLAN quand les couleurs sont activées', async () => {
    const p = project();
    openProject(p);
    selectDevice(p.devices[0].id);
    startAt('access');
    render(App);
    await screen.findByRole('group', { name: /^Façade de/ });
    expect(document.querySelectorAll('pre .line[data-fiber="1"]').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('pre .line[data-fiber="2"]').length).toBeGreaterThan(0);
  });
});

describe('thème', () => {
  const css = readFileSync(join(process.cwd(), 'src', 'ui', 'theme.css'), 'utf8');
  it('déclare un rail vert sapin et un brin par couleur de fibre', () => {
    expect(css).toMatch(/--rail:\s*#2f5d50/i);
    for (let i = 1; i <= FIBERS.length; i++) expect(css).toContain(`--fiber-${i}:`);
  });
  it('chaque brin se détache du fond et de la surface (3:1, repère graphique), en clair comme en sombre', () => {
    const hex = (block: string) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
    const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const light = hex(css.slice(0, css.indexOf('@media')));
    const dark = { ...light, ...hex(css.slice(css.indexOf('@media'))) };
    for (const t of [light, dark]) for (let i = 1; i <= FIBERS.length; i++) {
      expect(ratio(t[`fiber-${i}`], t.bg), `fiber-${i}`).toBeGreaterThanOrEqual(3);
      expect(ratio(t[`fiber-${i}`], t.surface), `fiber-${i}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('choix du VLAN en pastilles de couleur', () => {
  it('ports d’accès : un groupe de boutons radio aux couleurs des VLAN, au clavier comme à la souris', async () => {
    const p = project();
    openProject(p);
    selectDevice(p.devices[0].id);
    startAt('access');
    render(App);
    const group = await screen.findByRole('radiogroup', { name: 'VLAN des ports d’accès 1'.replace('’', "'") });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((r) => (r as HTMLInputElement).checked)).toEqual([true, false]);
    await fireEvent.click(within(group).getByRole('radio', { name: /20/ }));
    expect((app.project!.devices[0] as SwitchDevice).access[0].vlanId).toBe(20);
    expect(radios[1].closest('label')?.getAttribute('style')).toContain('--fiber-2');
    // Le libellé « VLAN » vise le bouton radio choisi (un label ne peut pas viser un div).
    expect(radios[1].id).not.toBe('');
    expect(document.querySelector(`label[for="${radios[1].id}"]`)?.textContent).toBe('VLAN');
    expect(radios[0].id).toBe('');
  });

  it('au-delà de 8 VLAN dans le plan, la liste déroulante revient', async () => {
    const p = project();
    for (let id = 30; id < 100; id += 10) p.vlans.push({ id, name: '', network: '' });
    openProject(p);
    selectDevice(p.devices[0].id);
    startAt('access');
    render(App);
    await screen.findByRole('group', { name: /^Façade de/ });
    expect(screen.queryByRole('radiogroup', { name: "VLAN des ports d'accès 1" })).toBeNull();
    expect(screen.getByRole('combobox', { name: "VLAN des ports d'accès 1" })).toBeTruthy();
  });

  it('VLAN créés sur le switch : pastilles cochables, chacune avec son brin', async () => {
    const p = project();
    openProject(p);
    selectDevice(p.devices[0].id);
    startAt('access');
    render(App);
    await openTab('vlans');
    const set = await screen.findByRole('group', { name: 'VLANs créés sur ce switch' });
    const label = within(set).getByRole('checkbox', { name: /Profs/ }).closest('label')!;
    expect(label.classList.contains('chip')).toBe(true);
    expect(label.getAttribute('style')).toContain('--fiber-2');
  });
});
