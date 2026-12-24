import type { Project } from '../model/types';
import { parseProjectFile, serializeProject } from './file';

export const DRAFT_KEY = 'koala:draft';
/** Dernière version enregistrée dans un fichier, ou ouverte : sert à savoir si le brouillon a changé depuis. */
export const SAVED_KEY = 'koala:enregistre';

/** Projet remplacé en dernier par un autre : l'accueil propose de le reprendre. */
export const PREVIOUS_KEY = 'koala:precedent';

/** Dernier brouillon écrit par cet onglet. */
let written: string | null = null;

/** Un brouillon lisible est dans le navigateur ; relu seulement si ce n'est pas celui que cet onglet vient d'écrire. */
export function hasDraft(): boolean {
  try {
    const text = localStorage.getItem(DRAFT_KEY);
    return text !== null && (text === written || !!loadDraft());
  } catch {
    return false;
  }
}

/** Sauvegarde automatique, jamais de mots de passe ; false si le navigateur refuse (quota dépassé, stockage indisponible). */
export function saveDraft(p: Project, key = DRAFT_KEY): boolean {
  const text = serializeProject(p, { includePasswords: false });
  try {
    localStorage.setItem(key, text);
    if (key === DRAFT_KEY) written = text;
    return true;
  } catch {
    return false;
  }
}

/** Le navigateur accepterait-il cette copie ? Essai réel, puis remise de ce qu'il y avait. */
export function canSave(p: Project, key: string): boolean {
  try {
    const before = localStorage.getItem(key);
    const ok = saveDraft(p, key);
    if (before === null) localStorage.removeItem(key);
    else localStorage.setItem(key, before);
    return ok;
  } catch {
    return false;
  }
}

/** Le brouillon du navigateur est celui de ce projet. Comparés après la même relecture, qui peut changer l'ordre des champs. */
export function isDraft(p: Project): boolean {
  const r = parseProjectFile(serializeProject(p, { includePasswords: false }));
  return r.ok && JSON.stringify(loadDraft()) === JSON.stringify(r.project);
}

export function loadDraft(key = DRAFT_KEY): Project | null {
  try {
    const text = localStorage.getItem(key);
    if (text === null) return null;
    const r = parseProjectFile(text, true);
    return r.ok ? r.project : null;
  } catch {
    return null;
  }
}
