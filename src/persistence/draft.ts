import type { Project } from '../model/types';
import { parseProjectFile, serializeProject } from './file';

const KEY = 'koala:draft';

/** Sauvegarde automatique : jamais de mots de passe, erreurs de stockage ignorées. */
export function saveDraft(p: Project): void {
  try {
    localStorage.setItem(KEY, serializeProject(p, { includePasswords: false }));
  } catch {
    // quota dépassé ou stockage indisponible : on continue sans brouillon
  }
}

export function loadDraft(): Project | null {
  try {
    const text = localStorage.getItem(KEY);
    if (text === null) return null;
    const r = parseProjectFile(text);
    return r.ok ? r.project : null;
  } catch {
    return null;
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignoré
  }
}
