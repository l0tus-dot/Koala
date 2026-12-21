import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { Project, RouterDevice, SwitchDevice } from '../../src/model/types';
import { toasts } from '../../src/ui/motion/toasts.svelte';
import { convertModel, type Stash } from '../../src/ui/ports';
import { app, closeProject, deleteDevice, openProject, selectDevice } from '../../src/ui/state.svelte';
import { openTab, pickModel } from './tab';

/** Changer de modèle : chaque port garde sa position (façade ou liaison), câbles d'en face compris. */
function lab(model = '2960-24TT') {
  const p = newProject('TP', 'project');
  p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.1' });
  const [a, b, r] = [newSwitch(model), newSwitch('2960-24TT'), newRouter('2911')] as [SwitchDevice, SwitchDevice, RouterDevice];
  Object.assign(a, { id: 'A', hostname: 'SW1', vlanIds: [10] });
  Object.assign(b, { id: 'B', hostname: 'SW2', vlanIds: [10] });
  Object.assign(r, { id: 'R', hostname: 'R1' });
  a.access = [{ ports: 'Fa0/1-10', vlanId: 10 }, { ports: 'Fa0/12', vlanId: 10 }];
  a.trunks = [{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1, link: { deviceId: 'B', iface: 'Gi0/2' } }];
  b.trunks = [{ iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 1, link: { deviceId: 'A', iface: 'Gi0/1' } }];
  p.devices.push(a, b, r);
  return { p, a, b, r };
}
const none = (): Stash => new Map();

describe('convertModel', () => {
  it('2960 vers 3650 : plages, port seul, trunk et bout d’en face suivent', () => {
    const { p, a, b } = lab();
    expect(convertModel(p, a, '3650-24PS', none())).toEqual({ renamed: 12, left: 0 });
    expect(a.model).toBe('3650-24PS');
    expect(a.access.map((x) => x.ports)).toEqual(['Gi1/0/1-10', 'Gi1/0/12']);
    expect(a.trunks[0].iface).toBe('Gi1/1/1');
    expect(b.trunks[0].link).toEqual({ deviceId: 'A', iface: 'Gi1/1/1' });
    // L'autre équipement garde ses propres ports, et le câble de SW1 les cite toujours.
    expect(b.trunks[0].iface).toBe('Gi0/2');
    expect(a.trunks[0].link).toEqual({ deviceId: 'B', iface: 'Gi0/2' });
  });

  it('aller-retour 2960, 3650, 2960 : rien n’a changé', () => {
    const { p, a, b } = lab();
    const before = JSON.stringify([a.access, a.trunks, b.trunks]);
    convertModel(p, a, '3650-24PS', none());
    convertModel(p, a, '2960-24TT', none());
    expect(JSON.stringify([a.access, a.trunks, b.trunks])).toBe(before);
  });

  it('câble décrit seulement par l’équipement d’en face : il suit aussi', () => {
    const { p, a, b } = lab();
    a.trunks = [];
    expect(convertModel(p, a, '3650-24PS', none()).renamed).toBe(12);
    expect(b.trunks[0].link!.iface).toBe('Gi1/1/1');
  });

  it('même famille (2960 vers 3560) : aucun port ne change, pas même son écriture', () => {
    const { p, a, b } = lab();
    a.access[0].ports = 'fa0/1 - 10';
    const before = JSON.stringify([a.access, a.trunks, b]);
    expect(convertModel(p, a, '3560-24PS', none())).toEqual({ renamed: 0, left: 0 });
    expect(JSON.stringify([a.access, a.trunks, b])).toBe(before);
    expect(a.l3).toBeDefined();
  });

  it('ligne dont un port n’a pas d’équivalent : laissée entière, jamais coupée', () => {
    const { p, a } = lab('3650-24PS');
    a.access = [{ ports: 'Gi1/1/1-4', vlanId: 10 }, { ports: 'Gi1/0/3', vlanId: 10 }, { ports: 'zz', vlanId: 10 }, { ports: '', vlanId: 10 }];
    a.trunks = [];
    const { left } = convertModel(p, a, '2960-24TT', none());
    expect(a.access.map((x) => x.ports)).toEqual(['Gi1/1/1-4', 'Fa0/3', 'zz', '']);
    expect(left).toBe(1); // « zz » était déjà illisible
  });

  it('switch de niveau 3 : ports routés, ACL, choix RIP et lien d’un autre switch', () => {
    const { p, a, b } = lab('3560-24PS');
    a.l3 = { ...newSwitchL3(), routedPorts: [{ iface: 'Fa0/24', ip: '10.0.0.1/30', description: '' }],
      rip: { excluded: [], passive: [{ iface: 'Fa0/24', passive: false }, { iface: 'Vlan10', passive: true }], defaultOriginate: false } };
    a.aclBindings = [{ aclId: 'x', iface: 'Fa0/24', direction: 'in' }, { aclId: 'x', iface: 'Vlan10', direction: 'in' }];
    // Partie L3 ignorée d'un 2960 : son câble suit quand même, il reviendrait avec un switch de niveau 3.
    b.l3 = { ...newSwitchL3(), routedPorts: [{ iface: 'Fa0/20', ip: '', description: '', link: { deviceId: 'A', iface: 'Fa0/24' } }] };
    convertModel(p, a, '3650-24PS', none());
    expect(a.l3.routedPorts[0].iface).toBe('Gi1/0/24');
    expect(a.l3.rip!.passive.map((x) => x.iface)).toEqual(['Gi1/0/24', 'Vlan10']);
    expect(a.aclBindings.map((x) => x.iface)).toEqual(['Gi1/0/24', 'Vlan10']);
    expect(b.l3.routedPorts[0].link!.iface).toBe('Gi1/0/24');
  });

  it('2911 vers 4331 : interfaces, router-on-a-stick et ses sous-interfaces', () => {
    const { p, r, b } = lab();
    r.interfaces = [{ iface: 'Gi0/1', ip: '10.0.0.1/30', description: '' }];
    r.roas = { iface: 'Gi0/0', vlanIds: [10], helperAddress: '' };
    r.rip = { excluded: [], passive: [{ iface: 'Gi0/0.10', passive: true }], defaultOriginate: false };
    r.aclBindings = [{ aclId: 'x', iface: 'Gi0/0.10', direction: 'in' }, { aclId: 'x', iface: 'Gi0/1', direction: 'out' }];
    b.trunks[0].link = { deviceId: 'R', iface: 'Gi0/0' };
    expect(convertModel(p, r, '4331', none())).toEqual({ renamed: 2, left: 0 });
    expect([r.roas.iface, r.interfaces[0].iface]).toEqual(['Gi0/0/0', 'Gi0/0/1']);
    expect([...r.rip.passive, ...r.aclBindings].map((x) => x.iface)).toEqual(['Gi0/0/0.10', 'Gi0/0/0.10', 'Gi0/0/1']);
    expect(b.trunks[0].link!.iface).toBe('Gi0/0/0');
  });

  it('4331 vers 1941 : le troisième port n’existe pas, son bout de câble reste cohérent', () => {
    const { p, r, b } = lab();
    r.model = '4331';
    r.interfaces = [{ iface: 'Gi0/0/0', ip: '', description: '' }, { iface: 'Gi0/0/2', ip: '', description: '' }];
    b.trunks[0].link = { deviceId: 'R', iface: 'Gi0/0/2' };
    expect(convertModel(p, r, '1941', none())).toEqual({ renamed: 1, left: 1 });
    expect(r.interfaces.map((x) => x.iface)).toEqual(['Gi0/0', 'Gi0/0/2']);
    expect(b.trunks[0].link!.iface).toBe('Gi0/0/2');
  });

  it('modèle d’origine inconnu : le modèle change, les ports restent', () => {
    const { p, a } = lab('9999');
    expect(convertModel(p, a, '3650-24PS', none()).renamed).toBe(0);
    expect(a.model).toBe('3650-24PS');
    expect(a.trunks[0].iface).toBe('Gi0/1');
  });

  it('les réglages de ports mis de côté citent les anciens noms : oubliés', () => {
    const { p, a } = lab();
    const stash: Stash = new Map([['A Gi0/1 routed', {}]]);
    convertModel(p, a, '3560-24PS', stash);
    expect(stash.size).toBe(1);
    convertModel(p, a, '3650-24PS', stash);
    expect(stash.size).toBe(0);
  });
});

describe('dans le formulaire', () => {
  beforeEach(() => { closeProject(); localStorage.clear(); toasts.list = []; });
  afterEach(() => cleanup());
  const open = (p: Project) => { openProject(p); selectDevice('A'); render(App); };
  const sw = (i = 0) => app.project!.devices[i] as SwitchDevice;

  it('un message dit ce qui a changé, et « Annuler » remet tout, câble d’en face compris', async () => {
    open(lab().p);
    await tick();
    await pickModel('3650-24PS');
    expect(sw().trunks[0].iface).toBe('Gi1/1/1');
    const [t] = toasts.list;
    expect(t.text).toBe('12 ports renommés');
    t.undo!();
    await tick();
    expect(sw().model).toBe('2960-24TT');
    expect(sw().trunks[0].iface).toBe('Gi0/1');
    expect(sw(1).trunks[0].link!.iface).toBe('Gi0/1');
  });

  it('un nouveau changement retire les anciens messages : leur « Annuler » viserait la mauvaise étape', async () => {
    open(lab().p);
    await tick();
    await pickModel('3650-24PS');
    await pickModel('3560-24PS');
    expect(toasts.list).toHaveLength(1);
    toasts.list[0].undo!();
    await tick();
    expect(sw().model).toBe('3650-24PS');
  });

  it('équipement supprimé juste avant : son message part, il ne reviendrait pas avec un câble vers l’ancien port', async () => {
    open(lab().p);
    await tick();
    deleteDevice(sw(1).id);
    expect(toasts.list).toHaveLength(1);
    await pickModel('3560-24PS');
    expect(toasts.list).toEqual([]);
  });

  it('même famille : aucun message', async () => {
    open(lab().p);
    await tick();
    await pickModel('3560-24PS');
    expect(sw().model).toBe('3560-24PS');
    expect(toasts.list).toEqual([]);
  });

  it('3650 : exemple de ses ports, trunk sur un port de liaison, préparation de Packet Tracer', async () => {
    const { p, a } = lab('3650-24PS');
    Object.assign(a, { access: [{ ports: 'zz', vlanId: 10 }], trunks: [], l3: newSwitchL3() });
    open(p);
    await tick();
    expect(screen.getAllByText(/le 3650 arrive éteint/).length).toBeGreaterThan(0);
    await openTab('access');
    const input = screen.getByLabelText<HTMLInputElement>("Ports d'accès 1");
    expect(input.placeholder).toBe('Gi1/0/1-10');
    await fireEvent.focusIn(input);
    await fireEvent.focusOut(input);
    expect(screen.getByText(/Saisie illisible/).textContent).toContain('Gi1/0/1-10 ou Gi1/0/5');
    await openTab('trunks');
    await fireEvent.click(screen.getByRole('button', { name: /\+ ?Trunk/ }));
    expect(sw().trunks[0].iface).toBe('Gi1/1/1');
  });
});
