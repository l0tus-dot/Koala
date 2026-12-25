import { flushSync, tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import type { Project } from '../../src/model/types';
import { undoLabel } from '../../src/ui/history.svelte';
import { toasts, undoToast } from '../../src/ui/motion/toasts.svelte';
import { alertPanel, app, closeProject, openProject } from '../../src/ui/state.svelte';
import { validateProject } from '../../src/validation';
import { newSwitchL3 } from '../../src/model/factories';
import { codes, r1, sw1, validProject } from '../validation/helpers';

const project = (mutate: (p: Project) => void) => { const p = validProject(); mutate(p); return p; };
/** Les défauts corrigeables, et un mélange des deux. */
const BROKEN: Record<string, (p: Project) => void> = {
  'VLAN absent du trunk': (p) => { sw1(p).trunks[0].allowedVlans = [10]; },
  'VLAN absent du trunk et du switch': (p) => { sw1(p).trunks[0].allowedVlans = [10]; sw1(p).vlanIds = [10]; sw1(p).access.pop(); },
  'VLAN non créés, plusieurs lignes': (p) => { sw1(p).vlanIds = []; },
  'deux VLAN absents du trunk': (p) => {
    p.vlans.push({ id: 30, name: 'Eleves', network: '192.168.30.0/24', gateway: '192.168.30.1' });
    r1(p).roas!.vlanIds.push(30);
    sw1(p).trunks[0].allowedVlans = [10];
  },
};

describe('corrections', () => {
  it.each(Object.keys(BROKEN))('%s : chaque correction éteint son alerte et n’en crée aucune', (name) => {
    let p = project(BROKEN[name]);
    let left = validateProject(p);
    expect(left.some((a) => a.fix)).toBe(true);
    for (let n = 0; left.some((a) => a.fix) && n < 10; n++) {
      const a = left.find((x) => x.fix)!;
      p = structuredClone(p);
      a.fix!.apply(p);
      const after = validateProject(p);
      expect(after.map((x) => x.message)).not.toContain(a.message);
      expect(after.filter((x) => !left.some((y) => y.message === x.message))).toEqual([]);
      left = after;
    }
    expect(left).toEqual([]);
  });

  it('le bouton dit tout ce qu’il fait', () => {
    const labels = (name: string) => [...new Set(validateProject(project(BROKEN[name])).flatMap((a) => a.fix?.label ?? []))];
    expect(labels('VLAN absent du trunk')).toEqual(['Autoriser le VLAN 20 sur Gi0/1']);
    expect(labels('VLAN absent du trunk et du switch')).toEqual(['Autoriser le VLAN 20 sur Gi0/1 et le créer sur SW1']);
    expect(labels('deux VLAN absents du trunk')).toEqual(['Autoriser les VLAN 20, 30 sur Gi0/1 et créer le VLAN 30 sur SW1']);
    expect(labels('VLAN non créés, plusieurs lignes')).toEqual(['Créer le VLAN 10 sur SW1', 'Créer le VLAN 20 sur SW1']);
  });

  it('correction qui créerait une autre erreur : pas de bouton', () => {
    // Créer le VLAN 20 sur ce switch de niveau 3 y activerait une seconde passerelle, déjà tenue par R1.
    const l3 = (p: Project) => Object.assign(sw1(p), { model: '3560-24PS', vlanIds: [10], l3: { ...newSwitchL3(), svis: [{ vlanId: 20, helperAddress: '' }] } });
    const plain = validateProject(project((p) => { l3(p); }));
    expect(plain.filter((a) => a.code === 'vlan-not-on-switch').length).toBeGreaterThan(0);
    expect(plain.filter((a) => a.code === 'vlan-not-on-switch' && a.fix)).toEqual([]);
    const trunk = validateProject(project((p) => { l3(p); sw1(p).trunks[0].allowedVlans = [10]; }));
    expect(trunk.filter((a) => a.code === 'link-roas-vlan-missing').map((a) => a.fix)).toEqual([undefined]);
  });

  it('VLAN 1 : à autoriser, jamais à créer, il existe toujours', () => {
    const list = validateProject(project((p) => {
      p.vlans.push({ id: 1, name: 'Defaut', network: '192.168.1.0/24', gateway: '192.168.1.1' });
      r1(p).roas!.vlanIds.push(1);
      r1(p).roas!.nativeVlan = 99;
      sw1(p).trunks[0].nativeVlan = 99;
    }));
    expect(list.filter((a) => a.code === 'link-roas-vlan-missing').map((a) => a.fix?.label)).toEqual(['Autoriser le VLAN 1 sur Gi0/1']);
  });

  it('VLAN intégré (1002 à 1005) : signalé, sans correction', () => {
    const list = validateProject(project((p) => {
      p.vlans.push({ id: 1002, name: 'Vieux', network: '192.168.99.0/24' });
      sw1(p).access[0].vlanId = 1002;
    }));
    expect(list.filter((a) => a.code === 'vlan-not-on-switch').map((a) => a.fix)).toEqual([undefined]);
  });
});

describe('bouton de la liste des alertes', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => { cleanup(); closeProject(); alertPanel.open = false; });
  const open = (mutate: (p: Project) => void) => {
    openProject(project(mutate));
    render(App);
    alertPanel.open = true;
    flushSync();
  };
  const button = (name: string) => screen.getAllByRole('button', { name })[0];

  it('corrige le bon VLAN quand deux manquent au même endroit, puis s’annule depuis le message', async () => {
    open((p) => { sw1(p).vlanIds = []; sw1(p).access = []; delete sw1(p).mgmt; });
    await fireEvent.click(button('Créer le VLAN 20 sur SW1'));
    expect(sw1(app.project!).vlanIds).toEqual([20]);
    expect(toasts.list[0].text).toBe('Corrigé : Créer le VLAN 20 sur SW1');
    await tick();
    expect(document.activeElement?.closest('#alert-list')).not.toBeNull();
    undoToast(toasts.list[0].id);
    expect(sw1(app.project!).vlanIds).toEqual([]);
  });

  it('les corrections ne sont essayées que liste ouverte', () => {
    open((p) => { sw1(p).vlanIds = []; });
    alertPanel.open = false;
    flushSync();
    // Chaque essai commence par une copie de l'équipement à corriger.
    const copies = vi.spyOn(globalThis, 'structuredClone');
    const tries = () => copies.mock.calls.filter(([x]) => (x as { hostname?: string } | null)?.hostname).length;
    sw1(app.project!).hostname = 'AUTRE';
    flushSync();
    expect(tries()).toBe(0);
    alertPanel.open = true;
    flushSync();
    expect(tries()).toBeGreaterThan(0);
    expect(button('Créer le VLAN 10 sur AUTRE')).toBeTruthy();
    copies.mockRestore();
  });

  it('alerte déjà réglée entre-temps : rien ne change', async () => {
    open((p) => { sw1(p).trunks[0].allowedVlans = [10]; });
    const b = button('Autoriser le VLAN 20 sur Gi0/1');
    sw1(app.project!).trunks[0].allowedVlans.push(20);
    b.click();
    expect(sw1(app.project!).trunks[0].allowedVlans).toEqual([10, 20]);
    expect(codes(validateProject(JSON.parse(JSON.stringify(app.project))))).toEqual([]);
    expect(toasts.list[0].text).toContain('déjà réglée');
    flushSync();
    expect(undoLabel()).not.toContain('Autoriser');
  });
});
