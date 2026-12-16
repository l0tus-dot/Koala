/** Chemins des valeurs qui diffèrent entre deux états JSON (« devices[1].acls[0].rules »). */
export function changedPaths(a: unknown, b: unknown, at = ''): string[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return [at];
  if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) return [at];
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].flatMap((k) => changedPaths((a as never)[k], (b as never)[k], Array.isArray(a) ? `${at}[${k}]` : at ? `${at}.${k}` : k));
}
