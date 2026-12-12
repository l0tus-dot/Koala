import type { BlockId } from '../generators/types';

/** Réglages d'affichage du panneau « Configuration générée », retenus dans ce navigateur (jamais envoyés). */
export type OutputPrefs = { colors: boolean; lineNumbers: boolean; size: 's' | 'm' | 'l'; vlanDetails: boolean };

export const PREFS_KEY = 'koala:affichage';
const DEFAULTS: OutputPrefs = { colors: true, lineNumbers: false, size: 'm', vlanDetails: false };

/** Préférences enregistrées ; valeur absente, abîmée ou inconnue : réglage par défaut. */
export function loadOutputPrefs(): OutputPrefs {
  let saved: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}');
    if (parsed && typeof parsed === 'object') saved = parsed;
  } catch {
    // Valeur illisible : réglages par défaut.
  }
  return {
    colors: typeof saved.colors === 'boolean' ? saved.colors : DEFAULTS.colors,
    lineNumbers: typeof saved.lineNumbers === 'boolean' ? saved.lineNumbers : DEFAULTS.lineNumbers,
    size: saved.size === 's' || saved.size === 'm' || saved.size === 'l' ? saved.size : DEFAULTS.size,
    vlanDetails: typeof saved.vlanDetails === 'boolean' ? saved.vlanDetails : DEFAULTS.vlanDetails,
  };
}

export function saveOutputPrefs(p: OutputPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // Stockage plein ou interdit : le réglage vaut pour cette visite seulement.
  }
}

export const outputPrefs: OutputPrefs = $state(loadOutputPrefs());

/** Panneau « Options » ouvert : gardé ici pour survivre à un passage par le plan ; pour cette visite seulement. */
export const optionsPanel = $state({ open: false });

/**
 * Blocs exclus de la copie et du téléchargement, par équipement (identifiant). Pour cette visite seulement :
 * ce n'est pas enregistré dans le fichier du projet.
 */
export const excludedBlocks: Record<string, BlockId[]> = $state({});

/** Autre projet ouvert, ou retour à l'accueil : tous les blocs redeviennent inclus. */
export function clearExcludedBlocks(): void {
  for (const k of Object.keys(excludedBlocks)) delete excludedBlocks[k];
}
