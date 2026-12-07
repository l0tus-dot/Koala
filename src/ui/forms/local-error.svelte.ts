/**
 * Erreur locale d'un champ (saisie refusée avant même la validation du projet), affichée comme les alertes :
 * une erreur qui apparaît pendant la frappe attend la sortie du champ ; une erreur déjà affichée quand on entre
 * dans le champ reste ; une saisie redevenue valide efface l'erreur tout de suite.
 * key distingue les lignes d'une liste (l'objet de la ligne) ; un champ seul peut garder la clé par défaut.
 */
export function localError() {
  let editing = $state<{ key: unknown; wasBad: boolean } | null>(null);
  /** Ce champ est en cours de saisie, sans erreur affichée à l'entrée : une nouvelle erreur attend la sortie. */
  const hiddenWhileTyping = (key: unknown): boolean => {
    const e = editing;
    return !!e && e.key === key && !e.wasBad;
  };
  return {
    /** Entrée dans le champ : retient si son erreur était déjà affichée. */
    focusin(bad: boolean, key: unknown = null): void {
      editing = { key, wasBad: bad && !hiddenWhileTyping(key) };
    },
    /**
     * Sortie du champ. Attend la fin de la mise à jour en cours : un champ retiré de la page (changement d'écran)
     * déclenche focusout pendant sa destruction, où modifier un état est interdit.
     */
    focusout(key: unknown = null): void {
      queueMicrotask(() => {
        if (editing?.key === key) editing = null;
      });
    },
    /** L'erreur est-elle à afficher ? */
    visible(bad: boolean, key: unknown = null): boolean {
      return bad && !hiddenWhileTyping(key);
    },
  };
}
