import { beforeEach } from 'vitest';

/**
 * jsdom n'implémente pas showModal() ni close() de <dialog>. On imite le navigateur : showModal() ouvre en
 * modale, close() ferme et émet « close », Échap sur une modale ouverte émet « cancel » puis la ferme.
 * L'application peut ainsi n'utiliser que le comportement natif (pas de gestionnaire d'Échap à elle).
 * Réinstallé avant chaque test : certains tests remplacent ces méthodes puis les retirent.
 */
const modals = new WeakSet<HTMLDialogElement>();

function install() {
  const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
  if (typeof proto.showModal !== 'function') {
    proto.showModal = function (this: HTMLDialogElement) {
      if (this.hasAttribute('open')) throw new DOMException('Already open', 'InvalidStateError');
      this.setAttribute('open', '');
      modals.add(this);
    };
  }
  if (typeof proto.close !== 'function') {
    proto.close = function (this: HTMLDialogElement, value?: string) {
      if (!this.hasAttribute('open')) return;
      if (value !== undefined) this.returnValue = value;
      this.removeAttribute('open');
      modals.delete(this);
      this.dispatchEvent(new Event('close'));
    };
  }
}

let listening = false;
beforeEach(() => {
  install();
  if (listening) return;
  listening = true;
  // Échap : la dernière modale ouverte reçoit « cancel » (annulable), puis se ferme.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].filter((d) => modals.has(d)).at(-1);
    if (!open) return;
    if (open.dispatchEvent(new Event('cancel', { cancelable: true }))) open.close();
  });
});
