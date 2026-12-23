import { flushSync, tick } from 'svelte';
import { newId } from '../../model/factories';
import { settingsPage } from '../settings.svelte';
import { app, formFocus, selectDevice, showConfigs } from '../state.svelte';
import { ms } from './motion';

/**
 * D'une vue à l'autre, l'équipement concerné garde son identité à l'écran (View Transitions). Navigateur sans cette
 * fonction ou mouvement réduit : la vue change simplement. Le changement n'attend jamais la fin du mouvement, et un autre
 * pendant celui-ci prend la suite.
 */
export const shared: { id: string | null } = $state({ id: null });

/** Page « Configurations », rendue telle quelle au retour : défilement, équipements dépliés, plan de câblage et adresses des machines ouverts, câbles cochés. */
export const configsMemory: { project: object | null; top: number; folded: Record<string, boolean>; plan: boolean; hosts: boolean; cabled: Record<string, boolean> } =
  $state({ project: null, top: 0, folded: {}, plan: false, hosts: false, cabled: {} });

/** Projet de chaque entrée de l'historique : celles d'un projet fermé ne mènent plus nulle part. */
const keys = new WeakMap<object, string>();
function entry(koala: string): { koala: string; project: string } {
  const p = app.project!;
  if (!keys.has(p)) keys.set(p, newId());
  return { koala, project: keys.get(p)! };
}

let last: ViewTransition | null = null;
function travel(id: string | null, change: () => void): void {
  if (!id || !document.startViewTransition || !ms('--motion-slow')) return change();
  flushSync(() => (shared.id = id));
  const t = document.startViewTransition(() => {
    change();
    return tick();
  });
  last = t;
  // Interrompue par la suivante : normal.
  t.ready.catch(() => {});
  t.finished.catch(() => {}).then(() => { if (last === t) shared.id = null; });
}

/** « Modifier » : ouvre le formulaire, focus sur son titre. Le retour du navigateur ramène aux configurations. */
export function openDevice(id: string): void {
  history.replaceState(entry('configs'), '');
  history.pushState(entry(id), '');
  travel(id, () => toDevice(id));
}
function toDevice(id: string): void {
  formFocus.pending = true;
  selectDevice(id);
}

/** Vers « Configurations », depuis le formulaire affiché s'il y en a un. */
export function openConfigs(): void {
  // Venu d'un équipement ouvert par « Modifier » : Précédent y ramène, au lieu de ne rien faire.
  const at = (history.state as { koala?: string } | null)?.koala;
  if (at && at !== 'configs') history.pushState(entry('configs'), '');
  toConfigs();
}
function toConfigs(): void {
  travel(app.view === 'device' ? app.selectedDeviceId : null, showConfigs);
}

/** Boutons précédent et suivant du navigateur, entre ces deux vues seulement. */
export function onPopState(e: PopStateEvent): void {
  const state = e.state as { koala: string; project: string } | null;
  if (!state?.koala || !app.project || settingsPage.open || state.project !== keys.get(app.project)) return;
  const to = state.koala;
  if (to === 'configs') toConfigs();
  else if (app.project.devices.some((d) => d.id === to)) travel(to, () => toDevice(to));
}
