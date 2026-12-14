import { tick } from 'svelte';
import { fireEvent } from '@testing-library/svelte';
import { renderedSections, type SectionKey } from '../../src/ui/devices';
import { app, sectionMemory } from '../../src/ui/state.svelte';

/** Onglet d'une catégorie du formulaire. */
export const tabOf = (key: SectionKey) => document.querySelector<HTMLElement>(`[data-cat="${key}"]`)!;
/** Ouvre une catégorie, comme l'utilisateur : seule la catégorie ouverte est dans la page. */
export async function openTab(key: SectionKey) {
  await fireEvent.click(tabOf(key));
  await tick();
}
/** Entre openProject et render : affiche cette catégorie sur les équipements qui l'ont (les autres : catégorie d'arrivée normale). */
export function startAt(key: SectionKey) {
  for (const d of app.project!.devices) if (renderedSections(d, app.project!).includes(key)) sectionMemory[d.id] = key;
}
export const panel = () => document.querySelector<HTMLElement>('.device-form .section')!;
/** Titres des catégories proposées, dans l'ordre. */
export const tabTitles = () => [...document.querySelectorAll('[data-cat] .name')].map((e) => e.textContent);
/** Choix accolés (Segmented) : clique l'option d'une valeur. */
export const choose = (label: string, value: string) =>
  fireEvent.click(document.querySelector(`[role="radiogroup"][aria-label="${label}"] input[value="${value}"]`)!);
/** Change le modèle (dans « Général »), puis revient à la catégorie ouverte si elle existe encore. */
export async function pickModel(key: string) {
  const before = document.querySelector<HTMLElement>('[data-cat][aria-selected="true"]')?.dataset.cat as SectionKey;
  await openTab('general');
  await choose('Modèle', key);
  await tick();
  if (tabOf(before)) await openTab(before);
}
