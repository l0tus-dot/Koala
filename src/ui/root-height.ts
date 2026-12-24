/** Hauteurs à écrire, réunies : une variable posée sur <html> fait revoir les styles de toute la page. */
const waiting = new Map<string, string>();
function write(): void {
  const { style } = document.documentElement;
  for (const [name, value] of waiting) if (style.getPropertyValue(name) !== value) style.setProperty(name, value);
  waiting.clear();
}

/** Tient une variable CSS de la page à la hauteur réelle de el. Renvoie de quoi arrêter. */
export function followHeight(el: HTMLElement, name: `--${string}`): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {};
  const set = () => {
    waiting.set(name, `${el.offsetHeight}px`);
    queueMicrotask(write);
  };
  const observer = new ResizeObserver(set);
  observer.observe(el);
  set();
  return () => observer.disconnect();
}
