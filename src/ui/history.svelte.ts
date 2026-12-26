import { untrack } from 'svelte';
import type { Device, Host, Project } from '../model/types';
import { projectKey } from '../persistence/file';
import { countThings, thingName } from './devices';
import { onBoard } from './schema/layout';
import { clearToasts, closeToast, toast } from './motion/toasts.svelte';
import { app, portMemory, projectSnapshot, saveNow, sectionMemory } from './state.svelte';

/**
 * Annuler et rétablir, sur les copies du projet que l'application fait déjà à chaque modification : tout ce qui change le
 * projet y entre, formulaires compris. Mémoire de session seulement, effacée à l'ouverture d'un autre projet.
 */
type State = { project: Project; at: Shown };
/** Autour du projet : réglages mis de côté, rubriques ouvertes, équipement et page affichés. En mémoire seulement, comme le reste. */
type Shown = { memory: [string, unknown][]; sections: typeof sectionMemory; selected: string | null; view: typeof app.view };
type Step = State & { label: string };

const LIMIT = 100;
/** Deux modifications de même nature plus proches que cela (frappe, flèches du clavier) ne font qu'une étape. */
export const MERGE_DELAY = 1000;

/** past : états d'avant, avec ce qui les a changés ; future : états annulés. */
let past = $state.raw<Step[]>([]);
let future = $state.raw<Step[]>([]);
let present: { owner: Project | null; project: Project | null; at: Shown | null } = { owner: null, project: null, at: null };
let last = { merge: '', at: 0 };
/** Message qui propose d'annuler la dernière étape : retiré dès qu'une autre la remplace. */
let offered: number | null = null;

const shown = (): Shown => ({ memory: [...portMemory].map(([k, v]) => [k, $state.snapshot(v)]), sections: { ...sectionMemory }, selected: app.selectedDeviceId, view: app.view });
const now = (project: Project | null) => ({ owner: app.project, project, at: shown() });

/** Ce que l'étape a changé, quand personne ne l'a dit (formulaires), et la clé des étapes à réunir : le nom, lui, change pendant la frappe. */
function describe(before: Project, after: Project): { text: string; merge: string } {
  const was = new Map(onBoard(before).map((d) => [d.id, d]));
  const changed = onBoard(after).filter((d) => !same(d, was.get(d.id)));
  const text = labelOf(before, after, changed);
  // Un équipement supprimé débranche ses voisins : ce n'est pas la suite de la frappe sur l'un d'eux.
  return { text, merge: changed.length === 1 && text.startsWith('Modification') ? changed[0].id : text };
}

function labelOf(before: Project, after: Project, changed: Thing[]): string {
  const [was, is] = [onBoard(before), onBoard(after)];
  const old = new Set(was.map((d) => d.id));
  const added = is.filter((d) => !old.has(d.id));
  if (added.length) return added.length === 1 ? `Ajout de ${thingName(added[0])}` : `Ajout de ${count(added)}`;
  const now = new Set(is.map((d) => d.id));
  const gone = was.filter((d) => !now.has(d.id));
  if (gone.length) return gone.length === 1 ? `Suppression de ${thingName(gone[0])}` : `Suppression de ${count(gone)}`;
  if (changed.length) return changed.length === 1 ? `Modification de ${thingName(changed[0])}` : `Modification de ${count(changed)}`;
  if (JSON.stringify(before.vlans) !== JSON.stringify(after.vlans)) return 'Modification du plan d’adressage';
  if (JSON.stringify(before.tests) !== JSON.stringify(after.tests)) return 'Modification du plan de tests';
  return before.name === after.name ? 'Modification des équipements' : 'Nom du projet';
}

/** Équipements et machines : une étape peut toucher les uns comme les autres. */
type Thing = Device | Host;
const count = (list: Thing[]): string => countThings(list.length, list.filter((x) => !('hostname' in x)).length);

const same = (a: Thing, b: Thing | undefined): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

/** Prend note de l'état du projet. key : étapes de même clé rapprochées réunies en une. */
function record(snap: Project | null, label?: string, key?: string): void {
  if (!snap || app.project !== present.owner) {
    past = [];
    future = [];
    last = { merge: '', at: 0 };
    present = now(snap);
    return;
  }
  const { project: before, at } = present as State;
  present = now(snap);
  if (snap === before) return;
  if (projectKey(before) === projectKey(snap)) return;
  const { text, merge } = label ? { text: label, merge: key ?? '' } : describe(before, snap);
  const time = Date.now();
  future = [];
  if (offered !== null) closeToast(offered);
  offered = null;
  if (!(merge && merge === last.merge && time - last.at < MERGE_DELAY && past.length)) past = [...past, { label: text, project: before, at }].slice(-LIMIT);
  last = { merge, at: time };
}

$effect.root(() => {
  $effect(() => {
    const snap = projectSnapshot();
    // Suivis aussi : une étape retient ce qui était affiché avant elle.
    void [app.selectedDeviceId, app.view, { ...sectionMemory }];
    untrack(() => record(snap));
  });
});

/**
 * Remet le projet affiché dans cet état. Les équipements inchangés gardent leur objet ; VLAN, zones, machines, tests et nom suivent, avec les
 * réglages mis de côté. Un équipement qui revient retrouve sa rubrique, et est affiché de nouveau s'il l'était. all : retour après un échec, affichage compris.
 */
function restore({ project: to, at }: State, all = false): void {
  const project = app.project!;
  const known = new Map(projectSnapshot()!.devices.map((d, i) => [d.id, { plain: d, live: project.devices[i] }]));
  project.devices = to.devices.map((d) => {
    const k = known.get(d.id);
    return k && same(k.plain, d) ? k.live : structuredClone(d);
  });
  const machines = new Map(projectSnapshot()!.hosts?.map((h, i) => [h.id, { plain: h, live: project.hosts![i] }]));
  if (JSON.stringify(project.vlans) !== JSON.stringify(to.vlans)) project.vlans = structuredClone(to.vlans);
  if (to.zones) project.zones = structuredClone(to.zones);
  else delete project.zones;
  if (to.tests) project.tests = structuredClone(to.tests);
  else delete project.tests;
  if (to.hosts) {
    project.hosts = to.hosts.map((h) => {
      const k = machines.get(h.id);
      return k && same(k.plain, h) ? k.live : structuredClone(h);
    });
  } else delete project.hosts;
  project.name = to.name;
  portMemory.clear();
  for (const [k, v] of at.memory) portMemory.set(k, structuredClone(v));
  for (const d of project.devices) if (!known.has(d.id) && at.sections[d.id]) sectionMemory[d.id] = at.sections[d.id];
  if (all) [app.selectedDeviceId, app.view] = [at.selected, at.view];
  else if (at.selected && !known.has(at.selected) && project.devices.some((d) => d.id === at.selected)) {
    app.selectedDeviceId = at.selected;
    if (app.view !== 'schema') app.view = at.view;
  }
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
  const before: State = { project: projectSnapshot()!, at: shown() };
  try {
    change();
  } catch (e) {
    // Jamais de projet à moitié modifié.
    restore(before, true);
    throw e;
  }
  if (projectSnapshot() === before.project) return true;
  if (!saveNow()) {
    restore(before, true);
    present = now(projectSnapshot());
    toast(REFUSED);
    return false;
  }
  record(projectSnapshot(), label, key);
  return true;
}

/** Après act : message qui propose d'annuler cette étape, tant qu'elle est la dernière. */
export function offerUndo(text: string): void {
  offered = toast(text, () => void undo());
}

/** Nom de l'étape que « Annuler » ou « Rétablir » jouerait ; null s'il n'y en a pas. */
export const undoLabel = (): string | null => past.at(-1)?.label ?? null;
export const redoLabel = (): string | null => future.at(-1)?.label ?? null;

function travel(from: Step[], to: Step[]): { step: Step; from: Step[]; to: Step[] } | null {
  const step = from.at(-1);
  const project = projectSnapshot();
  if (!step || !project) return null;
  const before: State = { project, at: shown() };
  restore(step);
  if (!saveNow()) {
    restore(before, true);
    present = now(projectSnapshot());
    toast(REFUSED);
    return null;
  }
  present = now(projectSnapshot());
  last = { merge: '', at: 0 };
  // Les annulations proposées par d'anciens messages ne correspondent plus à l'état affiché.
  clearToasts();
  return { step, from: from.slice(0, -1), to: [...to, { label: step.label, ...before }] };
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
