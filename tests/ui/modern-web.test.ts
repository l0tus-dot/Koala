import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { askConfirm } from '../../src/ui/confirm.svelte';
import App from '../../src/App.svelte';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { newProject, newSwitch } from '../../src/model/factories';

/**
 * Conseils « Modern Web Guidance » appliqués à l'interface : fenêtres natives, thème clair/sombre,
 * requêtes de conteneur, tailles de cible, indicateur de sélection qui ne repose pas sur la seule couleur.
 */
const read = (...p: string[]) => readFileSync(join(process.cwd(), ...p), 'utf8').replace(/\r\n/g, '\n');
const ui = (f: string) => read('src', 'ui', f);
const css = read('src', 'ui', 'theme.css');

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
// Laisse arriver les « close » différés (comme dans le navigateur) avant de démonter.
afterEach(async () => {
  await new Promise((r) => setTimeout(r, 0));
  cleanup();
});

function oneSwitch() {
  const p = newProject('TP', 'project');
  p.devices.push(newSwitch());
  openProject(p);
  render(App);
}

describe('fenêtres (dialog natif)', () => {
  it('le code n’ouvre plus par l’attribut open ni ne gère Échap lui-même', () => {
    for (const f of ['ProjectBar.svelte', 'ConfirmDialog.svelte']) {
      const src = ui(f);
      expect(src, f).not.toMatch(/setAttribute\('open'/);
      expect(src, f).not.toMatch(/'Escape'/);
      expect(src, f).toMatch(/showModal\(\)/);
    }
  });

  it('le défilement ne passe pas à la page derrière une fenêtre', () => {
    expect(css).toMatch(/dialog:modal \{[^}]*overscroll-behavior: contain/);
    expect(css).toMatch(/dialog::backdrop \{[^}]*overflow: hidden[^}]*overscroll-behavior: contain/);
  });

  it('Enregistrer : titre de niveau 1, se ferme aussi d’un clic à côté', async () => {
    oneSwitch();
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    const box = screen.getByRole('dialog', { name: 'Enregistrer le projet' });
    expect(within(box).getByRole('heading', { level: 1, name: 'Enregistrer le projet' })).toBeTruthy();
    expect(box.getAttribute('closedby')).toBe('any');
  });

  it('Annuler ferme Enregistrer d’abord, puis rend le focus au bouton (page plus inerte)', async () => {
    oneSwitch();
    const save = screen.getByRole('button', { name: 'Enregistrer' });
    await fireEvent.click(save);
    await fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(document.querySelector('dialog.save')?.hasAttribute('open')).toBe(false);
    expect(document.activeElement).toBe(save);
  });

  it('Échap (événement cancel natif) ferme Enregistrer, décoche les mots de passe et rend le focus', async () => {
    oneSwitch();
    const save = screen.getByRole('button', { name: 'Enregistrer' });
    save.focus();
    await fireEvent.click(save);
    await fireEvent.click(screen.getByLabelText('Inclure les mots de passe'));
    await fireEvent.keyDown(screen.getByLabelText('Inclure les mots de passe'), { key: 'Escape' });
    expect(document.querySelector('dialog.save')?.hasAttribute('open')).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe(save));
    await new Promise((r) => setTimeout(r, 0)); // « close » arrive après coup, comme dans le navigateur
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect((screen.getByLabelText('Inclure les mots de passe') as HTMLInputElement).checked).toBe(false);
  });

  it('confirmation : titre de niveau 1', async () => {
    oneSwitch();
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer SW1' }));
    expect(within(screen.getByRole('dialog')).getByRole('heading', { level: 1 })).toBeTruthy();
    await fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(app.project!.devices).toHaveLength(1);
  });
});

describe('fenêtre de confirmation', () => {
  it('confirmer supprime une seule fois ; le « close » qui suit ne tranche rien d’autre', async () => {
    oneSwitch();
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer SW1' }));
    await fireEvent.click(within(document.querySelector<HTMLElement>('dialog.confirm')!).getByRole('button', { name: 'Supprimer SW1' }));
    expect(app.project!.devices).toHaveLength(0);
    // Nouvelle question posée tout de suite : l'événement close de la précédente ne doit pas y répondre.
    let answer: boolean | undefined;
    void askConfirm({ title: 'Encore ?', confirm: 'Oui', cancel: 'Non' }).then((v) => (answer = v));
    await new Promise((r) => setTimeout(r, 20));
    expect(answer).toBeUndefined();
    expect(screen.getByRole('dialog', { name: 'Encore ?' })).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Non' }));
    await waitFor(() => expect(answer).toBe(false));
  });
});

describe('thème clair et sombre', () => {
  it('index.html annonce les deux thèmes avant le premier affichage', () => {
    expect(read('index.html')).toMatch(/<meta name="color-scheme" content="light dark"/);
  });

  it('cases à cocher et boutons radio prennent la couleur d’accent', () => {
    expect(css).toMatch(/:root \{[^}]*accent-color: var\(--accent\)/);
  });
});

describe('mise en page', () => {
  it('composants : requêtes de conteneur plutôt que largeur de la fenêtre', () => {
    expect(ui('PlanPanel.svelte')).toMatch(/@container plan \(/);
    expect(ui('PlanPanel.svelte')).not.toMatch(/@media \(max-width/);
    expect(ui('DeviceList.svelte')).toMatch(/@container side \(/);
    expect(ui('DeviceList.svelte')).not.toMatch(/@media \(max-width/);
    expect(ui('forms/L3Fields.svelte')).toMatch(/@container device-form \(/);
    expect(ui('forms/RoutedPorts.svelte')).toMatch(/@container device-form \(/);
    expect(ui('Workspace.svelte')).toMatch(/container: side \/ inline-size/);
    expect(ui('Workspace.svelte')).toMatch(/container: plan \/ inline-size/);
    expect(ui('DeviceForm.svelte')).toMatch(/container: device-form \/ inline-size/);
  });

  it('cibles d’au moins 44 px sur écran tactile', () => {
    expect(css).toMatch(/@media \(pointer: coarse\) \{[^}]*--target-size: 44px/);
    expect(css).toMatch(/min-block-size: var\(--target-size\)/);
  });

  it('écran tactile : le titre d’une section laisse la place au « ? » de 44 px', () => {
    expect(ui('forms/Section.svelte')).toMatch(/@media \(pointer: coarse\) \{[^}]*\.has-help summary \{[^}]*padding-right: calc\(var\(--target-size\)/);
  });

  it('ports routés et SVI : une colonne dès que le formulaire fait moins de 26,5 rem (comme les anciens 520 px)', () => {
    expect(ui('forms/L3Fields.svelte')).toMatch(/@container device-form \(width < 26\.5rem\)/);
    expect(ui('forms/RoutedPorts.svelte')).toMatch(/@container device-form \(width < 26\.5rem\)/);
  });

  it('écran étroit (formulaire pleine largeur) : Supprimer et « Voir la configuration » toujours en icônes', () => {
    const src = ui('DeviceForm.svelte');
    const narrow = src.split('@media (max-width: 900px) {')[1] ?? '';
    expect(narrow).toMatch(/\.remove-text, \.link-text \{[^}]*clip-path/);
    expect(narrow).toMatch(/\.remove \{[^}]*width: 2rem/);
  });

  it('titres équilibrés, paragraphes sans mot orphelin', () => {
    expect(css).toMatch(/h1, h2, h3 \{[^}]*text-wrap: balance/);
    expect(css).toMatch(/p, li \{[^}]*text-wrap: pretty/);
  });

  it('texte masqué visuellement : utilitaire complet', () => {
    expect(css).toMatch(/\.visually-hidden[^{]*\{[^}]*margin: -1px[^}]*/);
  });
});

describe('élément affiché dans la barre latérale', () => {
  it('signalé par une bordure épaissie, pas seulement par la couleur, et visible en couleurs forcées', () => {
    for (const [f, sel] of [['DeviceList.svelte', '.card.current'], ['Workspace.svelte', '.plan-link.current']]) {
      const src = ui(f);
      expect(src, f).toMatch(new RegExp(`\\${sel} \\{[^}]*box-shadow: inset 0 0 0 1px`));
      expect(src, f).toMatch(/@media \(forced-colors: active\)/);
    }
  });
});
