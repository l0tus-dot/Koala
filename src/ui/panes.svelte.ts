import { settings } from './settings.svelte';

/** Largeurs choisies à la main (pixels), retenues dans ce navigateur ; null : largeur automatique. */
export type PaneWidths = { side: number | null; form: number | null };

/** Celle du formulaire ; celle du menu est un réglage de la page « Paramètres ». */
export const PANES_KEY = 'koala:largeurs';

export function loadFormWidth(): number | null {
  try {
    const form: unknown = JSON.parse(localStorage.getItem(PANES_KEY) ?? '{}')?.form;
    return typeof form === 'number' && form > 0 ? form : null;
  } catch {
    // Valeur illisible : largeur automatique.
    return null;
  }
}

let form = $state(loadFormWidth());
const scale = () => settings.textSize / 100;

export const paneWidths: PaneWidths = {
  // Retenue pour un texte à 100 % : le menu s'élargit avec le texte.
  get side() { return settings.sideWidth === null ? null : settings.sideWidth * scale(); },
  set side(v) { settings.sideWidth = v === null ? null : v / scale(); },
  get form() { return form; },
  set form(v) { form = v; },
};

export function savePaneWidths(): void {
  try {
    if (form === null) localStorage.removeItem(PANES_KEY);
    else localStorage.setItem(PANES_KEY, JSON.stringify({ form }));
  } catch {
    // Stockage plein ou interdit : le réglage vaut pour cette visite seulement.
  }
}
