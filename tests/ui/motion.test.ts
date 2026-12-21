import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App.svelte';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import { shake } from '../../src/ui/motion/motion';
import { dismisses, swipe } from '../../src/ui/motion/swipe';
import Ticker, { places } from '../../src/ui/motion/Ticker.svelte';
import { clearToasts, closeToast, pauseToasts, toast, TOAST_TIME, toasts, undoToast } from '../../src/ui/motion/toasts.svelte';
import { app, closeProject, deleteDevice, hasChanges, markSaved, openProject, projectSnapshot, removeDevice, selectDevice, showPlan } from '../../src/ui/state.svelte';

afterEach(() => {
  cleanup();
  clearToasts();
  pauseToasts(false);
  document.documentElement.removeAttribute('style');
  vi.useRealTimers();
});

describe('glisser pour supprimer', () => {
  it('seuil de distance, élan, et élan contraire', () => {
    expect(dismisses(79, 0, 200)).toBe(false);
    expect(dismisses(80, 0, 200)).toBe(true);
    expect(dismisses(-80, 0, 200)).toBe(true);
    expect(dismisses(40, 0.8, 200)).toBe(true);
    expect(dismisses(-40, -0.8, 200)).toBe(true);
    expect(dismisses(150, -0.8, 200)).toBe(false);
    expect(dismisses(20, 3, 200)).toBe(false);
    expect(dismisses(30, 0, 60)).toBe(false);
  });

  function card() {
    const li = document.createElement('li');
    const el = li.appendChild(document.createElement('button'));
    document.body.append(li);
    Object.defineProperty(el, 'offsetWidth', { value: 200 });
    const gone = vi.fn();
    const stop = swipe(el, gone);
    let t = 0;
    const send = (type: string, x: number, y = 0, dt = 100) => {
      const e = new PointerEvent(type, { clientX: x, clientY: y, pointerId: 1, isPrimary: true, button: 0, bubbles: true, cancelable: true });
      Object.defineProperty(e, 'timeStamp', { value: (t += dt) });
      el.dispatchEvent(e);
    };
    return { li, el, gone, stop, send };
  }

  it('sous le seuil : revient, sans supprimer ; au-delà : annoncé avant le relâchement, puis supprimé', () => {
    const { li, el, gone, send } = card();
    send('pointerdown', 0); send('pointermove', 10); send('pointermove', 60);
    expect(el.style.translate).toBe('50px');
    expect(li.dataset.swipe).toBe('on');
    send('pointerup', 60);
    expect([el.style.translate, li.dataset.swipe, gone.mock.calls.length]).toEqual(['', undefined, 0]);
    send('pointerdown', 0); send('pointermove', -10); send('pointermove', -120);
    expect(li.dataset.swipe).toBe('armed');
    expect(gone).not.toHaveBeenCalled();
    send('pointerup', -120);
    expect(gone).toHaveBeenCalledTimes(1);
    expect(el.style.translate).toBe('-220px');
  });

  it('geste vertical laissé au défilement ; geste annulé par le système : la carte revient', () => {
    const { el, gone, send } = card();
    send('pointerdown', 0); send('pointermove', 5, 40); send('pointermove', 150, 45); send('pointerup', 150, 45);
    expect(el.style.translate).toBe('');
    send('pointerdown', 0); send('pointermove', 10); send('pointermove', 150); send('pointercancel', 150);
    expect(el.style.translate).toBe('');
    expect(gone).not.toHaveBeenCalled();
  });

  it('démontée : plus aucune réaction', () => {
    const { el, gone, send, stop } = card();
    stop();
    send('pointerdown', 0); send('pointermove', 10); send('pointermove', 150); send('pointerup', 150);
    expect([el.style.translate, gone.mock.calls.length]).toEqual(['', 0]);
  });
});

describe('annuler la suppression d’un équipement', () => {
  let ids: string[];
  const order = () => app.project!.devices.map((d) => d.id);
  beforeEach(() => {
    const p = newProject('Annulation', 'project');
    p.devices = [newRouter('R1'), newSwitch('SW1'), newSwitch('SW2'), newSwitch('SW3')];
    ids = p.devices.map((d) => d.id);
    const [r, a, b] = p.devices;
    if (r.kind === 'router') r.interfaces[0] = { iface: 'Gi0/0', ip: '', description: '', link: { deviceId: a.id, iface: 'Gi0/1' } };
    if (a.kind === 'switch') a.trunks.push({ iface: 'Gi0/1', allowedVlans: [], link: { deviceId: r.id, iface: 'Gi0/0' } } as never);
    if (b.kind === 'switch') b.trunks.push({ iface: 'Gi0/2', allowedVlans: [], link: { deviceId: a.id, iface: 'Gi0/2' } } as never);
    openProject(p);
    markSaved(projectSnapshot()!);
  });

  // Toutes les suites de trois suppressions, annulées dans tous les ordres.
  const perms = (l: number[]): number[][] => (l.length < 2 ? [l] : l.flatMap((x, i) => perms(l.filter((_, j) => j !== i)).map((r) => [x, ...r])));
  it('trois suppressions annulées dans n’importe quel ordre : places, données et liens d’origine', () => {
    const before = JSON.stringify(projectSnapshot());
    for (const three of [[0, 1, 2], [1, 2, 3], [0, 2, 3], [0, 1, 3]]) {
      for (const del of perms(three)) {
        for (const back of perms([0, 1, 2])) {
          const undo = del.map((i) => removeDevice(ids[i]));
          expect(order()).toHaveLength(1);
          back.forEach((i) => undo[i]());
          expect(order(), `${del} / ${back}`).toEqual(ids);
          expect(hasChanges(), `${del} / ${back}`).toBe(false);
        }
      }
    }
    expect(JSON.parse(JSON.stringify(projectSnapshot()))).toEqual(JSON.parse(before));
  });

  it('un lien choisi entre-temps n’est pas écrasé ; un équipement revenu ne pointe pas vers un absent', () => {
    const [r, a, , c] = ids;
    const undoA = removeDevice(a);
    const router = app.project!.devices.find((d) => d.id === r)!;
    if (router.kind === 'router') router.interfaces[0].link = { deviceId: c, iface: 'Gi0/1' };
    undoA();
    if (router.kind === 'router') expect(router.interfaces[0].link!.deviceId).toBe(c);
    const undoB = removeDevice(ids[2]);
    removeDevice(a);
    undoB();
    expect(JSON.stringify(app.project!.devices)).not.toContain(a);
  });

  it('après une navigation : l’équipement revient sans quitter la page ; projet fermé : le message s’en va', async () => {
    selectDevice(ids[1]);
    deleteDevice(ids[1]);
    showPlan();
    undoToast(toasts.list[0].id);
    expect([order(), app.view]).toEqual([ids, 'plan']);
    deleteDevice(ids[1]);
    const undo = toasts.list[0].undo!;
    closeProject();
    expect(toasts.list).toEqual([]);
    undo();
    expect(app.project).toBeNull();
  });

  it('touche Suppr : focus sur la voisine, annonce unique, Ctrl+Z ramène l’équipement et le focus', async () => {
    render(App);
    const card = (id: string) => document.querySelector<HTMLElement>(`.card[data-device-id="${id}"]`);
    card(ids[1])!.focus();
    await fireEvent.keyDown(card(ids[1])!, { key: 'Delete' });
    await tick();
    expect(document.activeElement).toBe(card(ids[2]));
    expect(screen.getByRole('log').textContent).toBe('SW1 supprimé. Ctrl+Z pour annuler.');
    await fireEvent.keyDown(document.activeElement!, { key: 'z', ctrlKey: true });
    await tick();
    expect(order()).toEqual(ids);
    expect(document.activeElement).toBe(card(ids[1]));
  });
});

describe('messages empilés', () => {
  beforeEach(() => void vi.useFakeTimers());
  it('la pause garde le temps restant de chacun', () => {
    toast('un');
    vi.advanceTimersByTime(5000);
    toast('deux');
    vi.advanceTimersByTime(1000);
    pauseToasts(true);
    vi.advanceTimersByTime(60000);
    toast('trois');
    expect(toasts.list.map((t) => t.text)).toEqual(['trois', 'deux', 'un']);
    pauseToasts(false);
    vi.advanceTimersByTime(1999);
    expect(toasts.list).toHaveLength(3);
    vi.advanceTimersByTime(1);
    expect(toasts.list.map((t) => t.text)).toEqual(['trois', 'deux']);
    vi.advanceTimersByTime(5000);
    expect(toasts.list.map((t) => t.text)).toEqual(['trois']);
    vi.advanceTimersByTime(TOAST_TIME);
    expect(toasts.list).toEqual([]);
  });

  it('rafale : aucun perdu, aucun minuteur oublié ; annuler n’agit qu’une fois', () => {
    const undo = vi.fn();
    for (let i = 0; i < 30; i++) toast(`n° ${i}`, undo);
    expect(toasts.list).toHaveLength(30);
    const { id } = toasts.list[3];
    undoToast(id);
    undoToast(id);
    expect(undo).toHaveBeenCalledTimes(1);
    closeToast(toasts.list[0].id);
    clearToasts();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('au démontage, la pause ne reste pas bloquée', async () => {
    const { unmount } = render(App);
    toast('un');
    await tick();
    await fireEvent.focusIn(screen.getByRole('region', { name: 'Messages' }));
    unmount();
    vi.advanceTimersByTime(TOAST_TIME);
    expect(toasts.list).toEqual([]);
  });
});

describe('nombre qui défile', () => {
  it('places : négatif, décimales, milliers ; les unités gardent leur colonne', () => {
    const at = (n: number, place: number) => places(n).find((p) => p.place === place)?.char;
    expect([at(-9, 0), at(-9, 1), at(10, 0), at(3.25, 0), at(3.25, -2), at(3.25, -3)]).toEqual(['9', '-', '0', '3', '2', '5']);
    expect(places(1234).map((p) => p.char).join('')).toBe(new Intl.NumberFormat('fr-FR').format(1234));
  });

  it('mises à jour rapprochées : seule la valeur finale est dans le texte', async () => {
    const { container, rerender } = render(Ticker, { value: 9 });
    for (const value of [10, 250, -3, 1204]) await rerender({ value });
    expect(container.textContent).toBe(new Intl.NumberFormat('fr-FR').format(1204));
    expect([...container.querySelectorAll<HTMLElement>('.digit')].map((d) => d.style.getPropertyValue('--n')).join('')).toBe('1204');
  });
});

it('secousse : rejouée à chaque échec, sans toucher au focus ni à la saisie ; rien en mouvement réduit', () => {
  const input = document.body.appendChild(document.createElement('input'));
  const running: { id: string; cancel: () => void }[] = [];
  const cancel = vi.fn();
  input.getAnimations = () => running as never;
  input.animate = vi.fn((_, o: KeyframeAnimationOptions) => void running.push({ id: o.id!, cancel })) as never;
  input.value = '4095';
  input.focus();
  shake(input);
  expect(input.animate).not.toHaveBeenCalled();
  document.documentElement.style.setProperty('--motion-slow', '320ms');
  shake(input);
  shake(input);
  expect(input.animate).toHaveBeenCalledTimes(2);
  expect(cancel).toHaveBeenCalledTimes(1);
  expect([document.activeElement, input.value]).toEqual([input, '4095']);
});
