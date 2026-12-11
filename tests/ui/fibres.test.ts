import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';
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
  Object.assign(outputPrefs, { colors: true, lineNumbers: false, size: 'm' });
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
      'interface Vlan20', ' ip address 192.168.20.2 255.255.255.0',
      'interface GigabitEthernet0/1', ' switchport trunk allowed vlan 10,20', 'hostname SW1',
    ])).toEqual([null, 10, 10, 20, 20, 10, 10, 10, 20, 20, null, null, null]);
  });
});

describe('panneau de ports', () => {
  it('donne le VLAN de chaque port d’accès et repère les trunks', () => {
    const sw = project().devices[0] as SwitchDevice;
    const map = portVlans(sw);
    expect(map.get('Fa0/1')).toBe(10);
    expect(map.get('Fa0/3')).toBe(20);
    expect(map.get('Gi0/1')).toBe('trunk');
    expect(map.has('Fa0/4')).toBe(false);
  });

  it('s’affiche dans le formulaire du switch, port par port', async () => {
    const p = project();
    openProject(p);
    selectDevice(p.devices[0].id);
    render(App);
    const panel = await screen.findByRole('list', { name: 'Panneau de ports' });
    expect(panel.querySelectorAll('li')).toHaveLength(26);
    expect(panel.textContent).toContain('VLAN 20 Profs');
    expect(panel.textContent).toContain('trunk');
  });

  it('la configuration générée porte les brins des VLAN quand les couleurs sont activées', async () => {
    const p = project();
    openProject(p);
    selectDevice(p.devices[0].id);
    render(App);
    await screen.findByRole('list', { name: 'Panneau de ports' });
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
});
