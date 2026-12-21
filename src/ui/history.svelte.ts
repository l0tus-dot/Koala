import { untrack } from 'svelte';
import type { Device, Project } from '../model/types';
import { projectKey } from '../persistence/file';
import { deviceName } from './devices';
import { clearToasts, toast } from './motion/toasts.svelte';
import { app, projectSnapshot, saveNow } from './state.svelte';

/**
 * Annuler et rétablir, sur les copies du projet que l'application fait déjà à chaque modification : tout ce qui change le
 * projet y entre, formulaires compris. Mémoire de session seulement, effacée à l'ouverture d'un autre projet.
 */
type Step = { label: string; project: Project };

const LIMIT = 100;
/** Deux modifications de même nature plus proches que cela (frappe, flèches du clavier) ne font qu'une étape. */
export const MERGE_DELAY = 1000;

/** past : états d'avant, avec ce qui les a changés ; future : états annulés. */
let past = $state.raw<Step[]>([]);
let future = $state.raw<Step[]>([]);
let present: { owner: Project | null; project: Project | null } = { owner: null, project: null };
let last = { merge: '', at: 0 };

/** Ce que l'étape a changé, quand personne ne l'a dit (formulaires), et la clé des étapes à réunir : le nom, lui, change pendant la frappe. */
function describe(before: Project, after: Project): { text: string; merge: string } {
  const changed = after.devices.filter((d) => !same(d, before.devices.find((x) => x.id === d.id)));
  const text = labelOf(before, after, changed);
  return { text, merge: changed.length === 1 ? changed[0].id : text };
}

function labelOf(before: Project, after: Project, changed: Device[]): string {
  const old = new Map(before.devices.map((d) => [d.id, d]));
  const added = after.devices.filter((d) => !old.has(d.id));
  if (added.length) return added.length === 1 ? `Ajout de ${deviceName(added[0])}` : `Ajout de ${added.length} équipements`;
  const now = new Set(after.devices.map((d) => d.id));
  const gone = before.devices.filter((d) => !now.has(d.id));
  if (gone.length) return gone.length === 1 ? `Suppression de ${deviceName(gone[0])}` : `Suppression de ${gone.length} équipements`;
  if (changed.length) return changed.length === 1 ? `Modification de ${deviceName(changed[0])}` : `Modification de ${changed.length} équipements`;
  if (JSON.stringify(before.vlans) !== JSON.stringify(after.vlans)) return 'Modification du plan d’adressage';
  return before.name === after.name ? 'Modification des équipements' : 'Nom du projet';
}

const same = (a: Device, b: Device | undefined): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Prend note de l'état du projet. key : étapes de même clé rapprochées réunies en une. */
function record(snap: Project | null, label?: string, key?: string): void {
  if (!snap || app.project !== present.owner) {
    past = [];
    future = [];
    last = { merge: '', at: 0 };
    present = { owner: app.project, project: snap };
    return;
  }
  const before = present.project!;
  if (snap === before) return;
  present = { owner: app.project, project: snap };
  if (projectKey(before) === projectKey(snap)) return;
  const { text, merge } = label ? { text: label, merge: key ?? '' } : describe(before, snap);
  const now = Date.now();
  future = [];
  if (!(merge && merge === last.merge && now - last.at < MERGE_DELAY && past.length)) past = [...past, { label: text, project: before }].slice(-LIMIT);
  last = { merge, at: now };
}

$effect.root(() => {
  $effect(() => {
    const snap = projectSnapshot();
    untrack(() => record(snap));
  });
});

/**
 * Remet le projet affiché dans cet état. Les équipements inchangés gardent leur objet ; VLAN, zones et nom suivent.
 */
function restore(to: Project): void {
  const project = app.project!;
  const now = new Map(projectSnapshot()!.devices.map((d, i) => [d.id, { plain: d, live: project.devices[i] }]));
  project.devices = to.devices.map((d) => {
    const known = now.get(d.id);
    return known && same(known.plain, d) ? known.live : structuredClone(d);
  });
  if (JSON.stringify(project.vlans) !== JSON.stringify(to.vlans)) project.vlans = structuredClone(to.vlans);
  if (to.zones) project.zones = structuredClone(to.zones);
  else delete project.zones;
  project.name = to.name;
  if (!project.devices.some((d) => d.id === app.selectedDeviceId)) app.selectedDeviceId = project.devices[0]?.id ?? null;
}

const REFUSED = 'Le navigateur n’a pas pu enregistrer cette modification : elle est annulée.';

/**
 * Fait une modification en une seule étape annulable, et l'enregistre aussitôt. Si le navigateur refuse, le projet revient à
 * ce qu'il était, avec un message ; renvoie alors false.
 */
export function act(label: string, change: () => void, key?: string): boolean {
  if (!app.project) return false;
  record(projectSnapshot());
  const before = projectSnapshot()!;
  try {
    change();
  } catch (e) {
    // Jamais de projet à moitié modifié.
    restore(before);
    throw e;
  }
  if (projectSnapshot() === before) return true;
  if (!saveNow()) {
    restore(before);
    present = { owner: app.project, project: projectSnapshot() };
    toast(REFUSED);
    return false;
  }
  record(projectSnapshot(), label, key);
  return true;
}

/** Nom de l'étape que « Annuler » ou « Rétablir » jouerait ; null s'il n'y en a pas. */
export const undoLabel = (): string | null => past.at(-1)?.label ?? null;
export const redoLabel = (): string | null => future.at(-1)?.label ?? null;

function travel(from: Step[], to: Step[]): { step: Step; from: Step[]; to: Step[] } | null {
  const step = from.at(-1);
  const before = projectSnapshot();
  if (!step || !before) return null;
  restore(step.project);
  if (!saveNow()) {
    restore(before);
    present = { owner: app.project, project: projectSnapshot() };
    toast(REFUSED);
    return null;
  }
  present = { owner: app.project, project: projectSnapshot() };
  last = { merge: '', at: 0 };
  // Les annulations proposées par d'anciens messages ne correspondent plus à l'état affiché.
  clearToasts();
  return { step, from: from.slice(0, -1), to: [...to, { label: step.label, project: before }] };
}

/** Annule la dernière étape ; renvoie son nom, ou null s'il n'y a rien à annuler. */
export function undo(): string | null {
  record(projectSnapshot());
  const t = travel(past, future);
  if (!t) return null;
  [past, future] = [t.from, t.to];
  return t.step.label;
}

export function redo(): string | null {
  record(projectSnapshot());
  const t = travel(future, past);
  if (!t) return null;
  [future, past] = [t.from, t.to];
  return t.step.label;
}
