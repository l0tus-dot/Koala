import { fireEvent, screen, within } from '@testing-library/svelte';

/** Clique un bouton de la fenêtre de confirmation de l'application (« Supprimer SW1 », « Garder »…). */
export const answerDialog = (name: string) => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));
