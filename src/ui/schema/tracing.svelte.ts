import type { Flow } from '../../simulation/types';
import type { Project } from '../../model/types';
import { app } from '../state.svelte';
import type { Gone } from './analysis';

/** Trajet montré dans le schéma ; null : la boîte « Tester » est fermée ou incomplète. of : projet pour lequel elle a été ouverte ; outage : panne choisie dans l'onglet « Tests ». */
export const tracing = $state<{ open: boolean; flow: Flow | null; of: Project | null; outage: Outage | null }>({ open: false, flow: null, of: null, outage: null });
export type Outage = { gone: Gone; label: string };

/** Ouverte, et pour le projet affiché : la question posée dans un autre projet n'a plus de sens. */
export const isTracing = (): boolean => tracing.open && tracing.of === app.project;

/** Ouverture demandée d'ici ou d'ailleurs, à laquelle la boîte doit encore donner le clavier. */
let asked: 'box' | 'trace' | null = null;
/** Une seule fois par ouverture, qui l'a demandée ('trace' : trajet imposé) : revenir au schéma, boîte restée ouverte, ne déplace pas le clavier. */
export function takeFocus(): typeof asked {
  const was = asked;
  asked = null;
  return was;
}

/** Montre ce trajet dans le schéma, avec la même panne : appelé par l'onglet « Tests ». */
export function openTrace(flow: Flow, outage: Outage | null = null): void {
  asked = 'trace';
  tracing.outage = outage;
  tracing.flow = flow;
  tracing.open = true;
  tracing.of = app.project;
  app.view = 'schema';
}

/** Ouvre la boîte sans trajet imposé : la question précédente du même projet est gardée. */
export function openBox(): void {
  asked = 'box';
  tracing.outage = null;
  if (tracing.of !== app.project) tracing.flow = null;
  tracing.open = true;
  tracing.of = app.project;
}
