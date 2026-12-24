/*
 * Le schéma est recalculé à chaque touche, mais une touche n'y change presque rien. Rendre l'objet d'avant quand le nouveau dit la même
 * chose arrête là la mise à jour : ni les tracés, ni les étiquettes, ni les nœuds qui en dépendent ne sont refaits.
 */

/** Mêmes valeurs, à toute profondeur (objets simples et listes). */
export function equal(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => k in y && equal(x[k], y[k]));
}

/** next, avec les valeurs d'avant là où rien n'a changé ; old lui-même s'il dit la même chose, dans le même ordre. */
export function keepMap<K, V>(old: Map<K, V>, next: Map<K, V>, same: (a: V, b: V) => boolean = equal): Map<K, V> {
  let all = old.size === next.size;
  const order = old.keys();
  for (const [k, v] of next) {
    if (order.next().value !== k) all = false;
    const was = old.get(k);
    if (was !== undefined && same(was, v)) next.set(k, was);
    else all = false;
  }
  return all ? old : next;
}

/** Même chose pour une liste d'objets à identifiant. */
export function keepList<T extends { id: string }>(old: T[], next: T[]): T[] {
  const known = new Map(old.map((x) => [x.id, x]));
  const out = next.map((x) => { const was = known.get(x.id); return was && equal(was, x) ? was : x; });
  return out.length === old.length && out.every((x, i) => x === old[i]) ? old : out;
}
