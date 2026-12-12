import type { BlockId } from '../generators/types';

/** Réglages de la configuration générée (split : « Tout télécharger » fait un fichier par équipement), retenus dans ce navigateur (jamais envoyés). */
export type OutputPrefs = { colors: boolean; lineNumbers: boolean; size: 's' | 'm' | 'l'; vlanDetails: boolean; split: boolean };

export const PREFS_KEY = 'koala:affichage';
const DEFAULTS: OutputPrefs = { colors: true, lineNumbers: false, size: 'm', vlanDetails: false, split: false };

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
    split: typeof saved.split === 'boolean' ? saved.split : DEFAULTS.split,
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
/** Même panneau sur la page « Configurations » : ouvert d'emblée, c'est là qu'on personnalise. */
export const configsOptionsPanel = $state({ open: true });

/**
 * Blocs exclus de la copie et du téléchargement, par équipement (identifiant). Pour cette visite seulement :
 * ce n'est pas enregistré dans le fichier du projet.
 */
export const excludedBlocks: Record<string, BlockId[]> = $state({});

export function setBlockIncluded(deviceId: string, id: BlockId, include: boolean): void {
  const rest = (excludedBlocks[deviceId] ?? []).filter((x) => x !== id);
  if (include && rest.length === 0) delete excludedBlocks[deviceId];
  else excludedBlocks[deviceId] = include ? rest : [...rest, id];
}

/** Équipements écartés de « Tout télécharger » (page « Configurations »), pour cette visite seulement. */
export const excludedDevices: Record<string, true> = $state({});

/** Autre projet ouvert, ou retour à l'accueil : tous les blocs et équipements redeviennent inclus. */
export function clearExcluded(): void {
  for (const k of Object.keys(excludedDevices)) delete excludedDevices[k];
  for (const k of Object.keys(excludedBlocks)) delete excludedBlocks[k];
}
