/** Survol avant l'ouverture de la bulle d'un VLAN : assez long pour qu'un simple passage de la souris n'ouvre rien. */
export const VLAN_BUBBLE_DELAY = 500;

const MARGIN = 8;
const GAP = 6;

/** Place une bulle (position: fixed) contre un élément, sous lui ou au-dessus, de l'autre côté s'il n'y a pas la place, toujours dans la fenêtre. */
export function bubblePosition(anchor: Element, bubble: Element, prefer: 'below' | 'above' = 'below'): { top: number; left: number } {
  const b = anchor.getBoundingClientRect();
  const t = bubble.getBoundingClientRect();
  const vw = window.innerWidth;
  const below = b.bottom + GAP;
  const above = b.top - GAP - t.height;
  const fitsBelow = below + t.height <= window.innerHeight - MARGIN;
  const fitsAbove = above >= MARGIN;
  const y = prefer === 'above' ? (fitsAbove || !fitsBelow ? above : below) : (fitsBelow || !fitsAbove ? below : above);
  let x = b.left;
  if (x + t.width > vw - MARGIN) x = b.right - t.width;
  x = Math.max(MARGIN, Math.min(x, vw - MARGIN - t.width));
  return { top: Math.max(MARGIN, y), left: x };
}
