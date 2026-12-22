/**
 * Messages de passage, empilés en bas à droite (ToastStack.svelte). Le temps restant de chacun est gardé : la pause (survol,
 * focus, onglet caché) l'arrête, la reprise continue où il en était.
 */
export interface Toast {
  id: number;
  text: string;
  /** Annulation proposée ; run est appelé une seule fois, et le message s'en va. */
  undo?: () => void;
}

export const TOAST_TIME = 8000;

/** Du plus récent au plus ancien. */
export const toasts: { list: Toast[] } = $state({ list: [] });
const timers = new Map<number, { left: number; since: number; handle?: ReturnType<typeof setTimeout> }>();
let paused = false;
let next = 1;

function run(id: number) {
  const t = timers.get(id)!;
  t.since = Date.now();
  t.handle = setTimeout(() => closeToast(id), t.left);
}

export function toast(text: string, undo?: () => void): number {
  const id = next++;
  toasts.list.unshift({ id, text, undo });
  timers.set(id, { left: TOAST_TIME, since: 0 });
  if (!paused) run(id);
  return id;
}

export function closeToast(id: number): void {
  clearTimeout(timers.get(id)?.handle);
  timers.delete(id);
  toasts.list = toasts.list.filter((t) => t.id !== id);
}

export function undoToast(id: number): void {
  const t = toasts.list.find((x) => x.id === id);
  closeToast(id);
  t?.undo?.();
}

export function pauseToasts(on: boolean): void {
  if (on === paused) return;
  paused = on;
  for (const [id, t] of timers) {
    if (!on) run(id);
    else {
      clearTimeout(t.handle);
      t.left -= Date.now() - t.since;
    }
  }
}

/** Projet fermé ou remplacé : ses annulations n'ont plus d'objet. */
export function clearToasts(): void {
  for (const t of toasts.list) closeToast(t.id);
}
