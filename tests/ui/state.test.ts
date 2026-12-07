import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { answerDialog } from './dialog-helpers';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import * as state from '../../src/ui/state.svelte';
import { alerts, app, closeProject, flushAlerts, initAutosave, openProject, projectSnapshot, removeDevice } from '../../src/ui/state.svelte';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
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

const mgmtErrors = () => alerts().filter((a) => a.field === 'mgmt.ip' && a.code === 'ip-invalid');

/** Un switch avec une adresse d'administration (vide au départ). */
function withMgmt() {
  const p = newProject('TP', 'project');
  p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24' });
  const sw = newSwitch() as SwitchDevice;
  sw.vlanIds = [10];
  sw.mgmt = { vlanId: 10, ip: '', defaultGateway: '' };
  p.devices.push(sw);
  openProject(p);
  render(App);
  return sw;
}

describe('validation différée pendant la frappe (point 29)', () => {
  it('les alertes sont calculées tout de suite à l’ouverture', () => {
    const p = newProject('TP', 'project');
    const sw = newSwitch() as SwitchDevice;
    sw.mgmt = { vlanId: 1, ip: 'x', defaultGateway: '' };
    p.devices.push(sw);
    openProject(p);
    expect(mgmtErrors()).toHaveLength(1);
  });

  it('frappe : alertes recalculées 150 ms après la dernière touche, configuration à jour tout de suite', async () => {
    vi.useFakeTimers();
    withMgmt();
    const input = screen.getByLabelText('Adresse IP/CIDR') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: 'x' } });
    await tick();
    expect(mgmtErrors()).toHaveLength(0);
    expect(app.project!.devices[0].kind === 'switch' && app.project!.devices[0].mgmt?.ip).toBe('x');
    await vi.advanceTimersByTimeAsync(100);
    await fireEvent.input(input, { target: { value: 'xy' } });
    await vi.advanceTimersByTimeAsync(100);
    expect(mgmtErrors()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(60);
    expect(mgmtErrors()).toHaveLength(1);
  });

  it('quitter le champ recalcule aussitôt', async () => {
    vi.useFakeTimers();
    withMgmt();
    const input = screen.getByLabelText('Adresse IP/CIDR') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: 'x' } });
    expect(mgmtErrors()).toHaveLength(0);
    await fireEvent.focusOut(input);
    expect(mgmtErrors()).toHaveLength(1);
  });

  it('un changement hors frappe (bouton, liste, suppression) est validé sans attendre : pas d’alerte périmée', async () => {
    vi.useFakeTimers();
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'A', network: 'x' }, { id: 20, name: 'B', network: '192.168.20.0/24' });
    openProject(p);
    expect(alerts().some((a) => a.field === 'vlans[0].network')).toBe(true);
    app.project!.vlans.splice(0, 1);
    await tick();
    // La ligne restante (index 0) est saine : l'ancienne alerte « vlans[0] » ne doit pas lui rester collée.
    expect(alerts().some((a) => a.field?.startsWith('vlans[0]'))).toBe(false);
  });

  it('flushAlerts() calcule tout de suite les alertes en attente', async () => {
    vi.useFakeTimers();
    withMgmt();
    await fireEvent.input(screen.getByLabelText('Adresse IP/CIDR'), { target: { value: 'x' } });
    expect(mgmtErrors()).toHaveLength(0);
    flushAlerts();
    expect(mgmtErrors()).toHaveLength(1);
  });
});

describe('une seule copie du projet (point 30)', () => {
  it('projectSnapshot() renvoie la même copie tant que le projet ne change pas', async () => {
    openProject(newProject('Copie', 'project'));
    const first = projectSnapshot();
    expect(first?.name).toBe('Copie');
    expect(projectSnapshot()).toBe(first);
    app.project!.name = 'Autre';
    await tick();
    const next = projectSnapshot();
    expect(next).not.toBe(first);
    expect(next?.name).toBe('Autre');
  });
});

describe('brouillon (point 31)', () => {
  it('enregistré aussitôt au pagehide, sans attendre 500 ms', async () => {
    vi.useFakeTimers();
    initAutosave();
    openProject(newProject('Départ', 'project'));
    await vi.advanceTimersByTimeAsync(600);
    app.project!.name = 'Dernière frappe';
    await tick();
    window.dispatchEvent(new Event('pagehide'));
    expect(localStorage.getItem('koala:draft')).toContain('Dernière frappe');
  });

  it('enregistré aussitôt quand la page passe en arrière-plan', async () => {
    vi.useFakeTimers();
    initAutosave();
    openProject(newProject('Départ', 'project'));
    await vi.advanceTimersByTimeAsync(600);
    app.project!.name = 'Onglet caché';
    await tick();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(localStorage.getItem('koala:draft')).toContain('Onglet caché');
  });
});

describe('suppressions qui nettoient les références (point 32)', () => {
  it('supprimer un équipement retire les liens des autres qui pointaient vers lui', () => {
    const p = newProject('TP', 'project');
    const sw = newSwitch() as SwitchDevice;
    const r = newRouter() as RouterDevice;
    const sw2 = newSwitch() as SwitchDevice;
    sw2.hostname = 'SW2';
    sw.trunks.push({ iface: 'Gi0/1', allowedVlans: [], nativeVlan: 1, link: { deviceId: r.id, iface: 'Gi0/0' } });
    sw.trunks.push({ iface: 'Gi0/2', allowedVlans: [], nativeVlan: 1, link: { deviceId: sw2.id, iface: 'Gi0/1' } });
    r.interfaces.push({ iface: 'Gi0/1', ip: '', description: '', link: { deviceId: sw2.id, iface: 'Gi0/2' } });
    r.roas = { iface: 'Gi0/0', vlanIds: [], helperAddress: '', link: { deviceId: sw.id, iface: 'Gi0/1' } };
    p.devices.push(sw, r, sw2);
    openProject(p);
    removeDevice(sw2.id);
    const [s, rr] = app.project!.devices as [SwitchDevice, RouterDevice];
    expect(s.trunks[0].link).toEqual({ deviceId: r.id, iface: 'Gi0/0' });
    expect(s.trunks[1].link).toBeUndefined();
    expect(rr.interfaces.at(-1)!.link).toBeUndefined();
    expect(rr.roas?.link).toEqual({ deviceId: sw.id, iface: 'Gi0/1' });
    removeDevice(sw.id);
    expect((app.project!.devices[0] as RouterDevice).roas?.link).toBeUndefined();
  });

  it('switch 3560 : le lien d’un port routé vers l’équipement supprimé est retiré', () => {
    const p = newProject('TP', 'project');
    const l3 = newSwitch('3560-24PS') as SwitchDevice;
    const r = newRouter();
    l3.l3 = { ipRouting: true, svis: [], routedPorts: [{ iface: 'Gi0/1', ip: '', description: '', link: { deviceId: r.id, iface: 'Gi0/0' } }],
      staticRoutes: [], defaultRoute: '', dhcp: [] };
    p.devices.push(l3, r);
    openProject(p);
    removeDevice(r.id);
    expect((app.project!.devices[0] as SwitchDevice).l3!.routedPorts[0].link).toBeUndefined();
  });

  it('projet : supprimer un VLAN du plan le retire des switchs et du ROAS', async () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'A', network: '' }, { id: 20, name: 'ELEVES', network: '' });
    const sw = newSwitch() as SwitchDevice;
    sw.vlanIds = [10, 20];
    const r = newRouter() as RouterDevice;
    r.roas = { iface: 'Gi0/0', vlanIds: [10, 20], nativeVlan: 20, helperAddress: '' };
    p.devices.push(sw, r);
    openProject(p);
    app.view = 'plan';
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer le VLAN 20' }));
    await answerDialog('Supprimer le VLAN 20');
    const [s, rr] = app.project!.devices as [SwitchDevice, RouterDevice];
    expect(app.project!.vlans.map((v) => v.id)).toEqual([10]);
    expect(s.vlanIds).toEqual([10]);
    expect(rr.roas?.vlanIds).toEqual([10]);
    expect(rr.roas?.nativeVlan).toBeUndefined();
  });
});

describe('module d’état (point 34)', () => {
  it('projectHasContent n’est plus exporté', () => {
    expect('projectHasContent' in state).toBe(false);
  });
});
