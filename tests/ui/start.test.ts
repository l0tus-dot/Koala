import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { app, closeProject, initAutosave } from '../../src/ui/state.svelte';
import { newProject, newSwitch } from '../../src/model/factories';
import { saveDraft } from '../../src/persistence/draft';
import { serializeProject } from '../../src/persistence/file';

beforeEach(() => {
  localStorage.clear();
  closeProject();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('accueil', () => {
  it('propose Nouveau projet et Un seul équipement sans brouillon', () => {
    render(App);
    expect(screen.getByRole('button', { name: 'Nouveau projet' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Un seul équipement' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Reprendre/ })).toBeNull();
  });

  it('« Un seul équipement » crée un projet single avec un switch', async () => {
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Un seul équipement' }));
    expect(app.project?.mode).toBe('single');
    expect(app.project?.devices.map((d) => d.kind)).toEqual(['switch']);
    expect(screen.getByRole('heading', { name: 'Configuration générée' })).toBeTruthy();
  });

  it('propose Reprendre « nom » avec un brouillon', async () => {
    saveDraft(newProject('TP réseau', 'project'));
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Reprendre « TP réseau »' }));
    expect(app.project?.name).toBe('TP réseau');
  });
});

describe('barre de projet', () => {
  it('Nouveau demande confirmation si le projet n’est pas vide', async () => {
    const p = newProject('A', 'project');
    p.devices.push(newSwitch());
    saveDraft(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Reprendre « A »' }));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await fireEvent.click(screen.getByRole('button', { name: 'Nouveau' }));
    expect(confirm).toHaveBeenCalledWith('Le projet en cours sera remplacé. Continuer ?');
    expect(app.project).not.toBeNull();
    confirm.mockReturnValue(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Nouveau' }));
    expect(app.project).toBeNull();
  });

  it('avertit quand les mots de passe sont inclus', async () => {
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(screen.queryByText(/mots de passe en clair/)).toBeNull();
    await fireEvent.click(screen.getByLabelText('Inclure les mots de passe'));
    expect(screen.getByText('Le fichier contiendra les mots de passe en clair. Ne le partage pas.')).toBeTruthy();
  });

  it('télécharge un Blob nommé d’après le projet', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Télécharger' }));
    expect(URL.createObjectURL).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
  });

  it('un fichier invalide affiche l’erreur et garde le projet courant', async () => {
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    const input = screen.getAllByLabelText('Fichier projet')[0] as HTMLInputElement;
    const file = new File(['pas du json'], 'x.json', { type: 'application/json' });
    await fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('pas du JSON'));
    expect(app.project?.name).toBe('Mon projet');
  });

  it('un fichier valide remplace le projet', async () => {
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    const text = serializeProject(newProject('Importé', 'project'), { includePasswords: false });
    const input = screen.getAllByLabelText('Fichier projet')[0] as HTMLInputElement;
    await fireEvent.change(input, { target: { files: [new File([text], 'i.json')] } });
    await waitFor(() => expect(app.project?.name).toBe('Importé'));
  });
});

describe('brouillon automatique', () => {
  it('enregistre après 500 ms sans mots de passe', async () => {
    vi.useFakeTimers();
    initAutosave();
    const p = newProject('Auto', 'project');
    const sw = newSwitch();
    sw.security.enableSecret = 'secret';
    p.devices.push(sw);
    app.project = p;
    await vi.advanceTimersByTimeAsync(100);
    expect(localStorage.getItem('koala:draft')).toBeNull();
    await vi.advanceTimersByTimeAsync(500);
    const saved = localStorage.getItem('koala:draft') ?? '';
    expect(saved).toContain('"name": "Auto"');
    expect(saved).not.toContain('secret');
  });
});
