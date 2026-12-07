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

/**
 * Ouvre la fenêtre de confirmation ; la promesse donne true si l'on confirme. Refus (bouton, Échap) :
 * le focus revient à l'élément qui l'avait avant ; après une confirmation, c'est à l'appelant de le placer.
 */
export function askConfirm(request: ConfirmRequest): Promise<boolean> {
  confirmation.current?.resolve(false);
  const active = document.activeElement;
  return new Promise((resolve) => {
    confirmation.current = { ...request, resolve, returnFocus: active instanceof HTMLElement ? active : null };
  });
}

/** Réponse de la fenêtre. */
export function answerConfirm(ok: boolean): void {
  const pending = confirmation.current;
  if (!pending) return;
  confirmation.current = null;
  if (!ok) pending.returnFocus?.focus();
  pending.resolve(ok);
}
