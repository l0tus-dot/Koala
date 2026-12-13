import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { openTab, startAt, tabTitles as titles } from './tab';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import { HELP } from '../../src/ui/help';
import { renderedSections, sectionOf } from '../../src/ui/devices';
import type { Device, RouterDevice, SwitchDevice } from '../../src/model/types';

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(cleanup);

const NAME = 'Activer RIPv2';
const VLANS = [
  { id: 10, name: 'A', network: '172.16.10.0/24', gateway: '172.16.10.1' },
  { id: 20, name: 'B', network: '172.16.20.0/24', gateway: '172.16.20.1' },
];

function show(d: Device, ...others: Device[]) {
  const p = newProject('Lab', 'project');
  p.vlans.push(...VLANS);
  p.devices.push(d, ...others);
  openProject(p);
  startAt('rip');
  render(App);
}

/** Routeur : ROAS (VLAN 10 et 20), Gi0/1 vers un réseau 10.0.0.0/30, Gi0/2 outside. */
function openRouter(setup?: (r: RouterDevice) => void, ...others: Device[]) {
  const r = newRouter('2911');
  r.roas = { iface: 'Gi0/0', vlanIds: [10, 20], helperAddress: '' };
  r.interfaces = [
    { iface: 'Gi0/1', ip: '10.0.0.1/30', description: '' },
    { iface: 'Gi0/2', ip: '203.0.113.2/30', description: '', nat: 'outside' },
  ];
  setup?.(r);
  show(r, ...others);
}

function openSwitch(setup?: (s: SwitchDevice) => void, model = '3560-24PS') {
  const s = newSwitch(model);
  s.vlanIds = [10, 20];
  s.l3 = newSwitchL3();
  s.l3.svis = [{ vlanId: 10, helperAddress: '' }];
  s.l3.routedPorts = [{ iface: 'Gi0/1', ip: '10.0.0.2/30', description: '' }];
  setup?.(s);
  show(s);
}

const router = () => app.project!.devices[0] as RouterDevice;
const sw = () => app.project!.devices[0] as SwitchDevice;
const box = (name: string, root: HTMLElement = document.body) => within(root).getByRole('checkbox', { name }) as HTMLInputElement;
const group = (name: string) => screen.getByRole('group', { name });
const tick = (name: string, root?: HTMLElement) => fireEvent.click(box(name, root));
const labels = (name: string) => within(group(name)).queryAllByRole('checkbox').map((e) => e.closest('label')!.textContent!.trim());
const described = (el: HTMLElement) => document.getElementById(el.getAttribute('aria-describedby')!)!.textContent;

describe('formulaire RIPv2', () => {
  it('activer préremplit (réseau du FAI décoché), désactiver supprime la clé', async () => {
    openRouter();
    expect(titles().indexOf('RIPv2')).toBe(titles().indexOf('Routage statique') + 1);
    expect(screen.queryByRole('group', { name: 'Réseaux annoncés' })).toBeNull();
    await tick(NAME);
    expect(router().rip).toEqual({ excluded: ['203.0.113.0'], passive: [], defaultOriginate: false });
    expect(labels('Réseaux annoncés').sort()).toEqual(['10.0.0.0 (Gi0/1)', '172.16.0.0 (Gi0/0.10, Gi0/0.20)', '203.0.113.0 (Gi0/2)']);
    expect(box('203.0.113.0 (Gi0/2)').checked).toBe(false);
    expect(box('10.0.0.0 (Gi0/1)').checked).toBe(true);
    await tick(NAME);
    expect('rip' in router()).toBe(false);
  });

  it('décocher puis recocher un réseau ; seules les interfaces annoncées sont listées', async () => {
    openRouter();
    await tick(NAME);
    expect(labels('Interfaces passives').sort()).toEqual(['Gi0/0.10', 'Gi0/0.20', 'Gi0/1']);
    const net = '172.16.0.0 (Gi0/0.10, Gi0/0.20)';
    await tick(net);
    expect(router().rip!.excluded).toEqual(['203.0.113.0', '172.16.0.0']);
    expect(labels('Interfaces passives')).toEqual(['Gi0/1']);
    await tick(net);
    expect(router().rip!.excluded).toEqual(['203.0.113.0']);
    await tick(net);
    await tick('10.0.0.0 (Gi0/1)');
    expect(screen.queryByRole('group', { name: 'Interfaces passives' })).toBeNull();
  });

  it('un choix passif égal au défaut retire l’entrée', async () => {
    openRouter();
    await tick(NAME);
    const passives = group('Interfaces passives');
    expect(box('Gi0/1', passives).checked).toBe(false);
    await tick('Gi0/1', passives);
    expect(router().rip!.passive).toEqual([{ iface: 'Gi0/1', passive: true }]);
    await tick('Gi0/1', passives);
    expect(router().rip!.passive).toEqual([]);
    expect(box('Gi0/0.10', passives).checked).toBe(true);
    await tick('Gi0/0.10', passives);
    expect(router().rip!.passive).toEqual([{ iface: 'Gi0/0.10', passive: false }]);
    await tick('Gi0/0.10', passives);
    expect(router().rip!.passive).toEqual([]);
  });

  it('entrées illisibles d’un fichier : alerte sur leur groupe, retirées au premier clic (EL)', async () => {
    openRouter((r) => { r.rip = { excluded: ['203.0.113.0', '', ' 10.9.0.0'], passive: [{ iface: '', passive: true }, { iface: 'Gi9/9', passive: false }], defaultOriginate: false }; });
    expect(described(group('Réseaux annoncés'))).toContain('réseau non annoncé 2 est illisible');
    expect(described(group('Interfaces passives'))).toContain('interface passive 1 est illisible');
    await tick('Gi0/1', group('Interfaces passives'));
    // L'entrée valide (Gi9/9) reste (M6).
    expect(router().rip!.passive).toEqual([{ iface: 'Gi9/9', passive: false }, { iface: 'Gi0/1', passive: true }]);
    await tick('10.0.0.0 (Gi0/1)');
    expect(router().rip!.excluded).toEqual(['203.0.113.0', '10.0.0.0']);
  });

  it('interface saisie deux fois : une seule case', async () => {
    openRouter((r) => { r.interfaces.push({ iface: 'Gi0/1', ip: '192.168.1.1/24', description: '' }); });
    await tick(NAME);
    expect(labels('Interfaces passives').filter((x) => x === 'Gi0/1')).toHaveLength(1);
    expect(box('Gi0/1', group('Interfaces passives')).checked).toBe(false);
  });

  it('interface saisie deux fois, dont une reliée à un switch : case passive', async () => {
    const s = newSwitch('2960-24TT');
    openRouter((r) => {
      r.interfaces.push({ iface: 'Gi0/1', ip: '192.168.1.1/24', description: '', link: { deviceId: s.id, iface: 'Fa0/1' } });
    }, s);
    await tick(NAME);
    const passives = group('Interfaces passives');
    expect(labels('Interfaces passives').filter((x) => x === 'Gi0/1')).toHaveLength(1);
    expect(box('Gi0/1', passives).checked).toBe(true);
    await tick('Gi0/1', passives);
    expect(router().rip!.passive).toEqual([{ iface: 'Gi0/1', passive: false }]);
    expect(box('Gi0/1', passives).checked).toBe(false);
    await tick('Gi0/1', passives);
    expect(router().rip!.passive).toEqual([]);
  });

  it('3560 : case de la route par défaut', async () => {
    openSwitch();
    await tick(NAME);
    const name = 'Annoncer la route par défaut';
    expect(screen.queryByRole('checkbox', { name })).toBeNull();
    await openTab('routes');
    await fireEvent.input(screen.getByLabelText('Route par défaut (prochain saut)'), { target: { value: '10.0.0.1' } });
    await openTab('rip');
    await tick(name);
    expect(sw().l3!.rip!.defaultOriginate).toBe(true);
    await tick(name);
    expect(sw().l3!.rip!.defaultOriginate).toBe(false);
  });

  it('voisin en RIP, RIP non coché ici : alerte liée à la case d’activation', () => {
    const r2 = newRouter('2911');
    r2.interfaces = [{ iface: 'Gi0/0', ip: '10.0.0.2/30', description: '' }];
    r2.rip = { excluded: [], passive: [], defaultOriginate: false };
    openRouter((r) => { r.interfaces[0].link = { deviceId: r2.id, iface: 'Gi0/0' }; }, r2);
    expect(box(NAME).checked).toBe(false);
    expect(described(box(NAME))).toMatch(/RIP n'est pas en service/);
  });

  it('route par défaut : case affichée si une route est écrite ou si elle est déjà cochée', async () => {
    openRouter();
    await tick(NAME);
    const name = 'Annoncer la route par défaut';
    expect(screen.queryByRole('checkbox', { name })).toBeNull();
    await openTab('routes');
    let route = screen.getByLabelText('Route par défaut (prochain saut)');
    await fireEvent.input(route, { target: { value: '203.0.113.1' } });
    await openTab('rip');
    await tick(name);
    expect(router().rip!.defaultOriginate).toBe(true);
    await openTab('routes');
    route = screen.getByLabelText('Route par défaut (prochain saut)');
    await fireEvent.input(route, { target: { value: '' } });
    await fireEvent.focusOut(route);
    await openTab('rip');
    expect(described(box(name))).toMatch(/default-information originate/);
    await tick(name);
    expect(screen.queryByRole('checkbox', { name })).toBeNull();
    expect(document.activeElement).toBe(box(NAME));
  });

  it('route par défaut vers une adresse du routeur lui-même (non écrite) : pas de case', async () => {
    openRouter((r) => { r.defaultRoute = '10.0.0.1'; });
    await tick(NAME);
    expect(screen.queryByRole('checkbox', { name: 'Annoncer la route par défaut' })).toBeNull();
  });

  it('les alertes sont liées à leur groupe, sans role=alert', async () => {
    openRouter();
    await tick(NAME);
    await tick('203.0.113.0 (Gi0/2)');
    expect(described(group('Réseaux annoncés'))).toMatch(/le réseau du FAI serait annoncé/);
    for (const n of ['10.0.0.0 (Gi0/1)', '203.0.113.0 (Gi0/2)', '172.16.0.0 (Gi0/0.10, Gi0/0.20)']) await tick(n);
    expect(described(group('Réseaux annoncés'))).toMatch(/aucun réseau n'est annoncé/);
    expect(group('Réseaux annoncés').closest('.section')!.querySelector('[role="alert"]')).toBeNull();
  });

  it('alerte sur les interfaces passives : outside active sur un réseau partagé', async () => {
    openRouter((r) => { r.interfaces[1].ip = '10.9.0.2/30'; });
    await tick(NAME);
    const passives = group('Interfaces passives');
    expect(passives.hasAttribute('aria-describedby')).toBe(false);
    await tick('Gi0/2', passives);
    expect(described(passives)).toMatch(/Rends-la passive/);
  });

  it('sans adresse : indication et erreur, aucune case', async () => {
    openRouter((r) => { r.interfaces = []; delete r.roas; });
    await tick(NAME);
    expect(screen.getByText('Aucune adresse de classe A, B ou C : donne une adresse IP à une interface.')).toBeTruthy();
    expect(labels('Réseaux annoncés')).toEqual([]);
    expect(described(group('Réseaux annoncés'))).toMatch(/aucun réseau n'est annoncé/);
  });

  it('choix périmés ignorés', () => {
    openRouter((r) => { r.rip = { excluded: ['192.168.99.0'], passive: [{ iface: 'Gi0/9', passive: true }], defaultOriginate: false }; });
    expect(labels('Réseaux annoncés')).toHaveLength(3);
    expect(labels('Interfaces passives')).not.toContain('Gi0/9');
    for (const n of labels('Réseaux annoncés')) expect(box(n).checked).toBe(true);
    const states = labels('Interfaces passives').sort().map((n) => [n, box(n, group('Interfaces passives')).checked]);
    expect(states).toEqual([['Gi0/0.10', true], ['Gi0/0.20', true], ['Gi0/1', false], ['Gi0/2', true]]);
  });

  it('3560 : écrit dans l3.rip', async () => {
    openSwitch();
    expect(titles().indexOf('RIPv2')).toBe(titles().indexOf('Routage statique') + 1);
    await tick(NAME);
    expect('rip' in sw()).toBe(false);
    expect(sw().l3!.rip).toEqual({ excluded: [], passive: [], defaultOriginate: false });
    expect(labels('Réseaux annoncés')).toEqual(['172.16.0.0 (Vlan10)', '10.0.0.0 (Gi0/1)']);
    await tick('Vlan10', group('Interfaces passives'));
    expect(sw().l3!.rip!.passive).toEqual([{ iface: 'Vlan10', passive: false }]);
    await tick('10.0.0.0 (Gi0/1)');
    expect(sw().l3!.rip!.excluded).toEqual(['10.0.0.0']);
    await tick(NAME);
    expect('rip' in sw().l3!).toBe(false);
  });

  it('3560 sans ip routing : section visible, alerte liée à la case', async () => {
    openSwitch((s) => { s.l3!.ipRouting = false; });
    await tick(NAME);
    expect(described(box(NAME))).toMatch(/ip routing\) est décoché/);
  });

  it('pas de section sur un 2960 ni sur un 3560 sans l3', () => {
    openSwitch((s) => { delete s.l3; });
    expect(titles()).not.toContain('RIPv2');
    expect(renderedSections(sw(), app.project!)).not.toContain('rip');
    cleanup();
    openSwitch(undefined, '2960-24TT');
    expect(titles()).not.toContain('RIPv2');
    expect(renderedSections(sw(), app.project!)).not.toContain('rip');
  });

  it('les champs rip sont rangés dans la section RIPv2', () => {
    for (const f of ['rip', 'rip.excluded', 'rip.passive', 'l3.rip', 'l3.rip.defaultOriginate']) expect(sectionOf(f)).toBe('rip');
  });

  it('les aides sont rendues', async () => {
    openRouter();
    await tick(NAME);
    const texts = [...document.querySelectorAll('.bubble')].map((e) => e.textContent);
    expect(texts).toContain(HELP.ripNetworks);
    expect(texts).toContain(HELP.ripPassive);
  });
});
