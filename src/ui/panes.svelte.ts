/** Largeurs choisies à la main (pixels), retenues dans ce navigateur ; null : largeur automatique. */
export type PaneWidths = { side: number | null; form: number | null };

export const PANES_KEY = 'koala:largeurs';

export function loadPaneWidths(): PaneWidths {
  let saved: Partial<Record<keyof PaneWidths, unknown>> = {};
  try {
    saved = JSON.parse(localStorage.getItem(PANES_KEY) ?? '{}') ?? {};
  } catch {
    // Valeur illisible : largeurs automatiques.
  }
  const width = (v: unknown) => (typeof v === 'number' && v > 0 ? v : null);
  return { side: width(saved.side), form: width(saved.form) };
}

export const paneWidths: PaneWidths = $state(loadPaneWidths());

export function savePaneWidths(): void {
  try {
    localStorage.setItem(PANES_KEY, JSON.stringify(paneWidths));
  } catch {
    // Stockage plein ou interdit : le réglage vaut pour cette visite seulement.
  }
}
