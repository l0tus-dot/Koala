import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { excludedBlocks, loadOutputPrefs, optionsPanel, outputPrefs, PREFS_KEY } from '../../src/ui/output-prefs.svelte';
import { highlightLine } from '../../src/ui/highlight';
import { newProject, newSwitch } from '../../src/model/factories';
import { closeProject as close2 } from '../../src/ui/state.svelte';
import { generateDevice } from '../../src/generators/cisco-ios';
import { renderConfig } from '../../src/generators/render';
import type { Project, SwitchDevice } from '../../src/model/types';

/** Personnalisation du panneau « Configuration générée » : couleurs, taille, numéros, blocs inclus, copie d'un bloc. */
beforeEach(() => {
  closeProject();
  app.comments = false;
  localStorage.clear();
  Object.assign(outputPrefs, { colors: true, lineNumbers: false, size: 'm', vlanDetails: false, split: false });
  optionsPanel.open = false;
  for (const k of Object.keys(excludedBlocks)) delete excludedBlocks[k];
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function switchProject(): Project {
  const p = newProject('Mon TP', 'project');
  p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.254' });
  const sw = newSwitch() as SwitchDevice;
  sw.vlanIds = [10];
  sw.security.enableSecret = 'Secret1';
  sw.security.consolePassword = 'Console1';
  sw.security.vtyPassword = 'Vty1';
  p.devices.push(sw);
  return p;
}

const blocksNow = () => {
  const p = JSON.parse(JSON.stringify(app.project)) as Project;
  return generateDevice(p, p.devices[0]).filter((b) => b.lines.length > 0);
};

async function withClipboard(run: (writeText: ReturnType<typeof vi.fn>) => Promise<void>) {
  const writeText = vi.fn().mockResolvedValue(undefined);
  const orig = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  try {
    await run(writeText);
  } finally {
    if (orig) Object.defineProperty(navigator, 'clipboard', orig);
    else delete (navigator as unknown as Record<string, unknown>).clipboard;
  }
}

/** « Tout télécharger » : sur la page « Configurations ». */
async function downloadAll() {
  await fireEvent.click(screen.getByRole('button', { name: /^Configurations/ }));
  await fireEvent.click(screen.getByRole('button', { name: 'Tout télécharger' }));
}

describe('coloration des commandes', () => {
  const kinds = (line: string) => highlightLine(line).filter((t) => t.kind !== 'plain').map((t) => `${t.kind}:${t.text}`);

  it('repère commentaires, commandes (avec « no »), interfaces et adresses', () => {
    expect(kinds('! === Base ===')).toEqual(['comment:! === Base ===']);
    expect(kinds('interface GigabitEthernet0/1')).toEqual(['keyword:interface', 'iface:GigabitEthernet0/1']);
    expect(kinds(' ip address 192.168.10.254 255.255.255.0')).toEqual(['keyword:ip', 'addr:192.168.10.254', 'addr:255.255.255.0']);
    expect(kinds(' no shutdown')).toEqual(['keyword:no', 'keyword:shutdown']);
    expect(kinds('interface range FastEthernet0/2 - 24')).toEqual(['keyword:interface', 'iface:FastEthernet0/2']);
    expect(kinds('interface Vlan10')).toEqual(['keyword:interface', 'iface:Vlan10']);
  });

  it('le texte reste identique, espaces compris', () => {
    for (const l of [' ip address 10.0.0.1 255.0.0.0', '!', '', 'hostname SW1', '  switchport mode access']) {
      expect(highlightLine(l).map((t) => t.text).join('')).toBe(l);
    }
  });

  it('couleurs activées par défaut ; la case les retire et le choix est retenu', async () => {
    openProject(switchProject());
    render(App);
    expect(document.querySelector('.output pre .tok-keyword')).toBeTruthy();
    await fireEvent.click(screen.getByLabelText('Couleurs'));
    expect(document.querySelector('.output pre .tok-keyword')).toBeNull();
    await tick();
    expect(JSON.parse(localStorage.getItem(PREFS_KEY)!).colors).toBe(false);
  });

  it('le texte affiché ne change pas avec les couleurs', async () => {
    openProject(switchProject());
    render(App);
    const text = () => [...document.querySelectorAll('.output pre')].map((e) => e.textContent).join('\n');
    const on = text();
    await fireEvent.click(screen.getByLabelText('Couleurs'));
    expect(text()).toBe(on);
    expect(on).toBe(blocksNow().map((b) => b.lines.join('\n')).join('\n'));
  });
});

describe('taille du texte et numéros de ligne', () => {
  it('taille et numéros s’appliquent et sont retenus', async () => {
    openProject(switchProject());
    render(App);
    const output = document.querySelector('div.output')!;
    expect(output.classList.contains('numbered')).toBe(false);
    await fireEvent.click(screen.getByLabelText('Numéros de ligne'));
    expect(output.classList.contains('numbered')).toBe(true);
    await fireEvent.change(screen.getByLabelText('Taille du texte'), { target: { value: 'l' } });
    expect(output.getAttribute('data-size')).toBe('l');
    await tick();
    expect(JSON.parse(localStorage.getItem(PREFS_KEY)!)).toEqual({ colors: true, lineNumbers: true, size: 'l', vlanDetails: false, split: false });
  });

  it('préférences relues au démarrage ; valeurs absurdes ignorées', () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ colors: false, lineNumbers: true, size: 'l' }));
    expect(loadOutputPrefs()).toEqual({ colors: false, lineNumbers: true, size: 'l', vlanDetails: false, split: false });
    localStorage.setItem(PREFS_KEY, JSON.stringify({ colors: 'oui', size: 'xxl' }));
    expect(loadOutputPrefs()).toEqual({ colors: true, lineNumbers: false, size: 'm', vlanDetails: false, split: false });
    localStorage.setItem(PREFS_KEY, '{abîmé');
    expect(loadOutputPrefs()).toEqual({ colors: true, lineNumbers: false, size: 'm', vlanDetails: false, split: false });
  });
});

describe('choisir les blocs', () => {
  it('un bloc décoché sort de la copie, est signalé, et revient une fois recoché', async () => {
    openProject(switchProject());
    render(App);
    const blocks = blocksNow();
    const vlans = blocks.find((b) => b.id === 'vlans')!;
    await withClipboard(async (writeText) => {
      const box = screen.getByLabelText(`Inclure le bloc ${vlans.title}`) as HTMLInputElement;
      expect(box.checked).toBe(true);
      await fireEvent.click(box);
      expect(screen.getByText('1 bloc exclu de la copie et du téléchargement.')).toBeTruthy();
      expect(document.querySelector(`article[data-block="vlans"]`)?.classList.contains('excluded')).toBe(true);
      await fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
      await tick();
      expect(writeText).toHaveBeenLastCalledWith(renderConfig(blocks.filter((b) => b.id !== 'vlans'), { comments: false }));
      await fireEvent.click(box);
      expect(screen.queryByText(/exclu de la copie/)).toBeNull();
      await fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
      await tick();
      expect(writeText).toHaveBeenLastCalledWith(renderConfig(blocks, { comments: false }));
    });
  });

  it('le choix est propre à chaque équipement', async () => {
    const p = switchProject();
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    const title = blocksNow().find((b) => b.id === 'vlans')!.title;
    await fireEvent.click(screen.getByLabelText(`Inclure le bloc ${title}`));
    expect(excludedBlocks[p.devices[0].id]).toEqual(['vlans']);
    expect(excludedBlocks[p.devices[1].id]).toBeUndefined();
  });
});

describe('copier un bloc seul', () => {
  it('copie le bloc, prêt à coller (enable, configure terminal … end), avec ou sans commentaires', async () => {
    openProject(switchProject());
    render(App);
    const b = blocksNow().find((x) => x.id === 'vlans')!;
    await withClipboard(async (writeText) => {
      await fireEvent.click(screen.getByRole('button', { name: `Copier le bloc ${b.title}` }));
      await tick();
      expect(writeText).toHaveBeenLastCalledWith(renderConfig([b], { comments: false }));
      expect(await screen.findByText(`Bloc « ${b.title} » copié.`)).toBeTruthy();
      await fireEvent.click(screen.getByLabelText('Commentaires'));
      await fireEvent.click(screen.getByRole('button', { name: `Copier le bloc ${b.title}` }));
      await tick();
      expect(writeText).toHaveBeenLastCalledWith(renderConfig([b], { comments: true }));
    });
  });
});

describe('choisir les blocs : suites de la relecture', () => {
  const origCreate = URL.createObjectURL;
  let blobs: Blob[];
  beforeEach(() => {
    blobs = [];
    URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return 'blob:x'; });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });
  afterEach(() => { URL.createObjectURL = origCreate; });

  const exclude = async (id: string) => {
    const title = blocksNow().find((b) => b.id === id)!.title;
    await fireEvent.click(screen.getByLabelText(`Inclure le bloc ${title}`));
  };

  it('Télécharger .txt respecte les blocs exclus', async () => {
    openProject(switchProject());
    render(App);
    const blocks = blocksNow();
    await exclude('vlans');
    await fireEvent.click(screen.getByRole('button', { name: 'Télécharger .txt' }));
    await tick();
    expect(await blobs[0].text()).toBe(renderConfig(blocks.filter((b) => b.id !== 'vlans'), { comments: false }));
  });

  it('Tout télécharger : blocs exclus retirés et signalés en commentaire pour chaque équipement', async () => {
    const p = switchProject();
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    const title = blocksNow().find((b) => b.id === 'vlans')!.title;
    await exclude('vlans');
    await downloadAll();
    await tick();
    const text = await blobs[0].text();
    const [first, second] = text.split(/^! =+ .* =+$/m).slice(1);
    expect(first).toContain(`! Blocs exclus : ${title}`);
    expect(first).not.toContain('vlan 10\n');
    expect(second).not.toContain('Blocs exclus');
  });

  it('Tout télécharger : équipement sans aucun bloc inclus, une seule ligne le dit', async () => {
    openProject(switchProject());
    render(App);
    for (const b of blocksNow()) await exclude(b.id);
    await downloadAll();
    await tick();
    const body = (await blobs[0].text()).split('\n').slice(1).join('\n');
    expect(body).toBe('! Aucun bloc inclus.\n');
  });

  it('le second équipement garde tous ses blocs dans sa copie', async () => {
    const p = switchProject();
    const sw2 = newSwitch() as SwitchDevice;
    sw2.hostname = 'SW2';
    sw2.vlanIds = [10];
    p.devices.push(sw2);
    openProject(p);
    render(App);
    await exclude('vlans');
    app.selectedDeviceId = sw2.id;
    await tick();
    await withClipboard(async (writeText) => {
      await fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
      await tick();
      const snap = JSON.parse(JSON.stringify(app.project)) as Project;
      expect(writeText).toHaveBeenLastCalledWith(renderConfig(generateDevice(snap, snap.devices[1]), { comments: false }));
    });
  });

  it('un bloc exclu devenu vide n’est plus compté', async () => {
    openProject(switchProject());
    render(App);
    await exclude('vlans');
    expect(screen.getByText(/1 bloc exclu/)).toBeTruthy();
    app.project!.vlans.length = 0;
    (app.project!.devices[0] as SwitchDevice).vlanIds = [];
    await tick();
    expect(screen.queryByText(/exclu de la copie/)).toBeNull();
  });

  it('ouvrir ou fermer un projet efface les exclusions', async () => {
    const p = switchProject();
    openProject(p);
    render(App);
    await exclude('vlans');
    close2();
    openProject(JSON.parse(JSON.stringify(p)));
    expect(Object.keys(excludedBlocks)).toEqual([]);
  });

  it('tous les blocs exclus : rien n’est copié, un message le dit', async () => {
    openProject(switchProject());
    render(App);
    for (const b of blocksNow()) await exclude(b.id);
    await withClipboard(async (writeText) => {
      await fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
      await tick();
      expect(writeText).not.toHaveBeenCalled();
      expect(screen.getByText('Aucun bloc inclus : rien à copier ni à télécharger.')).toBeTruthy();
    });
  });

  it('SSH sans le bloc de base : avertissement (le nom de l’équipement est nécessaire)', async () => {
    const p = switchProject();
    const sw = p.devices[0] as SwitchDevice;
    sw.security.ssh = { enabled: true, domainName: 'tp.lan', username: 'admin', userSecret: 'Admin1', modulus: 1024 };
    openProject(p);
    render(App);
    const ssh = blocksNow().find((b) => b.id === 'ssh');
    expect(ssh).toBeTruthy();
    await exclude('base');
    expect(screen.getByText(/Sans le bloc de base, SSH échouera/)).toBeTruthy();
    await withClipboard(async () => {
      await fireEvent.click(screen.getByRole('button', { name: `Copier le bloc ${ssh!.title}` }));
      await tick();
      expect(await screen.findByText(`Bloc « ${ssh!.title} » copié. À coller après le bloc de base (nom de l’équipement).`)).toBeTruthy();
    });
  });

  it('un bloc exec copié seul : enable puis la commande, sans configure terminal vide', async () => {
    openProject(switchProject());
    render(App);
    const save = blocksNow().find((b) => b.mode === 'exec')!;
    await withClipboard(async (writeText) => {
      await fireEvent.click(screen.getByRole('button', { name: `Copier le bloc ${save.title}` }));
      await tick();
      expect(writeText).toHaveBeenLastCalledWith(`enable\n${save.lines.join('\n')}\n`);
    });
  });
});

describe('option « Détails des VLAN »', () => {
  const pre = () => document.querySelector('[data-block="vlans"] pre')!.textContent;
  const option = () => screen.queryByRole('checkbox', { name: 'Détails des VLAN' });
  const DETAILED = [
    '! VLAN 10 : 192.168.10.0/24',
    '! Masque     : 255.255.255.0',
    '! Plage      : 192.168.10.1 à 192.168.10.254',
    '! Adresses   : 254, dont 253 pour les postes',
    '! Passerelle : 192.168.10.254',
    '! Diffusion  : 192.168.10.255',
    'vlan 10', ' name Admin', ' exit',
  ].join('\n');

  it('désactivée par défaut ; activée, elle s’affiche, se copie et se retient', async () => {
    openProject(switchProject());
    render(App);
    expect(pre()).toBe('vlan 10\n name Admin\n exit');
    await fireEvent.click(option()!);
    expect(pre()).toBe(DETAILED);
    expect(JSON.parse(localStorage.getItem(PREFS_KEY)!).vlanDetails).toBe(true);
    expect(loadOutputPrefs().vlanDetails).toBe(true);
    await withClipboard(async (writeText) => {
      await fireEvent.click(screen.getByRole('button', { name: 'Copier le bloc Création des VLAN' }));
      await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
      expect(writeText.mock.calls[0][0]).toContain(DETAILED);
    });
  });

  it('absente quand elle n’aurait aucun effet : aucun VLAN créé, VLAN étendu hors plan, VLAN sans réseau', () => {
    const none = switchProject();
    (none.devices[0] as SwitchDevice).vlanIds = [];
    const extended = switchProject();
    Object.assign(extended.devices[0], { vlanIds: [], parkUnused: { vlanId: 2000, name: 'PARKING' } });
    const noNetwork = switchProject();
    noNetwork.vlans[0].network = '';
    for (const p of [none, extended, noNetwork]) {
      openProject(p);
      render(App);
      expect(option()).toBeNull();
      cleanup();
    }
  });

  it('VLAN du plan créé seulement pour les ports inutilisés : détaillé aussi', async () => {
    const p = switchProject();
    Object.assign(p.devices[0], { vlanIds: [], parkUnused: { vlanId: 10, name: 'PARKING' } });
    openProject(p);
    render(App);
    await fireEvent.click(option()!);
    expect(document.querySelector('[data-block="unused"] pre')!.textContent).toContain('! Diffusion  : 192.168.10.255\nvlan 10');
  });

  it('présente dans « Télécharger .txt » et « Tout télécharger »', async () => {
    outputPrefs.vlanDetails = true;
    openProject(switchProject());
    render(App);
    const blobs: Blob[] = [];
    const { createObjectURL, revokeObjectURL } = URL;
    URL.createObjectURL = (b) => { blobs.push(b as Blob); return 'blob:x'; };
    URL.revokeObjectURL = () => {};
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      await fireEvent.click(screen.getByRole('button', { name: 'Télécharger .txt' }));
      await vi.waitFor(() => expect(blobs).toHaveLength(1));
      await downloadAll();
      await vi.waitFor(() => expect(blobs).toHaveLength(2));
      for (const b of blobs) expect(await b.text()).toContain(DETAILED);
    } finally {
      Object.assign(URL, { createObjectURL, revokeObjectURL });
    }
  });

  it('changée pendant une copie : pas de « Configuration copiée » pour l’ancien texte', async () => {
    openProject(switchProject());
    render(App);
    await withClipboard(async (writeText) => {
      let finish = () => {};
      writeText.mockReturnValue(new Promise<void>((r) => (finish = r)));
      await fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
      await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
      await fireEvent.click(option()!);
      finish();
      await new Promise((r) => setTimeout(r, 0));
      await tick();
      expect(screen.queryByText('Configuration copiée.')).toBeNull();
    });
  });
});

describe('panneau « Options »', () => {
  const panel = () => document.querySelector<HTMLDetailsElement>('details.options')!;
  const active = () => panel().querySelector('summary .active')!.textContent;

  it('fermé au départ ; rappelle les options actives, sans celle qui n’a aucun effet ici', async () => {
    const p = switchProject();
    openProject(p);
    render(App);
    expect(panel().open).toBe(false);
    expect(active()).toBe('Couleurs');
    await fireEvent.click(screen.getByLabelText('Commentaires'));
    await fireEvent.click(screen.getByLabelText('Détails des VLAN'));
    expect(active()).toBe('Commentaires, Détails des VLAN, Couleurs');
    (app.project!.devices[0] as SwitchDevice).vlanIds = [];
    await tick();
    expect(active()).toBe('Commentaires, Couleurs');
    await fireEvent.click(screen.getByLabelText('Numéros de ligne'));
    expect(active()).toBe('Commentaires, Couleurs, Numéros de ligne');
    await fireEvent.click(screen.getByLabelText('Numéros de ligne'));
    await fireEvent.click(screen.getByLabelText('Commentaires'));
    await fireEvent.click(screen.getByLabelText('Couleurs'));
    expect(active()).toBe('aucune activée');
  });

  it('reste ouvert quand la configuration ou l’équipement change, et après un passage par le plan', async () => {
    const p = switchProject();
    p.devices.push(newSwitch());
    openProject(p);
    render(App);
    panel().open = true;
    await fireEvent(panel(), new Event('toggle'));
    app.project!.devices[0].hostname = 'SW9';
    await tick();
    expect(panel().open).toBe(true);
    app.selectedDeviceId = app.project!.devices[1].id;
    await tick();
    expect(panel().open).toBe(true);
    app.view = 'plan';
    await tick();
    expect(panel()).toBeNull();
    app.view = 'device';
    await tick();
    expect(panel().open).toBe(true);
  });

  it('sépare ce qui change le texte copié de ce qui ne change que l’écran', () => {
    openProject(switchProject());
    render(App);
    const names = [...panel().querySelectorAll('fieldset')].map((f) => [
      f.querySelector('legend')!.textContent, ...[...f.querySelectorAll('input')].map((i) => i.parentElement!.textContent!.trim()),
    ]);
    expect(names).toEqual([
      ['Dans le texte copié et les fichiers', 'Commentaires', 'Détails des VLAN'],
      ['À l’écran seulement', 'Couleurs', 'Numéros de ligne'],
    ]);
  });
});
