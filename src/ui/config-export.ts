import { generateDevice } from '../generators/cisco-ios';
import { withVlanDetails } from '../generators/cisco-ios/vlan-details';
import { renderConfig } from '../generators/render';
import { toIosWord } from '../generators/sanitize';
import type { Block } from '../generators/types';
import type { Device, Project } from '../model/types';
import type { Alert } from '../validation/types';
import { askConfirm } from './confirm.svelte';
import { plural } from './devices';
import { excludedBlocks } from './output-prefs.svelte';
import { settings } from './settings.svelte';
import { alerts, flushAlerts } from './state.svelte';

export const FAILED = 'Impossible de générer la configuration : vérifie les champs signalés.';

/** Blocs non vides d'un équipement ; null si la génération plante (projet incohérent), au lieu de casser l'interface. */
export function deviceBlocks(project: Project, d: Device): Block[] | null {
  try {
    const b = generateDevice(project, d);
    return (settings.vlanDetails ? withVlanDetails(b, project.vlans) : b).filter((x) => x.lines.length > 0);
  } catch (e) {
    console.error('Génération impossible', e);
    return null;
  }
}

/** Nom de l'équipement, utilisable dans un nom de fichier. */
export const fileWord = (d: Device): string => toIosWord(d.hostname, 63) || 'equipement';

/**
 * Texte de la configuration, sans les blocs exclus ; null si la génération plante. noteExcluded (page
 * « Configurations ») : les blocs retirés sont nommés en commentaire, ignoré par IOS.
 */
export function configText(project: Project, d: Device, noteExcluded = false): string | null {
  const blocks = deviceBlocks(project, d);
  if (!blocks) return null;
  const out = excludedBlocks[d.id] ?? [];
  const kept = blocks.filter((b) => !out.includes(b.id));
  if (noteExcluded && blocks.length && !kept.length) return '! Aucun bloc inclus.\n';
  const gone = noteExcluded ? blocks.filter((b) => out.includes(b.id)).map((b) => b.title) : [];
  return (gone.length ? `! Blocs exclus : ${gone.join(', ')}\n` : '') + renderConfig(kept, { comments: settings.comments });
}

export function saveText(text: BlobPart, name: string, type = 'text/plain'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Picker = (o: object) => Promise<{ createWritable(): Promise<{ write(t: string): Promise<void>; close(): Promise<void> }> }>;

/**
 * Enregistre un .json là où l'utilisateur le choisit (Chrome, Edge) : 'saved' seulement une fois le fichier écrit.
 * Fenêtre de choix absente ou refusée : téléchargement, dont le navigateur ne dit pas la fin.
 */
export async function saveJson(text: string, name: string): Promise<'saved' | 'cancelled' | 'failed'> {
  const pick = (window as { showSaveFilePicker?: Picker }).showSaveFilePicker;
  let file;
  try {
    file = await pick?.({ suggestedName: name, types: [{ description: 'Projet Koala', accept: { 'application/json': ['.json'] } }] });
  } catch (e) {
    if ((e as Error).name === 'AbortError') return 'cancelled';
  }
  if (!file) {
    saveText(text, name, 'application/json');
    return 'saved';
  }
  try {
    const out = await file.createWritable();
    await out.write(text);
    await out.close();
    return 'saved';
  } catch {
    return 'failed';
  }
}

/** Avec des erreurs (errors les compte) : confirmation avant d'agir. Les alertes en attente (frappe en cours) sont calculées d'abord. */
export async function confirmDespiteErrors(verb: 'Copier' | 'Télécharger', who: string, errors: (list: Alert[]) => number): Promise<boolean> {
  flushAlerts();
  const n = errors(alerts());
  if (n === 0) return true;
  return askConfirm({
    title: `${who} a ${plural(n, 'erreur')}. ${verb} quand même ?`,
    detail: "Packet Tracer ou l'équipement risquent de refuser une partie des commandes : corrige d'abord les champs signalés si tu peux.",
    confirm: `${verb} quand même`,
    cancel: 'Annuler',
  });
}
