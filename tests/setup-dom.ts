import { afterEach, beforeEach, expect } from 'vitest';
import { audit } from '../src/model/memo';
import { recheck, wrong } from './model/recheck';

// Avant que l'application soit lue : sans cela, chaque test commencerait sur la préconfiguration de la première visite (welcome.test.ts).
localStorage.setItem('koala:preconfiguration', '1');

/**
 * jsdom n'implémente pas showModal() ni close() de <dialog>. On imite le navigateur d'aussi près que les
 * tests en ont besoin :
 * - showModal() ouvre en modale ; tant qu'une fenêtre est ouverte, le reste de la page est inerte :
 *   focus() sur un élément hors de la fenêtre est ignoré ;
 * - close() ferme, rend le focus à l'élément qui l'avait à l'ouverture, et émet « close » plus tard
 *   (tâche suivante), comme le navigateur ;
 * - Échap sur une modale ouverte émet « cancel » (annulable), puis la ferme.
 * L'application peut ainsi n'utiliser que le comportement natif (pas de gestionnaire d'Échap à elle).
 * Réinstallé avant chaque test : certains tests remplacent ces méthodes puis les retirent.
 */
const opener = new WeakMap<HTMLDialogElement, Element | null>();
// Vrai minuteur gardé au chargement : sous vi.useFakeTimers(), « close » arrive quand même.
const realSetTimeout = globalThis.setTimeout;

function install() {
  const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
  if (typeof proto.showModal !== 'function') {
    proto.showModal = function (this: HTMLDialogElement) {
      if (this.hasAttribute('open')) throw new DOMException('Already open', 'InvalidStateError');
      opener.set(this, document.activeElement);
      this.setAttribute('open', '');
    };
  }
  if (typeof proto.close !== 'function') {
    proto.close = function (this: HTMLDialogElement, value?: string) {
      if (!this.hasAttribute('open')) return;
      if (value !== undefined) this.returnValue = value;
      this.removeAttribute('open');
      const back = opener.get(this);
      opener.delete(this);
      if (back instanceof HTMLElement && back.isConnected) back.focus();
      // Fenêtre démontée entre-temps (fin d'un test) : pas d'événement qui fuirait dans le test suivant.
      realSetTimeout(() => { if (this.isConnected) this.dispatchEvent(new Event('close')); }, 0);
    };
  }
}

let patched = false;
beforeEach(() => {
  install();
  if (patched) return;
  patched = true;
  // Page inerte derrière une fenêtre ouverte : le focus ne peut pas en sortir.
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
    const open = [...document.querySelectorAll('dialog[open]')];
    if (open.length && !open.some((d) => d.contains(this))) return;
    focus.call(this, options);
  };
  // Échap : la dernière fenêtre ouverte reçoit « cancel » (annulable), puis se ferme.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].at(-1);
    if (!open) return;
    if (open.dispatchEvent(new Event('cancel', { cancelable: true }))) open.close();
  });
});

// Calculs gardés : aucun écran ne doit modifier ce qu'il a reçu, ni recevoir un résultat périmé.
beforeEach(() => { audit.hit = recheck; });
afterEach(() => { expect(wrong.splice(0), 'résultats gardés devenus faux').toEqual([]); });
