import { ms } from './motion';

/** Déplacement avant lequel un appui reste un clic, et part de la largeur qui supprime. */
export const SLOP = 8;
const PART = 0.4;
/** Distance minimale dans tous les cas, et vitesse (px/ms) qui supprime avant le seuil. */
const MIN = 32;
const FLICK = 0.5;
/** Vitesse mesurée sur les derniers instants seulement : un doigt arrêté puis levé n'a plus d'élan. */
const WINDOW = 80;

/** Le geste relâché à dx, à la vitesse v (px/ms), supprime-t-il ? Un élan contraire au déplacement garde l'élément. */
export function dismisses(dx: number, v: number, width: number): boolean {
  if (Math.abs(dx) < MIN) return false;
  if (Math.abs(v) > FLICK) return Math.sign(v) === Math.sign(dx);
  return Math.abs(dx) >= width * PART;
}

/**
 * Glisser de côté pour supprimer, au doigt comme à la souris. L'élément suit le pointeur sans délai (translate) ; son parent
 * reçoit data-side (sens du geste) et data-swipe : « on » pendant le geste, « armed » dès qu'un relâchement supprimerait. ondismiss est appelé au
 * relâchement, sans attendre la sortie à l'écran. Le défilement vertical reste au navigateur (touch-action).
 */
export function swipe(el: HTMLElement, ondismiss: () => void): () => void {
  const row = el.parentElement!;
  let id: number | null = null;
  let start = { x: 0, y: 0, from: 0 };
  let dragging = false;
  let trail: { x: number; t: number }[] = [];
  let dx = 0;

  /** Position affichée, même au milieu d'un retour : le geste la reprend là, sans saut. */
  const current = () => parseFloat(getComputedStyle(el).translate) || 0;
  const speed = (now: number) => {
    const recent = trail.filter((p) => now - p.t <= WINDOW);
    const [a, b] = [recent[0], recent.at(-1)];
    return a && b && b.t > a.t ? (b.x - a.x) / (b.t - a.t) : 0;
  };

  function down(e: PointerEvent) {
    if (id !== null || e.button !== 0 || !e.isPrimary) return;
    id = e.pointerId;
    start = { x: e.clientX, y: e.clientY, from: 0 };
    trail = [{ x: e.clientX, t: e.timeStamp }];
    dragging = false;
  }
  function move(e: PointerEvent) {
    if (e.pointerId !== id) return;
    const x = e.clientX - start.x;
    if (!dragging) {
      if (Math.abs(x) < SLOP || Math.abs(x) <= Math.abs(e.clientY - start.y)) {
        // Geste vertical : il appartient au défilement.
        if (Math.abs(e.clientY - start.y) >= SLOP) id = null;
        return;
      }
      dragging = true;
      start = { x: e.clientX, y: e.clientY, from: current() };
      el.setPointerCapture?.(e.pointerId);
      el.style.transition = 'none';
    }
    trail.push({ x: e.clientX, t: e.timeStamp });
    if (trail.length > 20) trail.shift();
    dx = start.from + e.clientX - start.x;
    el.style.translate = `${dx}px`;
    row.dataset.side = dx < 0 ? 'left' : 'right';
    row.dataset.swipe = dismisses(dx, 0, el.offsetWidth) ? 'armed' : 'on';
  }
  function back() {
    el.style.transition = 'translate var(--motion-slow) var(--ease-spring)';
    el.style.translate = '';
    delete row.dataset.swipe;
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== id) return;
    id = null;
    if (!dragging) return;
    // Le clic qui suit un glissement n'ouvre pas la carte.
    const stop = (c: Event) => { c.preventDefault(); c.stopImmediatePropagation(); };
    el.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => el.removeEventListener('click', stop, { capture: true }));
    const v = speed(e.timeStamp);
    const width = el.offsetWidth;
    if (!dismisses(dx, v, width)) return back();
    // Sortie dans le sens et à la vitesse du geste.
    const left = Math.max(0, width * 1.1 - Math.abs(dx));
    el.style.transition = `translate ${Math.min(ms('--motion-base'), left / Math.max(Math.abs(v), 0.1))}ms linear`;
    el.style.translate = `${Math.sign(dx) * width * 1.1}px`;
    row.dataset.swipe = 'armed';
    ondismiss();
  }
  /** Retour fini : la carte retrouve ses propres transitions (survol). */
  function settled(e: TransitionEvent) {
    if (e.target === el && e.propertyName === 'translate' && !row.dataset.swipe) el.style.transition = '';
  }
  function cancel(e: PointerEvent) {
    if (e.pointerId !== id) return;
    id = null;
    if (dragging) back();
  }

  el.style.touchAction = 'pan-y';
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('transitionend', settled);
  // Suppression annulée pendant la sortie : la même ligne revient (Svelte), la carte aussi.
  row.addEventListener('introstart', back);
  return () => {
    el.removeEventListener('pointerdown', down);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', cancel);
    el.removeEventListener('transitionend', settled);
    row.removeEventListener('introstart', back);
  };
}
