/** Texte d'un résultat, fonctions et tables comprises. */
const print = (x: unknown): string => JSON.stringify(x, (_, v) => (v instanceof Map || v instanceof Set ? [...v] : typeof v === 'function' ? String(v) : v)) ?? '';

/** Résultats gardés qui ne sont plus justes ; notés plutôt que levés : la validation rattrape les erreurs de ses contrôles. */
export const wrong: string[] = [];

let busy = false;
/** À poser dans audit.hit (model/memo.ts) : refait chaque résultat resservi ; un résultat périmé, ou modifié par celui qui l'a reçu, est noté dans wrong. */
export function recheck(kept: unknown, compute: () => unknown): void {
  if (busy) return;
  busy = true;
  try {
    const again = compute();
    // Seule table remplie au fur et à mesure, donc vide quand on la refait : l'usage des ports (ui/ports.ts), la seule aussi à ne contenir que du texte.
    if (again instanceof Map && !again.size && kept instanceof Map && [...kept.values()].every((v) => typeof v === 'string')) return;
    if (print(again) !== print(kept)) wrong.push(`${print(kept).slice(0, 200)} au lieu de ${print(again).slice(0, 200)}`);
  } finally {
    busy = false;
  }
}
