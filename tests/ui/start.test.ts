import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { answerDialog } from './dialog-helpers';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { addDevice, alerts, app, closeProject, initAutosave, openProject, removeDevice } from '../../src/ui/state.svelte';
import { newProject, newSwitch } from '../../src/model/factories';
import { loadDraft, saveDraft } from '../../src/persistence/draft';
import { projectFileName, serializeProject } from '../../src/persistence/file';

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('accueil', () => {
  it('explique ce que fait Koala et décrit chaque action (nom court, description à part)', () => {
    render(App);
    expect(screen.getByRole('heading', { level: 1, name: 'Koala' })).toBeTruthy();
    expect(screen.getByText(/configuration Cisco prête à coller/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Que veux-tu faire ?' })).toBeTruthy();
    const nouveau = screen.getByRole('button', { name: 'Nouveau projet' });
    expect(nouveau.getAttribute('aria-describedby')).toBeTruthy();
    expect(document.getElementById(nouveau.getAttribute('aria-describedby')!)?.textContent).toMatch(/VLANs/);
    expect(screen.getByRole('button', { name: 'Ouvrir un projet' })).toBeTruthy();
    expect(screen.getByText(/rien ne quitte ton ordinateur/)).toBeTruthy();
    // Le schéma (routeur, switch, VLAN) est décoratif : masqué aux lecteurs d'écran.
    expect(document.querySelector('.topo')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('propose Nouveau projet et Un seul équipement sans brouillon', () => {
    render(App);
    expect(screen.getByRole('button', { name: 'Nouveau projet' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Un seul équipement' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Reprendre/ })).toBeNull();
  });

  it('« Voir un exemple » ouvre le réseau du lycée, complet et sans alerte', async () => {
    render(App);
    const example = screen.getByRole('button', { name: 'Voir un exemple' });
    expect(document.getElementById(example.getAttribute('aria-describedby')!)?.textContent).toMatch(/^6 réseaux/);
    expect(example.getAttribute('aria-expanded')).toBe('false');
    await fireEvent.click(example);
    expect(example.getAttribute('aria-expanded')).toBe('true');
    await fireEvent.click(screen.getByRole('button', { name: 'Lycée' }));
    await waitFor(() => expect(app.project?.devices.map((d) => d.hostname)).toEqual(['R1', 'SW1', 'SW2']));
    expect(alerts()).toEqual([]);
  });

  it('« Voir un exemple » se replie au second clic', async () => {
    render(App);
    const example = screen.getByRole('button', { name: 'Voir un exemple' });
    await fireEvent.click(example);
    await fireEvent.click(example);
    expect(example.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Lycée' })).toBeNull();
  });

  it('« Voir un exemple » rouvre toujours l’exemple d’origine, même modifié avant', async () => {
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Voir un exemple' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Lycée' }));
    app.project!.devices[0].hostname = 'MODIFIE';
    closeProject();
    localStorage.clear();
    await fireEvent.click(await screen.findByRole('button', { name: 'Voir un exemple' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Lycée' }));
    await waitFor(() => expect(app.project?.devices[0].hostname).toBe('R1'));
  });

  it('« Voir un exemple » demande avant de remplacer un brouillon', async () => {
    const p = newProject('Mon TP', 'project');
    p.devices.push(newSwitch());
    saveDraft(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Voir un exemple' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Lycée' }));
    await answerDialog('Garder');
    expect(app.project).toBeNull();
    expect(loadDraft()?.name).toBe('Mon TP');
    await fireEvent.click(screen.getByRole('button', { name: 'Lycée' }));
    await answerDialog('Remplacer le brouillon');
    await waitFor(() => expect(app.project?.devices).toHaveLength(3));
  });

  it('« Un seul équipement » propose Un switch ou Un routeur (M8)', async () => {
    render(App);
    const single = screen.getByRole('button', { name: 'Un seul équipement' });
    expect(single.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Un switch' })).toBeNull();
    await fireEvent.click(single);
    expect(single.getAttribute('aria-expanded')).toBe('true');
    await fireEvent.click(screen.getByRole('button', { name: 'Un routeur' }));
    expect(app.project?.mode).toBe('single');
    expect(app.project?.devices.map((d) => d.kind)).toEqual(['router']);
  });

  it('« Un seul équipement » puis « Un switch » crée un projet single avec un switch', async () => {
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Un seul équipement' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Un switch' }));
    expect(app.project?.mode).toBe('single');
    expect(app.project?.devices.map((d) => d.kind)).toEqual(['switch']);
    expect(screen.getByRole('heading', { name: 'Configuration de SW1' })).toBeTruthy();
  });

  it('propose Reprendre « nom » avec un brouillon', async () => {
    saveDraft(newProject('TP réseau', 'project'));
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Reprendre « TP réseau »' }));
    expect(app.project?.name).toBe('TP réseau');
  });
});

describe('accueil : brouillon non vide (C1)', () => {
  const TITLE = 'Remplacer le brouillon « TP réseau » ?';
  const REPLACE = 'Remplacer le brouillon';
  function draftWithSwitch() {
    const p = newProject('TP réseau', 'project');
    p.devices.push(newSwitch());
    saveDraft(p);
  }
  const heading = () => within(screen.getByRole('dialog')).getByRole('heading').textContent;

  it('Nouveau projet demande confirmation (fenêtre de l’application) et garde le brouillon si on refuse', async () => {
    draftWithSwitch();
    render(App);
    const native = vi.spyOn(window, 'confirm');
    screen.getByRole('button', { name: 'Nouveau projet' }).focus();
    await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    expect(heading()).toBe(TITLE);
    await answerDialog('Garder');
    expect(app.project).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Nouveau projet' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    await answerDialog(REPLACE);
    await tick();
    expect(app.project?.name).toBe('Mon projet');
    expect(native).not.toHaveBeenCalled();
  });

  it('Un switch / Un routeur demandent confirmation', async () => {
    draftWithSwitch();
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Un seul équipement' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Un switch' }));
    expect(heading()).toBe(TITLE);
    await answerDialog('Garder');
    await fireEvent.click(screen.getByRole('button', { name: 'Un routeur' }));
    expect(heading()).toBe(TITLE);
    await answerDialog('Garder');
    expect(app.project).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Un routeur' }));
    await answerDialog(REPLACE);
    await tick();
    expect(app.project?.devices.map((d) => d.kind)).toEqual(['router']);
  });

  it('Ouvrir demande confirmation avant le choix du fichier', async () => {
    draftWithSwitch();
    render(App);
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    await fireEvent.click(screen.getByRole('button', { name: 'Ouvrir un projet' }));
    expect(heading()).toBe(TITLE);
    expect(click).not.toHaveBeenCalled();
    await answerDialog('Garder');
    expect(click).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: 'Ouvrir un projet' }));
    await answerDialog(REPLACE);
    await tick();
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ouvrir un projet' }));
  });

  it('un fichier déposé sur l’accueil demande confirmation', async () => {
    draftWithSwitch();
    render(App);
    const text = serializeProject(newProject('Déposé', 'project'), { includePasswords: false });
    await fireEvent.drop(window, { dataTransfer: { files: [new File([text], 'd.json')] } });
    expect(heading()).toBe(TITLE);
    await answerDialog('Garder');
    await tick();
    expect(app.project).toBeNull();
    expect(loadDraft()?.name).toBe('TP réseau');
  });

  it('brouillon vide : aucune confirmation', async () => {
    saveDraft(newProject('Vide', 'project'));
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    await tick();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(app.project?.name).toBe('Mon projet');
  });
});

describe('barre de projet', () => {
  it('Accueil revient à l’accueil sans question, brouillon gardé (R2)', async () => {
    const p = newProject('A', 'project');
    p.devices.push(newSwitch());
    saveDraft(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Reprendre « A »' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Accueil' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(app.project).toBeNull();
    expect(loadDraft()?.devices).toHaveLength(1);
    // L'accueil confirme avant d'écraser ce brouillon.
    await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    expect(within(screen.getByRole('dialog')).getByRole('heading').textContent).toBe('Remplacer le brouillon « A » ?');
    await answerDialog('Garder');
    expect(app.project).toBeNull();
  });

  it('Ouvrir demande confirmation si le projet n’est pas vide (M7)', async () => {
    const p = newProject('A', 'project');
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    await fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }));
    expect(within(screen.getByRole('dialog')).getByRole('heading').textContent).toBe('Remplacer le projet « A » ?');
    await answerDialog('Garder');
    expect(click).not.toHaveBeenCalled();
    await fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }));
    await answerDialog('Remplacer le projet');
    await tick();
    expect(click).toHaveBeenCalledTimes(1);
    // Fenêtre fermée par une confirmation : le focus revient au bouton Ouvrir (retour du choix de fichier).
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ouvrir' }));
  });

  it('Ouvrir sans confirmation quand le projet est vide', async () => {
    openProject(newProject('Vide', 'project'));
    render(App);
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    await fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }));
    await tick();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('avertit quand les mots de passe sont inclus', async () => {
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(screen.queryByText(/mots de passe en clair/)).toBeNull();
    await fireEvent.click(screen.getByLabelText('Inclure les mots de passe'));
    expect(screen.getByText('Le fichier contiendra les mots de passe en clair. Ne le partage pas.')).toBeTruthy();
  });

  describe('enregistrement', () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    let blobs: Blob[];
    let names: string[];
    beforeEach(() => {
      blobs = [];
      names = [];
      URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return 'blob:x'; });
      URL.revokeObjectURL = vi.fn();
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        names.push(this.download);
      });
    });
    afterEach(() => {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    });

    async function openWithSecret() {
      const p = newProject('Mon TP', 'project');
      const sw = newSwitch();
      sw.security.enableSecret = 'topsecret';
      p.devices.push(sw);
      saveDraft(p);
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Reprendre « Mon TP »' }));
      app.project!.devices[0].security.enableSecret = 'topsecret';
    }

    it('télécharge sans mots de passe par défaut, nom de fichier du projet, révoque l’URL', async () => {
      vi.useFakeTimers();
      await openWithSecret();
      await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
      await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le projet (.json)' }));
      expect(names).toEqual([projectFileName(app.project!)]);
      expect(await blobs[0].text()).not.toContain('topsecret');
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1000);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    });

    it('inclut les mots de passe quand la case est cochée', async () => {
      await openWithSecret();
      await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
      await fireEvent.click(screen.getByLabelText('Inclure les mots de passe'));
      await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer le projet (.json)' }));
      expect(await blobs[0].text()).toContain('topsecret');
    });

    it('Annuler réinitialise la case et rend le focus à Enregistrer', async () => {
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
      const save = screen.getByRole('button', { name: 'Enregistrer' });
      await fireEvent.click(save);
      const box = screen.getByLabelText('Inclure les mots de passe') as HTMLInputElement;
      await waitFor(() => expect(document.activeElement).toBe(box));
      await fireEvent.click(box);
      await fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
      expect(document.activeElement).toBe(save);
      await fireEvent.click(save);
      expect((screen.getByLabelText('Inclure les mots de passe') as HTMLInputElement).checked).toBe(false);
      expect(screen.queryByText(/mots de passe en clair/)).toBeNull();
    });

    describe('boîte modale native (C3)', () => {
      const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
      let showModal: ReturnType<typeof vi.fn>;
      let close: ReturnType<typeof vi.fn>;
      beforeEach(() => {
        showModal = vi.fn(function (this: HTMLDialogElement) {
          if (this.hasAttribute('open')) throw new Error('InvalidStateError');
          this.setAttribute('open', '');
        });
        // Comme le navigateur : close() retire « open » puis émet « close ».
        close = vi.fn(function (this: HTMLDialogElement) {
          if (!this.hasAttribute('open')) return;
          this.removeAttribute('open');
          this.dispatchEvent(new Event('close'));
        });
        proto.showModal = showModal;
        proto.close = close;
      });
      afterEach(() => {
        delete proto.showModal;
        delete proto.close;
      });

      it('Enregistrer ouvre la boîte en modale (au-dessus de l’en-tête collant), Annuler la ferme', async () => {
        render(App);
        await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
        const save = screen.getByRole('button', { name: 'Enregistrer' });
        await fireEvent.click(save);
        expect(showModal).toHaveBeenCalledTimes(1);
        const box = screen.getByLabelText('Inclure les mots de passe') as HTMLInputElement;
        await waitFor(() => expect(document.activeElement).toBe(box));
        await fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
        expect(close).toHaveBeenCalled();
        expect(document.querySelector('dialog.save')?.hasAttribute('open')).toBe(false);
        expect(document.activeElement).toBe(save);
      });

      it('Échap du navigateur (événement close) remet la case à zéro et rend le focus', async () => {
        render(App);
        await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
        const save = screen.getByRole('button', { name: 'Enregistrer' });
        await fireEvent.click(save);
        await fireEvent.click(screen.getByLabelText('Inclure les mots de passe'));
        const dialog = document.querySelector<HTMLDialogElement>('dialog.save')!;
        dialog.removeAttribute('open');
        await fireEvent(dialog, new Event('close'));
        expect(document.activeElement).toBe(save);
        await fireEvent.click(save);
        expect(showModal).toHaveBeenCalledTimes(2);
        expect((screen.getByLabelText('Inclure les mots de passe') as HTMLInputElement).checked).toBe(false);
      });
    });

    it('Échap ferme la boîte et décoche la case', async () => {
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
      await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
      await fireEvent.click(screen.getByLabelText('Inclure les mots de passe'));
      await fireEvent.keyDown(window, { key: 'Escape' });
      expect(document.querySelector('dialog.save')?.hasAttribute('open')).toBe(false);
      // Le navigateur émet « close » après coup : on le laisse arriver.
      await new Promise((r) => setTimeout(r, 0));
      await fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
      expect((screen.getByLabelText('Inclure les mots de passe') as HTMLInputElement).checked).toBe(false);
    });
  });

  describe('glisser-déposer', () => {
    it('ouvre un .json déposé sur la fenêtre', async () => {
      render(App);
      const text = serializeProject(newProject('Déposé', 'project'), { includePasswords: false });
      await fireEvent.dragEnter(window, { dataTransfer: { types: ['Files'] } });
      expect(screen.getByText(/Dépose le fichier/)).toBeTruthy();
      await fireEvent.drop(window, { dataTransfer: { files: [new File([text], 'd.json')] } });
      await waitFor(() => expect(app.project?.name).toBe('Déposé'));
      expect(screen.queryByText(/Dépose le fichier/)).toBeNull();
    });

    it('un texte glissé n’affiche pas le voile et n’est pas intercepté (C6)', async () => {
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
      const text = { types: ['text/plain'], files: [] };
      await fireEvent.dragEnter(window, { dataTransfer: text });
      expect(screen.queryByText(/Dépose le fichier/)).toBeNull();
      const over = new Event('dragover', { bubbles: true, cancelable: true });
      Object.defineProperty(over, 'dataTransfer', { value: text });
      window.dispatchEvent(over);
      expect(over.defaultPrevented).toBe(false);
      const drop = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(drop, 'dataTransfer', { value: text });
      window.dispatchEvent(drop);
      expect(drop.defaultPrevented).toBe(false);
    });

    it('un fichier invalide déposé affiche le bandeau sans toucher au projet', async () => {
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Nouveau projet' }));
      await fireEvent.drop(window, { dataTransfer: { files: [new File(['{"a":1}'], 'x.json')] } });
      await waitFor(() => expect(screen.getByRole('alert').textContent).toContain("n'est pas un projet Koala"));
      expect(app.project?.name).toBe('Mon projet');
    });

    it('demande confirmation avant de remplacer un projet non vide (M7)', async () => {
      const p = newProject('Actuel', 'project');
      p.devices.push(newSwitch());
      openProject(p);
      render(App);
      const text = serializeProject(newProject('Déposé', 'project'), { includePasswords: false });
      await fireEvent.drop(window, { dataTransfer: { files: [new File([text], 'd.json')] } });
      expect(within(screen.getByRole('dialog')).getByRole('heading').textContent).toBe('Remplacer le projet « Actuel » ?');
      await answerDialog('Garder');
      await tick();
      expect(app.project?.name).toBe('Actuel');
      await fireEvent.drop(window, { dataTransfer: { files: [new File([text], 'd.json')] } });
      await answerDialog('Remplacer le projet');
      await waitFor(() => expect(app.project?.name).toBe('Déposé'));
    });

    it('lecture impossible : message dédié', async () => {
      render(App);
      const bad = new File(['x'], 'x.json');
      bad.text = () => Promise.reject(new Error('io'));
      await fireEvent.drop(window, { dataTransfer: { files: [bad] } });
      await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Impossible de lire ce fichier.'));
    });
  });

  describe('équipements', () => {
    it('addDevice choisit le plus petit numéro libre', () => {
      app.project = newProject('N', 'project');
      addDevice('switch');
      addDevice('switch');
      addDevice('router');
      const sw1 = app.project.devices.find((d) => d.hostname === 'SW1')!;
      removeDevice(sw1.id);
      addDevice('switch');
      addDevice('switch');
      expect(app.project.devices.map((d) => d.hostname).sort()).toEqual(['R1', 'SW1', 'SW2', 'SW3']);
    });

    it('closeProject enregistre le brouillon immédiatement', () => {
      app.project = newProject('Flush', 'project');
      closeProject();
      expect(loadDraft()?.name).toBe('Flush');
    });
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
    const draft = loadDraft();
    expect(draft?.name).toBe('Auto');
    expect(draft?.devices).toHaveLength(1);
  });
});

describe('alertes calculées une seule fois (M11)', () => {
  it('alerts() renvoie le même tableau tant que le projet ne change pas', async () => {
    const p = newProject('Memo', 'project');
    p.devices.push(newSwitch());
    openProject(p);
    const first = alerts();
    expect(alerts()).toBe(first);
    app.project!.devices[0].hostname = '1SW';
    await tick();
    const next = alerts();
    expect(next).not.toBe(first);
    expect(next.some((a) => a.code === 'hostname-invalid')).toBe(true);
    expect(alerts()).toBe(next);
  });
});

