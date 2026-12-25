import type { Device, Host, Project, Vlan } from './types';

/*
 * Mémoire des calculs. Une copie du projet qui ne changera plus (settle) garde ce qu'on en a tiré : à la modification
 * suivante, seul l'équipement modifié est recalculé. Un projet vivant (proxy des formulaires, objet d'un test) n'est jamais gardé.
 */

/** Objet qui ne change plus → son âge : 0, pour toujours ; sinon, le numéro du passage (during) pendant lequel il est stable. */
const settled = new WeakMap<object, number>();
let passes = 0;

const parts = (p: Project): object[] => [p, p.vlans, ...p.devices, ...(p.hosts ?? [])];

/** Ce projet et ses éléments ne seront plus jamais modifiés. */
export function settle(p: Project): Project {
  for (const x of parts(p)) settled.set(x, 0);
  return p;
}

/** Le temps de run, ce projet ne change pas : ce qui en est calculé sert plusieurs fois, puis est oublié. */
export function during<T>(p: Project, run: () => T): T {
  const mine = parts(p).filter((x) => !settled.has(x));
  if (!mine.length) return run();
  passes++;
  for (const x of mine) settled.set(x, passes);
  try {
    return run();
  } finally {
    for (const x of mine) settled.delete(x);
  }
}

/** Résultat gardé pour un objet, avec les autres objets dont il dépend : le plan (ou l'objet lui-même) et more. */
type Kept<T> = { age: number; plan: object; planAge: number; more: readonly unknown[] | undefined; value: T };

const same = (a: readonly unknown[] | undefined, b: readonly unknown[] | undefined): boolean =>
  a === b || (!!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]));

/** Tests seulement : appelé pour chaque résultat resservi, avec de quoi le refaire (tests/model/recheck.ts). */
export const audit: { hit?: (kept: unknown, compute: () => unknown) => void } = {};

function remember<T>(kept: WeakMap<object, Kept<T>>, key: object, plan: object, more: (() => readonly unknown[]) | undefined, compute: () => T): T {
  const age = settled.get(key);
  const planAge = plan === key ? age : settled.get(plan);
  if (age === undefined || planAge === undefined) return compute();
  const now = more?.();
  const k = kept.get(key);
  if (k && k.plan === plan && k.age === age && k.planAge === planAge && same(k.more, now)) {
    if (import.meta.env.MODE === 'test') audit.hit?.(k.value, compute);
    return k.value;
  }
  const value = compute();
  // Partagé par tous ceux qui le demandent : le modifier serait une faute, que les tests voient ici.
  if (import.meta.env.MODE === 'test' && Array.isArray(value)) Object.freeze(value);
  kept.set(key, { age, plan, planAge, more: now, value });
  return value;
}

/** Calcul qui ne dépend que d'un équipement, d'une machine ou du plan d'adressage. */
export function ofDevice<D extends Device | Host | Vlan[], T>(compute: (d: D) => T): (d: D) => T {
  const kept = new WeakMap<object, Kept<T>>();
  return (d) => remember(kept, d, d, undefined, () => compute(d));
}

/** Calcul qui ne dépend que d'un équipement et du plan d'adressage ; also : les autres objets du projet dont il dépend. */
export function ofDeviceAndPlan<D extends Device | Host, T>(compute: (p: Project, d: D) => T, also?: (p: Project, d: D) => readonly unknown[]): (p: Project, d: D) => T {
  const kept = new WeakMap<object, Kept<T>>();
  return (p, d) => remember(kept, d, p.vlans, also && (() => also(p, d)), () => compute(p, d));
}

/** Calcul qui ne dépend que du plan d'adressage. */
export function ofPlan<T>(compute: (vlans: Vlan[]) => T): (p: Project) => T {
  const kept = new WeakMap<object, Kept<T>>();
  return (p) => remember(kept, p.vlans, p.vlans, undefined, () => compute(p.vlans));
}

/** Calcul qui dépend de tout le projet. */
export function ofProject<T>(compute: (p: Project) => T): (p: Project) => T {
  const kept = new WeakMap<object, Kept<T>>();
  return (p) => remember(kept, p, p, undefined, () => compute(p));
}

const byId = ofProject((p) => {
  const out = new Map<string, Device>();
  // Identifiant en double : le premier l'emporte, comme avec find().
  for (const d of p.devices) if (!out.has(d.id)) out.set(d.id, d);
  return out;
});

/** Équipement du projet qui porte cet identifiant. */
export const deviceOf = (p: Project, id: string | undefined): Device | undefined =>
  (settled.has(p) ? byId(p).get(id!) : p.devices.find((d) => d.id === id));
