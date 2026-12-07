/**
 * Demande de confirmation affichée par ConfirmDialog (une seule fenêtre, montée dans App).
 * title nomme l'élément concerné ; confirm et cancel sont les textes des deux boutons.
 */
export type ConfirmRequest = {
  title: string;
  detail?: string;
  confirm: string;
  cancel: string;
  /** Action destructrice : bouton de confirmation en rouge. */
  danger?: boolean;
};

type Pending = ConfirmRequest & { resolve: (ok: boolean) => void; returnFocus: HTMLElement | null };

export const confirmation: { current: Pending | null } = $state({ current: null });

/** Élément à qui rendre le focus après un refus ; rendu par ConfirmDialog une fois la fenêtre modale fermée. */
let returnFocus: HTMLElement | null = null;

/**
 * Ouvre la fenêtre de confirmation ; la promesse donne true si l'on confirme. Refus (bouton, Échap) :
 * le focus revient à l'élément qui l'avait avant, une fois la fenêtre fermée (restoreFocus) ; après une
 * confirmation, c'est à l'appelant de le placer.
 */
export function askConfirm(request: ConfirmRequest): Promise<boolean> {
  confirmation.current?.resolve(false);
  // Nouvelle question : le focus d'un refus précédent n'est plus à rendre.
  returnFocus = null;
  const active = document.activeElement;
  return new Promise((resolve) => {
    confirmation.current = { ...request, resolve, returnFocus: active instanceof HTMLElement ? active : null };
  });
}

/** Réponse de la fenêtre. */
export function answerConfirm(ok: boolean): void {
  const pending = confirmation.current;
  if (!pending) return;
  returnFocus = ok ? null : pending.returnFocus;
  confirmation.current = null;
  pending.resolve(ok);
}

/**
 * Appelé par ConfirmDialog après dialog.close() : tant que la fenêtre modale est ouverte, le reste de la page est
 * inerte et ne peut pas recevoir le focus.
 */
export function restoreFocus(): void {
  const el = returnFocus;
  returnFocus = null;
  el?.focus();
}
