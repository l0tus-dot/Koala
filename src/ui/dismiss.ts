/**
 * Panneau déplié sous son bouton, les deux dans node : Échap, un clic à côté ou le focus qui sort le referment.
 * close(back) : back dit de rendre le focus au bouton. Appelé aussi panneau fermé : à close de ne rien faire alors.
 */
export function dismiss(close: (back: boolean) => void): (node: HTMLElement) => () => void {
  return (node) => {
    const outside = (e: PointerEvent) => { if (!node.contains(e.target as Node)) close(false); };
    // body : un clic dans le vide du panneau a retiré le focus.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && (e.target === document.body || node.contains(e.target as Node))) close(true); };
    // Sans relatedTarget, rien n'a pris le focus (clic dans le vide, fenêtre quittée) : le panneau reste.
    const leave = (e: FocusEvent) => { if (e.relatedTarget && !node.contains(e.relatedTarget as Node)) close(false); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', key);
    node.addEventListener('focusout', leave);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', key);
      node.removeEventListener('focusout', leave);
    };
  };
}
