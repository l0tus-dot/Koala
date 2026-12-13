import type { BlockId } from '../generators/types';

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
