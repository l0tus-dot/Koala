import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { configsOptionsPanel, excludedBlocks, excludedDevices } from '../../src/ui/output-prefs.svelte';
import { loadSettings, resetSettings, settings } from '../../src/ui/settings.svelte';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import type { Project } from '../../src/model/types';
import { answerDialog } from './dialog-helpers';

const { createObjectURL, revokeObjectURL } = URL;
let files: { name: string; blob: Blob }[];

beforeEach(() => {
  closeProject();
  localStorage.clear();
  resetSettings();
  configsOptionsPanel.open = true;
  files = [];
  let last: Blob;
  URL.createObjectURL = (b) => { last = b as Blob; return 'blob:x'; };
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    files.push({ name: this.download, blob: last });
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Object.assign(URL, { createObjectURL, revokeObjectURL });
});

async function open(edit: (p: Project) => void = () => {}, folded = false) {
  const p = newProject('Mon TP', 'project');
  p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.254' });
  const sw = newSwitch();
  sw.hostname = 'SW1';
  if (sw.kind === 'switch') sw.vlanIds = [10];
  const r = newRouter();
  r.hostname = 'R1';
  p.devices.push(sw, r);
  edit(p);
  openProject(p);
  render(App);
  await fireEvent.click(screen.getByRole('button', { name: /^Configurations/ }));
  // Plusieurs équipements : repliés à l'arrivée.
  const all = screen.queryByRole('button', { name: 'Tout déplier' });
  if (all && !folded) await fireEvent.click(all);
}
const device = (name: string) => screen.getByRole('region', { name });
const all = () => fireEvent.click(screen.getByRole('button', { name: 'Tout télécharger' }));
const kind = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement;

describe('page « Configurations »', () => {
  it('montre la configuration de chaque équipement, sans formulaire ; aucun équipement marqué courant', async () => {
    await open();
    expect(device('SW1').textContent).toContain('hostname SW1');
    expect(device('R1').textContent).toContain('hostname R1');
    expect(document.querySelector('#device-title')).toBeNull();
    expect(document.querySelector('.card[aria-current]')).toBeNull();
    expect(screen.getByRole('button', { name: /^Configurations/ }).getAttribute('aria-current')).toBe('true');
  });

  it('équipement écarté : absent du fichier, et ses erreurs ne demandent plus de confirmation', async () => {
    await open((p) => { p.devices[1].hostname = '???'; });
    await all();
    await answerDialog('Annuler');
    expect(files).toEqual([]);
    await fireEvent.click(screen.getByRole('checkbox', { name: /^Inclure \?\?\?/ }));
    expect(screen.getByText(/1 sur 2 équipements/)).toBeTruthy();
    await all();
    await waitFor(() => expect(files).toHaveLength(1));
    const text = await files[0].blob.text();
    expect(text).toContain('hostname SW1');
    expect(text.match(/^! =+ .* =+$/gm)).toHaveLength(1);
  });

  it('aucun équipement inclus : un message, pas de fichier vide', async () => {
    await open();
    for (const n of ['SW1', 'R1']) await fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(`^Inclure ${n}`) }));
    await all();
    expect(screen.getByText('Aucun équipement inclus : rien à télécharger.')).toBeTruthy();
    expect(files).toEqual([]);
  });

  it('un bloc se retire partout d’un coup ; gardé sur une partie des équipements : état mixte', async () => {
    await open();
    const base = kind('Configuration de base');
    expect([base.checked, base.indeterminate]).toEqual([true, false]);
    await fireEvent.click(within(device('R1')).getByRole('checkbox', { name: /Inclure le bloc Configuration de base/ }));
    expect([base.checked, base.indeterminate]).toEqual([false, true]);
    await fireEvent.click(base);
    expect(excludedBlocks).toEqual({});
    expect([base.checked, base.indeterminate]).toEqual([true, false]);
    await fireEvent.click(base);
    expect(Object.values(excludedBlocks)).toEqual([['base'], ['base']]);
    expect([base.checked, base.indeterminate]).toEqual([false, false]);
  });

  it('blocs à inclure : dans l’ordre de la configuration, Sauvegarde en dernier même avec un switch avant le routeur', async () => {
    await open((p) => {
      const r = p.devices[1];
      if (r.kind === 'router') r.interfaces.push({ iface: 'Gi0/0', description: '', ip: '10.0.0.1/24' });
    });
    const names = [...document.querySelectorAll('.kinds .chip')].map((c) => c.textContent!.trim());
    expect(names).toEqual(['Configuration de base', 'Sécurité des accès', 'Création des VLAN', 'Interfaces du routeur', 'Sauvegarde']);
  });

  it('un fichier par équipement : un .txt chacun, et le choix est retenu', async () => {
    await open((p) => (p.devices[1].security.enableSecret = 'Secret1'));
    await fireEvent.click(screen.getByLabelText('Un fichier par équipement'));
    await all();
    await waitFor(() => expect(files.map((f) => f.name)).toEqual(['SW1.txt', 'R1.txt']));
    expect(await files[1].blob.text()).toMatch(/^enable\n/);
    await waitFor(() => expect(screen.getByText(/^2 fichiers téléchargés.*mots de passe y sont en clair/)).toBeTruthy());
    expect(loadSettings().split).toBe(true);
  });

  it('plusieurs équipements : repliés à l’arrivée, leurs actions restent là', async () => {
    await open(undefined, true);
    for (const n of ['SW1', 'R1']) {
      expect(device(n).textContent).not.toContain(`hostname ${n}`);
      expect(within(device(n)).getByRole('button', { name: new RegExp(`^Copier`) })).toBeTruthy();
      expect(within(device(n)).getByRole('button', { name: /^Télécharger/ })).toBeTruthy();
    }
  });

  it('replier un équipement, puis tous ; « Modifier » ouvre son formulaire', async () => {
    await open();
    await fireEvent.click(within(device('SW1')).getByRole('button', { name: 'SW1' }));
    expect(device('SW1').textContent).not.toContain('hostname SW1');
    // Replié : pas de hauteur estimée (content-visibility), sinon la page reste longue et vide.
    expect([device('SW1'), device('R1')].map((d) => d.classList.contains('folded'))).toEqual([true, false]);
    expect(device('R1').textContent).toContain('hostname R1');
    await fireEvent.click(screen.getByRole('button', { name: 'Tout replier' }));
    expect(device('R1').textContent).not.toContain('hostname R1');
    await fireEvent.click(screen.getByRole('button', { name: 'Tout déplier' }));
    expect(device('SW1').textContent).toContain('hostname SW1');
    await fireEvent.click(screen.getByRole('button', { name: 'Modifier R1' }));
    await tick();
    expect([app.view, app.selectedDeviceId]).toEqual(['device', app.project!.devices[1].id]);
    await waitFor(() => expect(document.activeElement?.id).toBe('device-title'));
  });

  it('projet sans équipement : un message ; équipement seul : pas de page', async () => {
    await open((p) => { p.devices = []; });
    expect(screen.getByText(/Ajoute un switch ou un routeur pour voir/)).toBeTruthy();
    cleanup();
    const p = newProject('Seul', 'single');
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    expect(screen.queryByRole('button', { name: /^Configurations/ })).toBeNull();
  });

  it('cases et boutons de chaque bloc : le nom dit de quel équipement il s’agit', async () => {
    await open();
    for (const [role, start] of [['button', 'Copier le bloc'], ['checkbox', 'Inclure le bloc']] as const) {
      expect(screen.getAllByRole(role, { name: `${start} Configuration de base (SW1)` })).toHaveLength(1);
      expect(screen.getAllByRole(role, { name: `${start} Configuration de base (R1)` })).toHaveLength(1);
    }
  });

  it('un fichier par équipement : un second clic pendant l’envoi ne double pas les fichiers', async () => {
    await open();
    settings.split = true;
    await all();
    await all();
    await waitFor(() => expect(screen.getByText(/^2 fichiers téléchargés/)).toBeTruthy());
    expect(files).toHaveLength(2);
  });

  it('un fichier par équipement : noms identiques distingués, sans tenir compte des majuscules', async () => {
    await open((p) => {
      p.devices[0].hostname = 'R1';
      p.devices[1].hostname = 'R1-2';
      const third = newRouter();
      third.hostname = 'r1';
      p.devices.push(third);
    });
    settings.split = true;
    await all();
    await waitFor(() => expect(files.map((f) => f.name)).toEqual(['R1.txt', 'R1-2.txt', 'r1-3.txt']));
  });

  it('commentaires ou blocs changés : l’annonce des fichiers envoyés disparaît', async () => {
    await open();
    settings.split = true;
    for (const name of ['Commentaires', 'Configuration de base']) {
      await all();
      await waitFor(() => expect(screen.getByText(/^2 fichiers téléchargés/)).toBeTruthy());
      await fireEvent.click(kind(name));
      expect(screen.queryByText(/^2 fichiers téléchargés/)).toBeNull();
    }
  });

  it('équipement écarté : erreur du plan ou adresse en double toujours signalées, « La sélection » dans la fenêtre', async () => {
    await open((p) => {
      p.vlans[0].network = '999.1.1.0/24';
      p.devices[1].hostname = '???';
    });
    await fireEvent.click(screen.getByRole('checkbox', { name: /^Inclure \?\?\?/ }));
    await all();
    expect(screen.getByRole('dialog').textContent).toMatch(/La sélection a \d+ erreur/);
    await answerDialog('Annuler');
    expect(files).toEqual([]);
  });

  it('adresse en double entre deux équipements gardés, signalée sur un troisième écarté', async () => {
    await open((p) => {
      p.vlans = [];
      p.devices = ['R1', 'R2', 'R3'].map((name) => {
        const r = newRouter();
        r.hostname = name;
        if (r.kind === 'router') r.interfaces.push({ iface: 'Gi0/0', description: '', ip: '10.0.0.1/24' });
        return r;
      });
    });
    await fireEvent.click(screen.getByRole('checkbox', { name: /^Inclure R1/ }));
    await all();
    await answerDialog('Annuler');
    expect(files).toEqual([]);
  });

  it('Télécharger .txt prend le bon équipement ; écartés remis à zéro avec un autre projet', async () => {
    await open();
    await fireEvent.click(screen.getByRole('button', { name: 'Télécharger .txt (R1)' }));
    await waitFor(() => expect(files.map((f) => f.name)).toEqual(['R1.txt']));
    expect(await files[0].blob.text()).toContain('hostname R1');
    await fireEvent.click(screen.getByRole('checkbox', { name: /^Inclure SW1/ }));
    expect(Object.keys(excludedDevices)).toHaveLength(1);
    closeProject();
    expect(excludedDevices).toEqual({});
  });
});
