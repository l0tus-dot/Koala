import { flushSync, tick } from 'svelte';
import { fireEvent, render } from '@testing-library/svelte';
import { vi } from 'vitest';
import App from '../../../src/App.svelte';
import type { Project } from '../../../src/model/types';
import { app, openProject } from '../../../src/ui/state.svelte';

/**
 * Ce que jsdom ne fait pas et que le tableau du schéma mesure : tailles, éléments sous le pointeur, dessin SVG.
 * Tailles fixes : le placement au pixel près reste vérifié dans un vrai navigateur (e2e/schema.spec.ts).
 */
export function installBoard(): void {
  class Observer {
    constructor(private cb: ResizeObserverCallback) {}
    observe(target: Element) { queueMicrotask(() => this.cb([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver)); }
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal('ResizeObserver', Observer);
  vi.stubGlobal('DOMMatrixReadOnly', class { m22: number; constructor(t?: string) { this.m22 = Number(t?.match(/scale\(([\d.]+)\)/)?.[1] ?? 1); } });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('svelte-flow__node') ? 160 : 1000; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('svelte-flow__node') ? 60 : 700; });
  Object.assign(SVGElement.prototype, {
    getBBox: () => ({ x: 0, y: 0, width: 40, height: 12 }),
    getTotalLength: () => 100,
    getPointAtLength: (n: number) => ({ x: n, y: n }),
  });
  document.elementsFromPoint = () => [];
  // Mouvements finis aussitôt.
  Element.prototype.animate = function () {
    const a = { cancel() {}, finished: Promise.resolve(), currentTime: 0, onfinish: null as null | (() => void) };
    setTimeout(() => a.onfinish?.(), 0);
    return a as unknown as Animation;
  };
}

export const wait = (n = 30) => new Promise((r) => setTimeout(r, n));

export async function openBoard(p: Project): Promise<void> {
  openProject(p);
  app.view = 'schema';
  render(App);
  flushSync();
  await wait();
  await tick();
}

export const node = (name: string) => [...document.querySelectorAll<HTMLElement>('.svelte-flow__node')].find((n) => n.textContent!.includes(name))!;
export const panel = () => document.querySelector<HTMLElement>('aside[aria-labelledby="schema-panel-title"]')!;
export async function press(el: Element, init: MouseEventInit = {}): Promise<void> {
  await fireEvent.click(el, init);
  await wait(5);
  flushSync();
}
export const button = (name: string | RegExp, root: ParentNode = document) => {
  const b = [...root.querySelectorAll<HTMLElement>('button')].find((x) => {
    const said = (x.getAttribute('aria-label') ?? x.textContent ?? '').replace(/\s+/g, ' ').trim();
    return typeof name === 'string' ? said === name : name.test(said);
  });
  if (!b) throw new Error(`Bouton introuvable : ${name}`);
  return b;
};
/** Liste déroulante trouvée par son étiquette ou son aria-label. */
export const list = (label: RegExp, root: ParentNode = document) => {
  const s = [...root.querySelectorAll('select')].find((x) => label.test(x.getAttribute('aria-label') ?? x.labels[0]?.textContent ?? ''));
  if (!s) throw new Error(`Liste introuvable : ${label}`);
  return s;
};
export async function choose(s: HTMLSelectElement, text: string | RegExp): Promise<void> {
  const o = [...s.options].find((x) => (typeof text === 'string' ? x.text.trim() === text : text.test(x.text)));
  if (!o) throw new Error(`Choix introuvable : ${text} parmi ${[...s.options].map((x) => x.text).join(', ')}`);
  s.value = o.value;
  await fireEvent.change(s);
  await wait(5);
  flushSync();
}
export async function key(el: Element, k: string, init: KeyboardEventInit = {}): Promise<void> {
  await fireEvent.keyDown(el, { key: k, ...init });
  await wait(5);
  flushSync();
}
/** Ce que le pointeur a sous lui : jsdom ne calcule pas les positions. */
export function under(el: Element | null): void {
  document.elementsFromPoint = () => (el ? [el] : []);
  document.elementFromPoint = () => el;
}
export const jack = (name: string, port: string) => node(name).querySelector<HTMLElement>(`[data-port="${port}"]`)!;
/** Glisser d'un élément à un autre, avec la souris. */
export async function drag(from: Element, to: Element | null, zone: Element): Promise<void> {
  under(from);
  await fireEvent.pointerDown(from, { button: 0, clientX: 10, clientY: 10 });
  under(to);
  await fireEvent.pointerMove(zone, { clientX: 60, clientY: 60 });
  await fireEvent.pointerMove(zone, { clientX: 80, clientY: 80 });
  await fireEvent.pointerUp(to ?? zone, { clientX: 80, clientY: 80 });
  await wait(5);
  flushSync();
}
