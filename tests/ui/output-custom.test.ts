import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { excludedBlocks, loadOutputPrefs, outputPrefs, PREFS_KEY } from '../../src/ui/output-prefs.svelte';
import { highlightLine } from '../../src/ui/highlight';
import { newProject, newSwitch } from '../../src/model/factories';
import { generateDevice } from '../../src/generators/cisco-ios';
import { renderConfig } from '../../src/generators/render';
import type { Project, SwitchDevice } from '../../src/model/types';

/** Personnalisation du panneau « Configuration générée » : couleurs, taille, numéros, blocs inclus, copie d'un bloc. */
beforeEach(() => {
  closeProject();
  app.comments = false;
  localStorage.clear();
  Object.assign(outputPrefs, { colors: true, lineNumbers: false, size: 'm' });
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
    expect(JSON.parse(localStorage.getItem(PREFS_KEY)!)).toEqual({ colors: true, lineNumbers: true, size: 'l' });
  });

  it('préférences relues au démarrage ; valeurs absurdes ignorées', () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ colors: false, lineNumbers: true, size: 'l' }));
    expect(loadOutputPrefs()).toEqual({ colors: false, lineNumbers: true, size: 'l' });
    localStorage.setItem(PREFS_KEY, JSON.stringify({ colors: 'oui', size: 'xxl' }));
    expect(loadOutputPrefs()).toEqual({ colors: true, lineNumbers: false, size: 'm' });
    localStorage.setItem(PREFS_KEY, '{abîmé');
    expect(loadOutputPrefs()).toEqual({ colors: true, lineNumbers: false, size: 'm' });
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
