import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { answerDialog } from './dialog-helpers';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import { generateDevice } from '../../src/generators/cisco-ios';
import { renderConfig } from '../../src/generators/render';
import { resetSettings } from '../../src/ui/settings.svelte';
import type { Project, SwitchDevice } from '../../src/model/types';

beforeEach(() => {
  closeProject();
  resetSettings(); // valeurs par défaut de l'application
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function secure(d: { security: SwitchDevice['security'] }) {
  d.security.enableSecret = 'Secret1';
  d.security.consolePassword = 'Console1';
  d.security.vtyPassword = 'Vty1';
}

function switchProject(): Project {
  const p = newProject('Mon TP', 'project');
  p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.254' });
  const sw = newSwitch() as SwitchDevice;
  sw.vlanIds = [10];
  secure(sw);
  p.devices.push(sw);
  return p;
}

const expected = (comments: boolean) => {
  const p = JSON.parse(JSON.stringify(app.project)) as Project;
  return renderConfig(generateDevice(p, p.devices[0]), { comments });
};

/** « Tout télécharger » : sur la page « Configurations ». */
async function downloadAll() {
  await fireEvent.click(screen.getByRole('button', { name: /^Configurations/ }));
  await fireEvent.click(screen.getByRole('button', { name: 'Tout télécharger' }));
}

describe('panneau de configuration', () => {
  it('la case Commentaires est décochée au démarrage', async () => {
    vi.resetModules();
    const fresh = await import('../../src/ui/settings.svelte');
    expect(fresh.settings.comments).toBe(false);
  });

  it('affiche vlan 10 sans lignes ! dans les blocs', async () => {
    openProject(switchProject());
    render(App);
    expect((screen.getByLabelText('Commentaires') as HTMLInputElement).checked).toBe(false);
    const pre = () => [...document.querySelectorAll('.output pre')].map((e) => e.textContent ?? '').join('\n');
    expect(pre()).toContain('vlan 10');
    expect(pre().split('\n').some((l) => l.startsWith('!'))).toBe(false);
  });

  it('Copier envoie exactement renderConfig et confirme', async () => {
    openProject(switchProject());
    render(App);
    const writeText = vi.fn().mockResolvedValue(undefined);
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    try {
      await fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
      await tick();
      expect(writeText).toHaveBeenCalledWith(expected(false));
      expect(expected(false).split('\n').some((l) => l.startsWith('!'))).toBe(false);
      expect(await screen.findByText(/^Configuration copiée/)).toBeTruthy();
      await fireEvent.click(screen.getByLabelText('Commentaires'));
      await fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
      await tick();
      expect(writeText).toHaveBeenLastCalledWith(expected(true));
    } finally {
      if (orig) Object.defineProperty(navigator, 'clipboard', orig);
      else delete (navigator as unknown as Record<string, unknown>).clipboard;
    }
  });

  it('sans presse-papiers (page non sécurisée) : même repli (C4)', async () => {
    openProject(switchProject());
    render(App);
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    try {
      await fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
      expect((await screen.findByLabelText('Configuration à copier') as HTMLTextAreaElement).value).toBe(expected(false));
    } finally {
      if (orig) Object.defineProperty(navigator, 'clipboard', orig);
      else delete (navigator as unknown as Record<string, unknown>).clipboard;
    }
  });

  it('« Configuration copiée. » disparaît après une modification (C4)', async () => {
    openProject(switchProject());
    render(App);
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
    try {
      await fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
      expect(await screen.findByText(/^Configuration copiée/)).toBeTruthy();
      app.project!.devices[0].hostname = 'SW9';
      await tick();
      expect(screen.queryByText('Configuration copiée.')).toBeNull();
    } finally {
      if (orig) Object.defineProperty(navigator, 'clipboard', orig);
      else delete (navigator as unknown as Record<string, unknown>).clipboard;
    }
  });

  it('Copier signale un échec et propose la configuration complète, sélectionnée (C4)', async () => {
    openProject(switchProject());
    render(App);
    const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('no')) }, configurable: true,
    });
    try {
      await fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
      expect(await screen.findByText('Copie impossible : la configuration est sélectionnée ci-dessous, copie-la avec Ctrl+C. Elle contient des mots de passe en clair.')).toBeTruthy();
      const area = screen.getByLabelText('Configuration à copier') as HTMLTextAreaElement;
      expect(area.value).toBe(expected(false));
      expect(document.activeElement).toBe(area);
      expect([area.selectionStart, area.selectionEnd]).toEqual([0, area.value.length]);
      // Une modification rend la zone périmée : elle disparaît avec le message.
      app.project!.devices[0].hostname = 'SW9';
      await tick();
      expect(screen.queryByLabelText('Configuration à copier')).toBeNull();
      expect(screen.queryByText(/Copie impossible/)).toBeNull();
    } finally {
      if (orig) Object.defineProperty(navigator, 'clipboard', orig);
      else delete (navigator as unknown as Record<string, unknown>).clipboard;
    }
  });

  it('les explications sont repliées par défaut, même avec Commentaires coché', async () => {
    openProject(switchProject());
    render(App);
    const open = () => [...document.querySelectorAll('article details')].map((d) => (d as HTMLDetailsElement).open);
    expect(open().length).toBeGreaterThan(0);
    expect(open().some(Boolean)).toBe(false);
    await fireEvent.click(screen.getByLabelText('Commentaires'));
    expect(open().some(Boolean)).toBe(false);
  });

  it('Tout déplier / Tout replier ouvre et ferme toutes les explications', async () => {
    openProject(switchProject());
    render(App);
    const open = () => [...document.querySelectorAll('article details')].map((d) => (d as HTMLDetailsElement).open);
    await fireEvent.click(screen.getByRole('button', { name: 'Réglages de la configuration' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Explications' }));
    expect(open().every(Boolean)).toBe(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Explications' }));
    expect(open().some(Boolean)).toBe(false);
    expect(screen.getByRole('button', { name: 'Explications' })).toBeTruthy();
  });

  it('une explication s’ouvre seule, sans ouvrir les autres', async () => {
    openProject(switchProject());
    render(App);
    const details = [...document.querySelectorAll('article details')] as HTMLDetailsElement[];
    expect(details.length).toBeGreaterThan(1);
    details[0].open = true;
    await fireEvent(details[0], new Event('toggle'));
    expect(details[0].open).toBe(true);
    expect(details.slice(1).some((d) => d.open)).toBe(false);
  });

  it('la case Commentaires ne touche pas aux explications dépliées', async () => {
    openProject(switchProject());
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Réglages de la configuration' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Explications' }));
    await fireEvent.click(screen.getByLabelText('Commentaires'));
    await fireEvent.click(screen.getByLabelText('Commentaires'));
    expect([...document.querySelectorAll('article details')].every((d) => (d as HTMLDetailsElement).open)).toBe(true);
  });

  it('une génération qui plante affiche un message au lieu de casser l’interface', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = newProject('Cassé', 'project');
    const r = newRouter();
    (r as unknown as { staticRoutes: unknown[] }).staticRoutes = [{}];
    p.devices.push(r);
    openProject(p);
    render(App);
    expect(screen.getByText('Impossible de générer la configuration : vérifie les champs signalés.')).toBeTruthy();
    expect(document.querySelectorAll('.output pre')).toHaveLength(0);
    expect(screen.getByRole('heading', { name: 'Configuration de R1' })).toBeTruthy();
  });

  it('rappelle de coller sur un équipement vierge (M6)', () => {
    openProject(switchProject());
    render(App);
    expect(document.querySelector<HTMLDetailsElement>('.output .paste')!.open).toBe(false);
    expect(screen.getByText(/^Équipement vierge : réponds « no »/)).toBeTruthy();
    expect(screen.getByText(/^Le texte et les fichiers contiennent les mots de passe en clair/)).toBeTruthy();
  });

  it("état vide sans équipement", () => {
    // Projet complet vide : il s'ouvre sur le plan ; l'équipement seul sans équipement montre la configuration.
    openProject(newProject('Vide', 'single'));
    render(App);
    expect(screen.getByText('Ajoute un équipement pour voir sa configuration.')).toBeTruthy();
  });

  describe('téléchargements', () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    let blobs: Blob[];
    let names: string[];
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      blobs = [];
      names = [];
      URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return 'blob:x'; });
      URL.revokeObjectURL = vi.fn();
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        names.push(this.download);
      });
    });
    afterEach(() => {
      vi.useRealTimers();
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    });

    it('Télécharger .txt nomme le fichier d après le hostname', async () => {
      const p = switchProject();
      p.devices[0].hostname = 'Salle profs';
      openProject(p);
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Télécharger .txt' }));
      expect(screen.getByText(/\.txt téléchargé, mots de passe en clair : ne le partage pas/)).toBeTruthy();
      expect(names).toEqual(['Salle_profs.txt']);
      expect(await blobs[0].text()).toBe(expected(false));
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1000);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    });

    it('retombe sur equipement.txt si le hostname est vide après nettoyage', async () => {
      const p = switchProject();
      p.devices[0].hostname = '???';
      openProject(p);
      render(App);
      await fireEvent.click(screen.getByRole('button', { name: 'Télécharger .txt' }));
      // Ce hostname est une erreur : le téléchargement est confirmé.
      await answerDialog('Télécharger quand même');
      expect(names).toEqual(['equipement.txt']);
    });

    it('Tout télécharger garde les titres de blocs avec les commentaires', async () => {
      const p = switchProject();
      openProject(p);
      render(App);
      await fireEvent.click(screen.getByLabelText('Commentaires'));
      await downloadAll();
      expect(await blobs[0].text()).toMatch(/! === [A-Za-z]/);
      await vi.advanceTimersByTimeAsync(1000);
      expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    });

    it('Tout télécharger produit un seul fichier avec séparateurs', async () => {
      const p = switchProject();
      const r = newRouter();
      r.hostname = 'R9';
      secure(r);
      p.devices.push(r);
      openProject(p);
      render(App);
      await downloadAll();
      expect(names).toEqual(['Mon_TP-configs.txt']);
      const text = await blobs[0].text();
      expect(text).toContain('! ==================== SW1 ====================');
      expect(text).toContain('! ==================== R9 ====================');
      expect(text).toContain('vlan 10');
      expect(text).not.toMatch(/! === [A-Za-z]/);
      // seuls les séparateurs commencent par « ! »
      expect(text.split('\n').filter((l) => l.startsWith('!')).length).toBe(2);
    });
  });
});

describe('bandeau d alertes', () => {
  it('compte 1 erreur, garde la config affichée et sélectionne l équipement au clic', async () => {
    const p = switchProject();
    const sw2 = newSwitch();
    sw2.hostname = 'SW2';
    secure(sw2);
    p.devices.push(sw2);
    // Une vraie erreur (adresse illisible) et un avertissement (mot de passe enable vide).
    (p.devices[0] as SwitchDevice).mgmt = { vlanId: 10, ip: 'x', defaultGateway: '' };
    (p.devices[0] as SwitchDevice).security.enableSecret = '';
    openProject(p);
    render(App);
    const summary = within(screen.getByRole('region', { name: 'Alertes' })).getByRole('status');
    expect(summary.textContent).toContain('1 erreur');
    expect(summary.textContent).not.toContain('erreurs');
    expect(summary.textContent).toContain('1 avertissement');
    expect(document.querySelector('.output')?.textContent).toContain('vlan 10');
    const toggle = screen.getByRole('button', { name: /alertes|détails/i });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    await fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    app.selectedDeviceId = p.devices[1].id;
    await tick();
    const item = screen.getAllByRole('button').find((b) => b.textContent?.startsWith('Erreur'))!;
    await fireEvent.click(item);
    expect(app.selectedDeviceId).toBe(app.project!.devices[0].id);
  });

  it('affiche Aucune alerte', () => {
    const p = switchProject();
    openProject(p);
    render(App);
    expect(screen.getByText('Aucune alerte')).toBeTruthy();
  });
});
