import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import UpdateBanner, { signalerMiseAJour } from '../../src/ui/UpdateBanner.svelte';
import App from '../../src/App.svelte';
import { closeProject } from '../../src/ui/state.svelte';

afterEach(() => {
  signalerMiseAJour(null);
  cleanup();
  closeProject();
});

describe('bandeau « Nouvelle version disponible »', () => {
  it("n'affiche rien tant qu'aucune mise à jour n'est signalée (cas du fichier unique)", () => {
    render(UpdateBanner);
    expect(screen.queryByText(/Nouvelle version disponible/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Recharger' })).toBeNull();
  });

  it('zone d’annonce toujours présente : seuls son texte et le bouton apparaissent', async () => {
    render(UpdateBanner);
    const zone = screen.getByRole('status');
    expect(zone.textContent?.trim()).toBe('');
    signalerMiseAJour(() => {});
    await Promise.resolve();
    expect(screen.getByRole('status')).toBe(zone);
    expect(zone.textContent).toContain('Nouvelle version disponible');
  });

  it('apparaît quand le service worker signale une nouvelle version, et recharge au clic', async () => {
    render(UpdateBanner);
    const recharger = vi.fn();
    signalerMiseAJour(recharger);
    await Promise.resolve();
    expect(screen.getByRole('status').textContent).toContain('Nouvelle version disponible');
    await fireEvent.click(screen.getByRole('button', { name: 'Recharger' }));
    expect(recharger).toHaveBeenCalledOnce();
  });

  it("est monté dans l'application", async () => {
    render(App);
    signalerMiseAJour(() => {});
    await Promise.resolve();
    expect(screen.getByRole('button', { name: 'Recharger' })).toBeTruthy();
  });
});
