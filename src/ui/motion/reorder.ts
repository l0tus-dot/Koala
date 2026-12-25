import { flushSync } from 'svelte';
import { glide } from './motion';
import { SLOP } from './swipe';

/** Bande, près des bords de la zone visible, où la liste défile d'elle-même ; et sa vitesse au bord (px/ms). */
const EDGE = 48;
const SPEED = 0.9;

interface Spot { x: number; y: number }

/** Emplacement le plus proche d'un point : vaut pour une colonne aux cartes inégales comme pour une grille. */
export function nearest(spots: Spot[], x: number, y: number): number {
  const far = spots.map((s) => Math.hypot(s.x - x, s.y - y));
  return far.indexOf(Math.min(...far));
}

export type Step = 'grab' | 'move' | 'drop' | 'cancel';
interface Options {
  /** Dépose l'élément de rang from au rang to ; false si l'ordre n'a pas pu être gardé. */
  onmove: (from: number, to: number) => boolean;
  /** Étape d'un déplacement au clavier, à annoncer ; from : rang de départ, at : rang actuel. */
  onstep: (step: Step, from: number, at: number) => void;
}

const clamp = (v: number, of: number[]) => Math.max(Math.min(...of), Math.min(Math.max(...of), v));

/**
 * Réordonner une liste : à la souris, en tirant une carte vers le haut ou le bas (de côté, c'est swipe) ou sa poignée (.grip) ;
 * au doigt, par la poignée seulement, le reste de la carte fait défiler ; au clavier, depuis la poignée.
 * Pendant le geste, seul l'ordre à l'écran change (CSS order) : le DOM, le focus et les données attendent le dépôt.
 * La ligne saisie reçoit data-drag et reste à l'emplacement de dépôt ; c'est sa carte qui suit le pointeur.
 */
export function reorder(list: HTMLElement, { onmove, onstep }: Options): () => void {
  /** Appui en cours : start est replacé quand le geste commence, pour que la carte parte sans saut. */
  let press: { id: number; li: HTMLElement; grip: boolean; start: Spot; now: Spot; dragged: boolean; stop: AbortController } | null = null;
  let held: { li: HTMLElement; items: HTMLElement[]; rest: HTMLElement[]; spots: Spot[]; from: number; at: number } | null = null;
  let frame = 0;

  const card = (li: HTMLElement) => li.querySelector<HTMLElement>('.card')!;
  const grip = (li: HTMLElement) => li.querySelector<HTMLElement>('.grip');

  /** Liste changée depuis la saisie (Ctrl+Z) : les rangs ne veulent plus rien dire. */
  const same = (items: HTMLElement[]) => items.length === list.children.length && items.every((el, i) => el === list.children[i]);

  function grab(li: HTMLElement): boolean {
    const items = [...list.children] as HTMLElement[];
    // Une ligne arrive ou s'en va encore (hauteur animée) : les emplacements ne sont pas stables.
    if (items.some((el) => el.inert || el.getAnimations?.().some((a) => (a.effect as KeyframeEffect).getKeyframes().some((k) => 'height' in k)))) return false;
    const from = items.indexOf(li);
    const rest = items.filter((el) => el !== li);
    rest.forEach((el, i) => (el.style.order = `${2 * i + 1}`));
    // Chaque emplacement est mesuré en y posant la ligne : hauteurs inégales et grille comprises.
    const spots = items.map((_, i) => {
      li.style.order = `${2 * i}`;
      return { x: li.offsetLeft, y: li.offsetTop };
    });
    li.style.order = `${2 * from}`;
    li.dataset.drag = '';
    // Un retour de swipe en cours ferait traîner la carte derrière le pointeur.
    card(li).style.transition = 'none';
    held = { li, items, rest, spots, from, at: from };
    return true;
  }

  function to(at: number) {
    if (!held || at === held.at) return;
    const { li, rest } = held;
    held.at = at;
    glide(rest, () => (li.style.order = `${2 * at}`));
  }

  /** Fin du déplacement ; commit : dépose ici, sinon tout revient. Renvoie l'étape atteinte. */
  function end(commit: boolean): Step {
    if (!held) return 'cancel';
    const { li, items, rest, from, at } = held;
    held = null;
    cancelAnimationFrame(frame);
    let done = commit && same(items);
    const focused = document.activeElement as HTMLElement | null;
    glide([...rest, card(li)], () => {
      for (const el of items) el.style.order = '';
      delete li.dataset.drag;
      card(li).style.translate = card(li).style.transition = '';
      if (done && at !== from) {
        done = onmove(from, at);
        flushSync();
      }
    });
    // Une ligne déplacée dans le DOM perd le focus.
    if (focused && list.contains(focused) && document.activeElement !== focused) focused.focus({ preventScroll: true });
    // La carte reste au-dessus des autres le temps de se poser.
    const landing = card(li).getAnimations?.().find((a) => a.id === 'glide');
    if (landing) {
      li.dataset.drop = '';
      landing.onfinish = landing.oncancel = () => delete li.dataset.drop;
    }
    return done ? 'drop' : 'cancel';
  }

  /** À chaque image : défilement au bord, carte sous le pointeur, emplacement le plus proche. */
  function follow(scroller: HTMLElement, top0: number) {
    let last = performance.now();
    const loop = (t: number) => {
      if (!held || !press) return;
      const { spots, from, li } = held;
      const { start, now } = press;
      const page = scroller === document.documentElement;
      const box = scroller.getBoundingClientRect();
      const top = page ? 0 : Math.max(0, box.top);
      const bottom = page ? innerHeight : Math.min(innerHeight, box.bottom);
      const { top: first, bottom: end } = list.getBoundingClientRect();
      const up = first < top ? Math.min(0, now.y - top - EDGE) : 0;
      const down = end > bottom ? Math.max(0, now.y - bottom + EDGE) : 0;
      const push = (clamp(up + down, [-EDGE, EDGE]) / EDGE) * SPEED * Math.min(50, t - last);
      last = t;
      if (push) scroller.scrollTop += Math.sign(push) * Math.ceil(Math.abs(push));
      // Bornée aux emplacements : la carte ne sort pas de la liste et n'allonge pas la page.
      const x = clamp(spots[from].x + now.x - start.x, spots.map((s) => s.x));
      const y = clamp(spots[from].y + now.y - start.y + scroller.scrollTop - top0, spots.map((s) => s.y));
      to(nearest(spots, x, y));
      card(li).style.translate = `${x - spots[held.at].x}px ${y - spots[held.at].y}px`;
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
  }

  function down(e: PointerEvent) {
    if (press || e.button !== 0 || !e.isPrimary) return;
    const target = e.target as Element;
    const li = target.closest<HTMLElement>('li');
    const byGrip = !!target.closest('.grip');
    if (!li || (!byGrip && e.pointerType !== 'mouse')) return;
    end(false);
    const at = { x: e.clientX, y: e.clientY };
    const stop = new AbortController();
    press = { id: e.pointerId, li, grip: byGrip, start: at, now: at, dragged: false, stop };
    const on = { signal: stop.signal };
    addEventListener('pointermove', move, on);
    addEventListener('pointerup', up, on);
    addEventListener('pointercancel', up, on);
    addEventListener('keydown', escape, { ...on, capture: true });
  }
  function release() {
    press?.stop.abort();
    press = null;
  }
  function move(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return;
    // Bouton relâché hors de la page (autre fenêtre) : personne ne nous l'a dit, on abandonne.
    if (e.pointerType === 'mouse' && !e.buttons) {
      release();
      end(false);
      return;
    }
    press.now = { x: e.clientX, y: e.clientY };
    if (press.dragged) return;
    const [x, y] = [Math.abs(e.clientX - press.start.x), Math.abs(e.clientY - press.start.y)];
    // Même partage que swipe : de côté, la carte se supprime.
    if (!press.grip && x >= SLOP && x > y) return release();
    if ((press.grip ? Math.hypot(x, y) : y) < SLOP || !grab(press.li)) return;
    press.dragged = true;
    press.start = press.now;
    press.li.setPointerCapture(e.pointerId);
    let scroller = list.parentElement;
    while (scroller && scroller !== document.body && !(/auto|scroll/.test(getComputedStyle(scroller).overflowY) && scroller.scrollHeight > scroller.clientHeight))
      scroller = scroller.parentElement;
    if (!scroller || scroller === document.body) scroller = document.documentElement;
    follow(scroller, scroller.scrollTop);
  }
  function up(e: PointerEvent) {
    if (!press || e.pointerId !== press.id) return;
    const { dragged } = press;
    release();
    if (!dragged) return;
    // Le clic qui suit un déplacement n'ouvre pas la carte.
    const stop = (c: Event) => { c.preventDefault(); c.stopImmediatePropagation(); };
    addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', stop, { capture: true }));
    end(e.type === 'pointerup');
  }
  function escape(e: KeyboardEvent) {
    if (e.key !== 'Escape' || !held) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    end(false);
  }

  function step(li: HTMLElement) {
    if (!held) {
      if (grab(li)) onstep('grab', held!.from, held!.at);
      return;
    }
    const { from, at } = held;
    onstep(end(true), from, at);
    grip(li)?.focus();
  }
  function keydown(e: KeyboardEvent) {
    const li = (e.target as Element).closest('.grip')?.closest<HTMLElement>('li');
    if (!li || press) return;
    const way = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
    if (e.key === ' ' || e.key === 'Enter') {
      if (!e.repeat) step(li);
    } else if (held && (e.key === 'Escape' || (way && !same(held.items)))) {
      const { from } = held;
      onstep(end(false), from, from);
    } else if (held && way) {
      to(clamp(held.at + way, [0, held.items.length - 1]));
      onstep('move', held.from, held.at);
      li.scrollIntoView?.({ block: 'nearest' });
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
  function keyup(e: KeyboardEvent) {
    // Firefox : Espace relâché cliquerait encore la poignée.
    if (e.key === ' ' && (e.target as Element).closest('.grip')) e.preventDefault();
  }
  function click(e: MouseEvent) {
    const li = (e.target as Element).closest('.grip')?.closest<HTMLElement>('li');
    if (!li) return;
    // Lecteur d'écran (clic sans pointeur) : saisir ou déposer. Sinon la poignée laisse passer le clic à la carte.
    if (e.detail === 0) step(li);
    else card(li).click();
  }
  function focusout() {
    if (!held || press) return;
    const was = held;
    // Un instant plus tard : si le focus part parce que la liste disparaît, il n'y a plus rien à dire, ni le droit de changer l'écran.
    queueMicrotask(() => { if (held === was) onstep(end(false), was.from, was.from); });
  }

  list.addEventListener('pointerdown', down);
  list.addEventListener('keydown', keydown);
  list.addEventListener('keyup', keyup);
  list.addEventListener('click', click);
  list.addEventListener('focusout', focusout);
  return () => {
    release();
    end(false);
    list.removeEventListener('pointerdown', down);
    list.removeEventListener('keydown', keydown);
    list.removeEventListener('keyup', keyup);
    list.removeEventListener('click', click);
    list.removeEventListener('focusout', focusout);
  };
}
