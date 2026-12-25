import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../../src/App.svelte';
import { newProject } from '../../src/model/factories';
import { serializeProject } from '../../src/persistence/file';
import { OPTION_IDS, PROFILES, defaultSettings, isValid, type OptionId } from '../../src/ui/settings-list';
import { SETTINGS_KEY, WELCOME_KEY, isFirstVisit, resetSettings, settings, settingsPage, welcome } from '../../src/ui/settings.svelte';
import { app, closeProject, startFocus } from '../../src/ui/state.svelte';

/** Préconfiguration à la première visite : profil d'usage, puis quelques réglages d'écran. */
beforeEach(() => {
  localStorage.clear();
  resetSettings();
  closeProject();
  settingsPage.open = false;
  welcome.open = true;
});
afterEach(() => {
  cleanup();
  welcome.open = false;
});

const saved = () => JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
const button = (name: string | RegExp) => screen.getByRole('button', { name });

describe('première visite', () => {
  it('détectée tant que Koala n’a rien gardé dans ce navigateur', () => {
    expect(isFirstVisit()).toBe(true);
    localStorage.setItem('koala:autre', 'x');
    expect(isFirstVisit()).toBe(false);
    localStorage.clear();
    localStorage.setItem(WELCOME_KEY, '1');
    expect(isFirstVisit()).toBe(false);
  });

  it('chaque profil ne règle que des options qui existent, avec des valeurs acceptées', () => {
    expect(PROFILES.length).toBeGreaterThan(1);
    for (const p of PROFILES) {
      for (const [id, v] of Object.entries(p.values)) {
        expect(OPTION_IDS).toContain(id);
        expect(isValid(id as OptionId, v)).toBe(true);
      }
    }
  });
});

describe('écran de préconfiguration', () => {
  it('complété : le profil et les réglages choisis sont appliqués, gardés, et l’écran ne revient plus', async () => {
    render(App);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Bienvenue');
    expect(screen.queryByRole('button', { name: 'Nouveau projet' })).toBeNull();
    await fireEvent.click(screen.getByRole('radio', { name: /projette Koala en classe/ }));
    // Appliqué tout de suite : on voit l'effet avant de continuer.
    expect([settings.textSize, settings.codeSize, settings.outputPosition]).toEqual([130, 'l', 'below']);
    await fireEvent.click(button('Suivant'));
    // Seulement ce qui se voit ici : un débutant n'a encore vu ni formulaire ni configuration générée.
    expect([...document.querySelectorAll<HTMLElement>('[data-option]')].map((o) => o.dataset.option)).toEqual(['theme', 'textSize']);
    await fireEvent.click(screen.getByRole('radio', { name: 'en sombre' }));
    await fireEvent.click(button('Commencer'));
    expect(welcome.open).toBe(false);
    expect(button('Nouveau projet')).toBeTruthy();
    expect(localStorage.getItem(WELCOME_KEY)).not.toBeNull();
    await tick();
    expect(saved()).toMatchObject({ textSize: 130, codeSize: 'l', outputPosition: 'below', theme: 'dark' });
    expect(isFirstVisit()).toBe(false);
  });

  it('dit ce que fait Koala avant de demander quoi que ce soit, comme l’accueil qui suit', async () => {
    render(App);
    const says = () => screen.getByText(/devient une configuration Cisco/).textContent;
    const before = says();
    await fireEvent.click(button('Passer'));
    expect(says()).toBe(before);
  });

  it('première visite : le titre n’est pas encadré comme un champ ; relancée, il prend le focus', async () => {
    render(App);
    await tick();
    expect(document.activeElement).toBe(document.body);
    cleanup();
    settingsPage.open = true;
    render(App);
    await tick();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });

  it('changer de profil défait le précédent, pas les réglages choisis à la deuxième étape', async () => {
    render(App);
    await fireEvent.click(screen.getByRole('radio', { name: /projette Koala en classe/ }));
    await fireEvent.click(button('Suivant'));
    await fireEvent.click(screen.getByRole('radio', { name: 'en sombre' }));
    await fireEvent.click(button('Retour'));
    await fireEvent.click(screen.getByRole('radio', { name: /découvre/ }));
    expect({ ...settings }).toEqual({ ...defaultSettings(), theme: 'dark', explanations: true, comments: true });
    // Même une taille que le profil avait donnée : corrigée à la main, elle reste.
    await fireEvent.click(screen.getByRole('radio', { name: /projette Koala en classe/ }));
    settings.textSize = 120;
    await fireEvent.click(screen.getByRole('radio', { name: /découvre/ }));
    expect([settings.textSize, settings.codeSize]).toEqual([120, 'm']);
  });

  it('passé, même après un aller-retour : les réglages restent ceux d’avant, et l’écran ne revient plus', async () => {
    render(App);
    await fireEvent.click(button('Passer'));
    expect(welcome.open).toBe(false);
    expect(localStorage.getItem(WELCOME_KEY)).not.toBeNull();
    expect({ ...settings }).toEqual(defaultSettings());

    welcome.open = true;
    await tick();
    await fireEvent.click(screen.getByRole('radio', { name: /découvre/ }));
    await fireEvent.click(button('Suivant'));
    await fireEvent.click(button('Retour'));
    expect(screen.getByRole('radio', { name: /découvre/ })).toHaveProperty('checked', true);
    await fireEvent.click(button('Passer'));
    expect({ ...settings }).toEqual(defaultSettings());
    await tick();
    expect(saved()).toBeNull();
  });

  it('relancé depuis les paramètres, puis passé : retour aux paramètres, rien n’a changé', async () => {
    welcome.open = false;
    settings.theme = 'dark';
    render(App);
    await fireEvent.click(button('Paramètres'));
    await fireEvent.click(screen.getByRole('button', { name: 'Confidentialité et données' }));
    await fireEvent.click(button('Relancer la préconfiguration'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Bienvenue');
    await fireEvent.click(screen.getByRole('radio', { name: /prépare vite/ }));
    expect(settings.start).toBe('resume');
    await fireEvent.click(button('Passer'));
    expect([settings.theme, settings.start]).toEqual(['dark', 'home']);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Paramètres');
    // Retour là où on était : même rubrique, focus sur le bouton ; l'accueil ne reprendra pas le focus pour lui.
    await tick();
    expect(document.activeElement).toBe(button('Relancer la préconfiguration'));
    expect(startFocus.pending).toBe(false);
  });

  it('changement d’étape : le focus va sur le titre de l’étape, annoncé par les lecteurs d’écran', async () => {
    render(App);
    await fireEvent.click(button('Suivant'));
    await tick();
    expect(document.activeElement?.textContent).toBe('Quel affichage te convient ?');
    await fireEvent.click(button('Retour'));
    await tick();
    expect(document.activeElement?.textContent).toBe('Comment vas-tu utiliser Koala ?');
  });

  it('un fichier glissé pendant la préconfiguration n’ouvre rien derrière elle', async () => {
    render(App);
    const dt = { types: ['Files'], files: [new File([serializeProject(newProject('TP', 'project'), { includePasswords: false })], 'p.json')] };
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: dt });
    window.dispatchEvent(drop);
    await new Promise((r) => setTimeout(r, 20));
    expect(drop.defaultPrevented).toBe(true);
    expect(app.project).toBeNull();
    expect(welcome.open).toBe(true);
  });
});
