import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { APP_VERSION, BUILD_DATE } from '../../src/version';
import { newProject, newSwitch } from '../../src/model/factories';
import { saveDraft } from '../../src/persistence/draft';

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const source = (...path: string[]) => readFileSync(join(process.cwd(), ...path), 'utf8').replace(/\r\n/g, '\n');

function project() {
  const p = newProject('TP', 'project');
  p.vlans.push({ id: 10, name: 'A', network: '' }, { id: 20, name: 'B', network: '' });
  p.devices.push(newSwitch());
  openProject(p);
  render(App);
}

describe('accès direct à la configuration sur téléphone (point 4)', () => {
  it('« Voir la configuration » dans l’en-tête mène à la configuration, avec un retour', () => {
    project();
    const head = document.querySelector<HTMLElement>('.device-head')!;
    const link = within(head).getByRole('link', { name: 'Voir la configuration' });
    const target = document.getElementById(link.getAttribute('href')!.slice(1))!;
    expect(target.textContent).toBe('Configuration générée');
    expect(target.getAttribute('tabindex')).toBe('-1');
    const back = screen.getByRole('link', { name: 'Revenir au formulaire' });
    const form = document.getElementById(back.getAttribute('href')!.slice(1))!;
    expect(form.closest('.device-form')).toBeTruthy();
    expect(form.getAttribute('tabindex')).toBe('-1');
  });
});

describe('barre du projet (points 8, 9, 17)', () => {
  it('« Accueil » remplace « Nouveau » et ramène à l’accueil', async () => {
    project();
    expect(screen.queryByRole('button', { name: 'Nouveau' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Accueil' }));
    expect(app.project).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Koala' })).toBeTruthy();
  });

  it('la fenêtre Enregistrer a un titre visible, une explication et « Télécharger le projet (.json) »', async () => {
    project();
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    const dialog = screen.getByRole('dialog', { name: 'Enregistrer le projet' });
    expect(within(dialog).getByRole('heading', { name: 'Enregistrer le projet' })).toBeTruthy();
    expect(within(dialog).getByText(/fichier \.json/)).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Télécharger le projet (.json)' })).toBeTruthy();
  });

  it('le nom du projet rétrécit sous 1150 px ; les boutons de fichier passent à la ligne si besoin', () => {
    const css = source('src', 'ui', 'ProjectBar.svelte');
    expect(css).toMatch(/\.file \{[^}]*flex-wrap: wrap/);
    expect(css).toMatch(/@media \(max-width: 71\.875rem\) \{[^@]*\.name input \{[^}]*width/);
  });
});

describe('pluriel de VLAN (point 13)', () => {
  it('« 2 VLANs » dans la barre latérale, « 1 VLAN » au singulier', async () => {
    project();
    expect(screen.getByRole('button', { name: /^Plan d'adressage/ }).textContent).toContain('2 VLANs');
    app.project!.vlans.pop();
    await tick();
    expect(screen.getByRole('button', { name: /^Plan d'adressage/ }).textContent).toMatch(/1 VLAN$/);
  });
});

describe('styles (points 15, 19, 25, 28)', () => {
  const theme = source('src', 'ui', 'theme.css');
  it('cases à cocher d’environ 18 px, remplies de la couleur d’accent une fois cochées', () => {
    expect(theme).toMatch(/input\[type='checkbox'\] \{[^}]*width: 18px;[^}]*height: 18px;/);
    expect(theme).toMatch(/input\[type='checkbox'\]:checked \{[^}]*background-color: var\(--accent\)/);
  });
  it('boutons de retrait des lignes : « Retirer » court à l’écran, nom complet pour les lecteurs d’écran', () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
      .flatMap((e) => e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.svelte') ? [join(dir, e.name)] : []);
    const long = files(join(process.cwd(), 'src', 'ui'))
      .filter((f) => /onclick=\{\(\) => remove\w*\([^)]*\)\}\s*>\s*(Retirer|Supprimer) /.test(readFileSync(f, 'utf8')));
    expect(long).toEqual([]);
    expect(theme).toMatch(/button\.row-remove \{[^}]*justify-self: start/);
  });
  it('les interrupteurs ne collent pas aux champs du dessus, sans espace doublé', () => {
    // Marges (qui fusionnent entre voisins), pas de remplissage qui s'additionne.
    expect(theme).toMatch(/\.checks \{[^}]*margin-block: 0\.6rem/);
    expect(theme).not.toMatch(/\.checks \{[^}]*padding-block/);
    expect(theme).toMatch(/\.entry > \.checks \{ margin-block: 0; \}/);
    expect(source('src', 'ui', 'forms', 'VlanChecks.svelte')).toMatch(/\.vlan-checks \.checks \{[^}]*margin-block: 0/);
    expect(source('src', 'ui', 'forms', 'NatSources.svelte')).toMatch(/\.sources \.checks \{ margin-top: 0; \}/);
  });
  it('relecture des contrôles : ordre du clavier, focus, couleurs forcées', () => {
    // L'ordre visuel suit l'ordre du code (pas de propriété order sur les lignes de saisie).
    expect(theme).not.toMatch(/\.entry > [^{]*\{[^}]*order:/);
    // Le contour de focus du premier contrôle d'une section n'est pas coupé.
    expect(theme).toMatch(/details\.section::details-content \{[^}]*overflow-clip-margin/);
    // En contraste élevé, la pastille choisie qui a le focus garde un repère visible.
    expect(theme).toMatch(/@media \(forced-colors: active\) \{[^@]*\.chip:has\(input:focus-visible\) \{ outline: 3px solid CanvasText/);
    // La pastille choisie ne change pas de largeur (pas de gras).
    expect(theme).not.toMatch(/\.chip:has\(input:checked\) \{[^}]*font-weight/);
    // Flèche des sections et icône d'alerte visibles en contraste élevé.
    expect(source('src', 'ui', 'forms', 'Section.svelte')).toMatch(/forced-colors: active[^}]*summary::after[^}]*CanvasText/);
    expect(theme).toMatch(/forced-colors: active[^}]*\.field-warn::before[^}]*CanvasText/);
    // L'assistant VLSM ne remplace pas la flèche dessinée des listes.
    expect(source('src', 'ui', 'VlsmAssistant.svelte')).not.toMatch(/\bselect \{[^}]*background:/);
    // Un seul décalage au clic sur les actions de l'accueil.
    expect(source('src', 'ui', 'StartScreen.svelte')).not.toMatch(/\.act:active/);
  });
  it('options de formulaire en interrupteurs, case native rendue en couleurs forcées', () => {
    expect(theme).toMatch(/:is\(\.checks, \.check\) input\[type='checkbox'\]:checked \{[^}]*background-position: right/);
    expect(theme).toMatch(/@media \(forced-colors: active\) \{[^@]*input\[type='checkbox'\][^{]*\{ appearance: auto;/);
  });
  it('texte d’exemple lisible en thème sombre', () => {
    expect(theme).toMatch(/::placeholder \{ color: var\(--muted\); opacity: 1; \}/);
  });
  it('le bouton « Plan d’adressage » a un léger fond au repos', () => {
    const ws = source('src', 'ui', 'Workspace.svelte');
    const rule = /\.plan-link \{([^}]*)\}/.exec(ws)![1];
    expect(rule).not.toMatch(/background: transparent/);
    expect(rule).toMatch(/background: /);
  });
  it('le bouton d’aide ne déborde plus sur le champ en dessous', () => {
    const help = source('src', 'ui', 'HelpTip.svelte');
    const margin = /\.help-btn \{[^}]*margin: ([^;]*);/.exec(help)![1];
    expect(margin.split(' ')[2]).toBe('0');
  });
});

describe('en-tête collant du formulaire (points 16 et 21)', () => {
  it('Supprimer : icône et texte, le texte se masque visuellement sur écran moyen ou étroit sans changer le nom', () => {
    project();
    const button = screen.getByRole('button', { name: 'Supprimer SW1' });
    expect(button.querySelector('svg')).toBeTruthy();
    const css = source('src', 'ui', 'DeviceForm.svelte');
    expect(css).toMatch(/@container device-form \(width < 32rem\) \{[^@]*\.remove-text[^{]*\{[^}]*clip-path/);
  });

  it('collant seulement si l’écran est assez haut, marge de défilement à sa hauteur réelle', () => {
    const css = source('src', 'ui', 'DeviceForm.svelte');
    expect(css).toMatch(/@media \(min-height: 700px\) \{[^@]*\.device-head \{[^}]*position: sticky/);
    const ws = source('src', 'ui', 'Workspace.svelte');
    expect(ws).toMatch(/scroll-padding-top: calc\(var\(--device-head-h/);
  });
});

describe('accueil (points 18, 22, 26)', () => {
  it('<main>, une explication sous chaque choix, version et date en bas', () => {
    render(App);
    const main = screen.getByRole('main');
    expect(main.tagName).toBe('MAIN');
    const describedText = (name: string) => {
      const b = screen.getByRole('button', { name });
      return document.getElementById(b.getAttribute('aria-describedby') ?? '')?.textContent ?? '';
    };
    expect(describedText('Nouveau projet')).toMatch(/plan d'adressage/i);
    expect(describedText('Un seul équipement')).toMatch(/switch ou un routeur/i);
    expect(main.textContent).toContain(`Version ${APP_VERSION}`);
    expect(main.textContent).toContain(BUILD_DATE);
  });

  it('« Nouveau projet » : focus sur le titre du plan', async () => {
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    await tick();
    const title = screen.getByRole('heading', { name: "Plan d'adressage" });
    expect(title.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(title);
  });

  it('« Un switch » : focus sur le titre de l’équipement', async () => {
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Un seul équipement' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Un switch' }));
    await tick();
    const title = screen.getByRole('heading', { level: 2, name: /^SW1/ });
    expect(title.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(title);
  });

  it('« Reprendre » : focus sur le titre de l’équipement du brouillon', async () => {
    const p = newProject('Brouillon', 'project');
    p.devices.push(newSwitch());
    saveDraft(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: /^Reprendre/ }));
    await tick();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: /^SW1/ }));
  });

  it('« Accueil » : focus sur le titre de l’accueil', async () => {
    project();
    await fireEvent.click(screen.getByRole('button', { name: 'Accueil' }));
    await tick();
    const h1 = screen.getByRole('heading', { level: 1, name: 'Koala' });
    expect(h1.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(h1);
  });
});

describe('tableau VLSM (point 27)', () => {
  it('zone de défilement nommée et focusable, tableau légendé', async () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'A', network: '', hostsWanted: 10 });
    openProject(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
    await fireEvent.input(screen.getByLabelText('Réseau de départ'), { target: { value: '10.0.0.0/24' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Calculer' }));
    const region = screen.getByRole('region', { name: 'Résultat VLSM' });
    expect(region.getAttribute('tabindex')).toBe('0');
    const table = within(region).getByRole('table');
    expect(table.querySelector('caption')?.textContent).toBeTruthy();
  });
});
