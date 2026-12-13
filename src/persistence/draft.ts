import type { Project } from '../model/types';
import { parseProjectFile, serializeProject } from './file';

export const DRAFT_KEY = 'koala:draft';

/** Sauvegarde automatique, jamais de mots de passe ; false si le navigateur refuse (quota dépassé, stockage indisponible). */
export function saveDraft(p: Project): boolean {
  const text = serializeProject(p, { includePasswords: false });
  try {
    localStorage.setItem(DRAFT_KEY, text);
    return true;
  } catch {
    return false;
  }
}

/** Le brouillon du navigateur est celui de ce projet. Comparés après la même relecture, qui peut changer l'ordre des champs. */
export function isDraft(p: Project): boolean {
  const r = parseProjectFile(serializeProject(p, { includePasswords: false }));
  return r.ok && JSON.stringify(loadDraft()) === JSON.stringify(r.project);
}

export function loadDraft(): Project | null {
  try {
    const text = localStorage.getItem(DRAFT_KEY);
    if (text === null) return null;
    const r = parseProjectFile(text);
    return r.ok ? r.project : null;
  } catch {
    return null;
  }
}
