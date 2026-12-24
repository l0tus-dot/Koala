import { cubicInOut, cubicOut } from 'svelte/easing';
import { fade, fly, slide, type TransitionConfig } from 'svelte/transition';

/**
 * Langage de mouvement : durées et courbes sont dans theme.css (--motion-*, --ease-*), lues ici pour ce que le CSS ne sait
 * pas faire seul. Mouvement réduit : ces durées valent 0 (theme.css), donc rien ne bouge, ici comme en CSS.
 */
export type Duration = '--motion-fast' | '--motion-base' | '--motion-slow' | '--motion-travel' | '--motion-step' | '--motion-step-max';

const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Durée en millisecondes ; 0 en mouvement réduit, ou sans feuille de style (tests). */
export function ms(name: Duration): number {
  const v = token(name);
  return (parseFloat(v) || 0) * (v.endsWith('ms') ? 1 : 1000);
}

/** Secousse d'un champ refusé, rejouée à chaque échec. Ni le focus ni la saisie ne sont touchés. */
export function shake(el: Element | null | undefined): void {
  const duration = ms('--motion-slow');
  if (!el || !duration) return;
  for (const a of el.getAnimations()) if (a.id === 'shake') a.cancel();
  el.animate({ translate: ['0', '-6px', '5px', '-3px', '2px', '0'] }, { id: 'shake', duration, easing: 'ease-out' });
}

const shown = new WeakSet<object>();

/**
 * Cascade des enfants déjà là quand la liste s'affiche ; un enfant ajouté ensuite n'est pas concerné. Délai total plafonné
 * (--motion-step-max). once : objet pour lequel la cascade ne se joue qu'une fois (le projet ouvert).
 */
export function cascade(list: HTMLElement, once?: object | null): void {
  if (once) {
    if (shown.has(once)) return;
    shown.add(once);
  }
  const duration = ms('--motion-base');
  if (!duration) return;
  const max = ms('--motion-step-max');
  const step = Math.min(ms('--motion-step'), max / Math.max(1, list.children.length - 1));
  [...list.children].forEach((el, i) => el.animate(
    { opacity: [0, 1], translate: ['0 8px', '0 0'] },
    { duration, delay: i * step, easing: token('--ease-out'), fill: 'backwards' },
  ));
}

/** Fait le changement, puis glisse chaque élément de sa place affichée (même en plein mouvement) à la nouvelle. */
export function glide(els: HTMLElement[], change: () => void): void {
  const duration = ms('--motion-base');
  if (!duration) return change();
  const before = els.map((el) => el.getBoundingClientRect());
  change();
  for (const el of els) for (const a of el.getAnimations()) if (a.id === 'glide') a.cancel();
  const after = els.map((el) => el.getBoundingClientRect());
  els.forEach((el, i) => {
    const [x, y] = [before[i].x - after[i].x, before[i].y - after[i].y];
    if (x || y) el.animate({ translate: [`${x}px ${y}px`, '0 0'] }, { id: 'glide', duration, easing: token('--ease-out') });
  });
}

/** Plaque d'un bouton choisi (son ::before) : elle vient de la place du précédent, from. */
export function slidePlate(el: HTMLElement, from: DOMRect): void {
  const duration = ms('--motion-base');
  const to = el.getBoundingClientRect();
  if (!duration || !to.width || !from.width) return;
  const start = `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.width / to.width}, ${from.height / to.height})`;
  el.animate({ transform: [start, 'none'] }, { duration, easing: token('--ease-out'), pseudoElement: '::before' });
}

/** Entrée ou sortie d'un élément (Svelte : interruptible, repart de l'état affiché). Durée nulle : rien à jouer. */
const play = (duration: number, build: (o: { duration: number; easing: (t: number) => number }) => TransitionConfig): TransitionConfig =>
  duration ? build({ duration, easing: cubicOut }) : { duration: 0 };

/** Déplie vers la hauteur réelle, puis laisse la hauteur libre : le contenu peut encore grandir. */
export const unfold = (node: Element): TransitionConfig => play(ms('--motion-base'), (o) => slide(node, o));
export const appear = (node: Element): TransitionConfig => play(ms('--motion-base'), (o) => fade(node, o));
export const rise = (node: Element): TransitionConfig => play(ms('--motion-base'), (o) => fly(node, { y: 24, ...o }));

/** Ligne de liste qui arrive ou s'en va : elle se tasse et s'efface, les suivantes glissent avec elle. */
export function collapse(node: HTMLElement): TransitionConfig {
  const duration = ms('--motion-slow');
  // Rien à jouer : pas de mesure, qui forcerait une mise en page.
  const height = duration && node.offsetHeight;
  return play(duration, (o) => ({
    ...o,
    // Départ doux : la carte glissée a le temps de sortir avant que sa place se referme.
    easing: cubicInOut,
    // La marge négative reprend l'espace entre deux lignes (gap) : rien ne saute à la fin.
    css: (t, u) => `height:${t * height}px;opacity:${t};margin-bottom:calc(${-u} * var(--row-gap, 0px))`,
  }));
}

/** Halo qui suit le pointeur : deux variables CSS écrites sur l'élément, aucun rendu Svelte. */
export function spotlight(el: HTMLElement): () => void {
  const move = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    el.style.setProperty('--spot-x', `${e.clientX - r.left}px`);
    el.style.setProperty('--spot-y', `${e.clientY - r.top}px`);
  };
  el.addEventListener('pointermove', move, { passive: true });
  return () => el.removeEventListener('pointermove', move);
}
