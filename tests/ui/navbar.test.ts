import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { newProject, newSwitch } from '../../src/model/factories';
import { closeProject, openProject } from '../../src/ui/state.svelte';

/** Barre du projet : boutons surlignés (MarkerButton). */
beforeEach(() => {
  localStorage.clear();
  const p = newProject('TP', 'project');
  p.devices.push(newSwitch());
  openProject(p);
  render(App);
});
afterEach(() => { cleanup(); closeProject(); });

const bar = () => within(screen.getByRole('banner'));

describe('barre du projet ', () => {
  it('les quatre actions gardent leur nom et leur ordre ; une seule est principale', () => {
    const group = bar().getByRole('button', { name: 'Ouvrir' }).parentElement!;
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['Ouvrir', 'Enregistrer', 'Accueil', 'Paramètres']);
    expect(buttons.filter((b) => b.classList.contains('main')).map((b) => b.textContent?.trim())).toEqual(['Enregistrer']);
  });

  it('« Afficher les alertes » devient « Masquer les alertes » et garde son état lu', async () => {
    const toggle = bar().getByRole('button', { name: 'Afficher les alertes' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await fireEvent.click(toggle);
    await tick();
    expect(bar().getByRole('button', { name: 'Masquer les alertes' })).toBe(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });
});
