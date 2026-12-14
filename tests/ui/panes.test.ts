import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { newProject, newSwitch } from '../../src/model/factories';
import workspace from '../../src/ui/Workspace.svelte?raw';
import { closeProject, openProject, showPlan } from '../../src/ui/state.svelte';
import { PANES_KEY, loadFormWidth, paneWidths } from '../../src/ui/panes.svelte';
import { loadSettings, settings } from '../../src/ui/settings.svelte';
import { OPTIONS } from '../../src/ui/settings-list';

const SIDE = 'Largeur du menu';
const FORM = 'Largeur du formulaire';

beforeEach(() => {
  closeProject();
  localStorage.clear();
  Object.assign(paneWidths, { side: null, form: null });
  HTMLElement.prototype.setPointerCapture = vi.fn();
  // jsdom ne calcule pas de mise en page : toute zone mesure 300 px.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 300 } as DOMRect);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function open() {
  const p = newProject('TP', 'project');
  p.devices.push(newSwitch());
  openProject(p);
  render(App);
}
const bar = (name: string) => screen.getByRole('separator', { name });
const main = () => document.querySelector<HTMLElement>('main.workspace')!;
const saved = () => JSON.parse(localStorage.getItem(PANES_KEY)!);

describe('largeur des trois zones', () => {
  it('glisser : la zone suit la souris, sans figer l’autre ; la largeur obtenue est retenue', async () => {
    open();
    expect(main().style.getPropertyValue('--form')).toBe('');
    await fireEvent(bar(FORM), new MouseEvent('pointerdown', { bubbles: true, clientX: 500 }));
    await fireEvent(bar(FORM), new MouseEvent('pointermove', { bubbles: true, clientX: 620 }));
    expect(main().style.getPropertyValue('--form')).toContain('420px');
    expect(main().style.getPropertyValue('--side')).toBe('');
    await fireEvent(bar(FORM), new MouseEvent('lostpointercapture'));
    await waitFor(() => expect(saved()).toEqual({ form: 300 }));
    await fireEvent(bar(FORM), new MouseEvent('pointermove', { bubbles: true, clientX: 900 }));
    expect(paneWidths.form).toBe(300);
  });

  it('chaque barre suit directement la zone qu’elle mesure, même avec des décorations', () => {
    settings.decor = 'wood';
    open();
    expect(bar(SIDE).previousElementSibling).toBe(screen.getByRole('navigation', { name: 'Projet' }));
    expect(bar(FORM).previousElementSibling!.classList.contains('editor')).toBe(true);
  });

  it('option « Barres de largeur » : sans elles, les largeurs déjà réglées restent', async () => {
    open();
    Object.assign(paneWidths, { side: 260, form: 420 });
    settings.paneBars = false;
    await tick();
    expect(screen.queryAllByRole('separator')).toEqual([]);
    expect(main().style.getPropertyValue('--side')).toContain('260px');
    expect(main().style.getPropertyValue('--form')).toContain('420px');
    settings.paneBars = true;
    await tick();
    expect(screen.getAllByRole('separator')).toHaveLength(2);
  });

  it('« Sans effet » : seulement quand aucune barre ne peut s’afficher, équipement seul compris', () => {
    const idle = (menuCollapsed: boolean, outputPosition: string) => !!OPTIONS.paneBars.idle({ menuCollapsed, outputPosition });
    expect(idle(true, 'below')).toBe(true);
    // Équipement seul : sa configuration masquée revient à droite, avec sa barre.
    expect(idle(true, 'hidden')).toBe(false);
    expect(idle(true, 'right')).toBe(false);
    expect(idle(false, 'below')).toBe(false);
  });

  it('un clic sans bouger ne fige rien', async () => {
    open();
    await fireEvent(bar(SIDE), new MouseEvent('pointerdown', { bubbles: true, clientX: 200 }));
    await fireEvent(bar(SIDE), new MouseEvent('pointermove', { bubbles: true, clientX: 200 }));
    await fireEvent(bar(SIDE), new MouseEvent('lostpointercapture'));
    await tick();
    expect(paneWidths.side).toBeNull();
  });

  it('un clic sans bouger garde le réglage, même affiché plus étroit dans une petite fenêtre', async () => {
    open();
    paneWidths.form = 1072; // affiché à 300 px par la fausse mesure
    await fireEvent(bar(FORM), new MouseEvent('pointerdown', { bubbles: true, clientX: 500 }));
    await fireEvent(bar(FORM), new MouseEvent('lostpointercapture'));
    await tick();
    expect(paneWidths.form).toBe(1072);
  });

  it('souris qui tremble, ou revenue au point de départ : réglage d’avant gardé', async () => {
    open();
    for (const path of [[502], [560, 500]]) {
      paneWidths.form = 1072;
      await fireEvent(bar(FORM), new MouseEvent('pointerdown', { bubbles: true, clientX: 500 }));
      for (const clientX of path) await fireEvent(bar(FORM), new MouseEvent('pointermove', { bubbles: true, clientX }));
      await fireEvent(bar(FORM), new MouseEvent('lostpointercapture'));
      await tick();
      expect(paneWidths.form).toBe(1072);
    }
  });

  it('tiré au-delà du bord puis retiré pendant le geste : une largeur utilisable est enregistrée', async () => {
    open();
    await fireEvent(bar(FORM), new MouseEvent('pointerdown', { bubbles: true, clientX: 500 }));
    await fireEvent(bar(FORM), new MouseEvent('pointermove', { bubbles: true, clientX: 10 }));
    showPlan();
    await tick();
    expect(loadFormWidth()).toBe(1);
  });

  it('clavier : flèches ; double-clic ou Entrée remettent la largeur automatique', async () => {
    open();
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(() => ({ width: paneWidths.side ?? 300 }) as DOMRect);
    await fireEvent.keyDown(bar(SIDE), { key: 'ArrowRight' });
    expect(main().style.getPropertyValue('--side')).toContain('316px');
    for (const back of [() => fireEvent.keyDown(bar(SIDE), { key: 'Enter' }), () => fireEvent.dblClick(bar(SIDE))]) {
      paneWidths.side = 250;
      await back();
      expect(main().style.getPropertyValue('--side')).toBe('');
      await waitFor(() => expect(settings.sideWidth).toBeNull());
    }
  });

  it('flèche gauche, Début et Fin ; clic droit ignoré', async () => {
    open();
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockImplementation(() => ({ width: paneWidths.side ?? 300 }) as DOMRect);
    for (const [key, width] of [['ArrowLeft', 284], ['Home', 0], ['End', window.innerWidth]] as const) {
      await fireEvent.keyDown(bar(SIDE), { key });
      expect(paneWidths.side).toBe(width);
    }
    await fireEvent(bar(SIDE), new MouseEvent('pointerdown', { bubbles: true, clientX: 200, button: 2 }));
    await fireEvent(bar(SIDE), new MouseEvent('pointermove', { bubbles: true, clientX: 250 }));
    expect(paneWidths.side).toBe(window.innerWidth);
  });

  it('le pourcentage annoncé suit la zone, même quand c’est l’autre séparateur qui bouge', async () => {
    const changed: (() => void)[] = [];
    vi.stubGlobal('ResizeObserver', class {
      constructor(run: () => void) { changed.push(run); }
      observe() {}
      disconnect() {}
    });
    open();
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockReturnValue({ width: window.innerWidth / 2 } as DOMRect);
    changed.forEach((run) => run());
    await tick();
    expect(bar(FORM).getAttribute('aria-valuenow')).toBe('50');
  });

  it('écran devenu étroit pendant le réglage : la largeur des zones empilées n’est pas retenue', async () => {
    open();
    await fireEvent(bar(SIDE), new MouseEvent('pointerdown', { bubbles: true, clientX: 200 }));
    await fireEvent(bar(SIDE), new MouseEvent('pointermove', { bubbles: true, clientX: 220 }));
    bar(SIDE).style.display = 'none';
    await fireEvent(document.querySelector('[aria-label="Largeur du menu"]')!, new MouseEvent('lostpointercapture'));
    await waitFor(() => expect(loadSettings().sideWidth).toBe(320));
  });

  it('séparateur retiré pendant le réglage (passage au plan) : la largeur est enregistrée', async () => {
    open();
    await fireEvent(bar(FORM), new MouseEvent('pointerdown', { bubbles: true, clientX: 500 }));
    await fireEvent(bar(FORM), new MouseEvent('pointermove', { bubbles: true, clientX: 620 }));
    showPlan();
    await tick();
    expect(saved().form).toBe(420);
  });

  it('feuille de style : la borne du formulaire compte le menu automatique, la configuration garde 18rem', () => {
    // Sinon, vers 900 px, élargir le formulaire le rétrécit (jsdom ne calcule pas la mise en page).
    expect(workspace).toContain('var(--side, var(--side-auto)) - 18rem');
    expect(workspace).not.toContain('minmax(15rem, 1fr)');
  });

  it('plan d’adressage : seul le menu se règle', async () => {
    open();
    showPlan();
    await tick();
    expect(bar(SIDE)).toBeTruthy();
    expect(screen.queryByRole('separator', { name: FORM })).toBeNull();
  });

  it('largeurs relues au démarrage ; valeurs absurdes ignorées', () => {
    localStorage.setItem(PANES_KEY, '{"form":250}');
    expect(loadFormWidth()).toBe(250);
    for (const bad of ['{', 'null', '3', '{"form":-5}', '{"form":"x"}']) {
      localStorage.setItem(PANES_KEY, bad);
      expect(loadFormWidth()).toBeNull();
    }
  });
});
