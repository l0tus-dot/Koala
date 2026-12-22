import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { flushSync, tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App.svelte';
import { newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { Project, SwitchDevice } from '../../src/model/types';
import { loadDraft, saveDraft } from '../../src/persistence/draft';
import { configText } from '../../src/ui/config-export';
import deviceConfig from '../../src/ui/DeviceConfig.svelte?raw';
import { VLAN_BUBBLE_DELAY } from '../../src/ui/bubble';
import { maskSecret } from '../../src/ui/highlight';
import { CATEGORIES, OPTIONS, defaultSettings, type OptionId } from '../../src/ui/settings-list';
import {
  SETTINGS_KEY, exportSettings, importSettings, loadSettings, resetSettings, settings, settingsPage,
} from '../../src/ui/settings.svelte';
import { addDevice, app, closeProject, confirmLeave, eraseAll, launch, neighbourDevice, openProject, orderedDevices, removeDevice } from '../../src/ui/state.svelte';

beforeEach(() => {
  localStorage.clear();
  resetSettings();
  settingsPage.open = false;
  app.project = null;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** SW-b (sans erreur de nom), R1 et sw-a : trois équipements dans cet ordre d'ajout. */
function project(): Project {
  const p = newProject('TP', 'project');
  p.vlans = [{ id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.254' }] as Project['vlans'];
  const b = newSwitch(), r = newRouter(), a = newSwitch();
  b.hostname = 'SW10'; r.hostname = 'R1'; a.hostname = 'SW2';
  p.devices = [b, r, a];
  return p;
}
const root = document.documentElement;
const saved = () => JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
async function openPage() {
  render(App);
  await fireEvent.click(screen.getByRole('button', { name: 'Paramètres' }));
}
const pick = (title: string) => {
  fireEvent.click(within(screen.getByRole('navigation', { name: 'Catégories de paramètres' })).getByRole('button', { name: title }));
  flushSync();
};
/** Ligne d'une option ; ouvre sa catégorie s'il le faut : une seule est affichée. */
const row = (id: OptionId) => {
  const find = () => document.querySelector<HTMLElement>(`[data-option="${id}"]`)!;
  if (!find()) pick(CATEGORIES.find((c) => c.key === OPTIONS[id].category)!.title);
  return find();
};

describe('définition des options', () => {
  it('chaque option a une catégorie connue, un libellé unique et une valeur par défaut valide', () => {
    const keys = CATEGORIES.map((c) => c.key);
    const labels = Object.values(OPTIONS).map((o) => o.label);
    expect(new Set(labels).size).toBe(labels.length);
    for (const o of Object.values(OPTIONS)) expect(keys).toContain(o.category);
    expect(loadSettings()).toEqual(defaultSettings());
  });
});

describe('chargement et sauvegarde', () => {
  it('un choix est gardé, puis relu ; revenu par défaut, il n’est plus écrit', async () => {
    settings.theme = 'dark';
    await tick();
    expect(saved()).toEqual({ theme: 'dark' });
    expect(loadSettings().theme).toBe('dark');
    settings.theme = 'system';
    await tick();
    expect(loadSettings()).toEqual(defaultSettings());
  });

  it('absents, abîmés ou inconnus : valeurs par défaut, sans erreur', () => {
    for (const bad of ['{', 'null', '3', '[]', '"x"', '{"theme":"rose","textSize":900,"colors":"oui","switchPrefix":"9 é","inconnu":1}']) {
      localStorage.setItem(SETTINGS_KEY, bad);
      expect(loadSettings()).toEqual(defaultSettings());
    }
    // Une valeur abîmée n'emporte pas les autres.
    localStorage.setItem(SETTINGS_KEY, '{"theme":"rose","lineNumbers":true,"textSize":"120"}');
    expect(loadSettings()).toEqual({ ...defaultSettings(), lineNumbers: true });
  });

  it('une valeur héritée d’Object n’est pas une option', () => {
    localStorage.setItem(SETTINGS_KEY, '{"__proto__":{"theme":"dark"},"constructor":1}');
    expect(loadSettings()).toEqual(defaultSettings());
  });

  it('stockage interdit : les réglages valent pour cette visite', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('interdit'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('interdit'); });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new Error('interdit'); });
    expect(loadSettings()).toEqual(defaultSettings());
    settings.theme = 'dark';
    await tick();
    expect(root.dataset.theme).toBe('dark');
  });

  it('reprend les réglages de Koala 1.1 et largeur du menu, une seule fois', () => {
    localStorage.setItem('koala:affichage', '{"colors":false,"lineNumbers":true,"size":"l","vlanDetails":true,"split":true}');
    localStorage.setItem('koala:largeurs', '{"side":250,"form":500}');
    expect(loadSettings()).toEqual({
      ...defaultSettings(), colors: false, lineNumbers: true, codeSize: 'l', vlanDetails: true, split: true, sideWidth: 250,
    });
    expect(localStorage.getItem('koala:affichage')).toBeNull();
    expect(JSON.parse(localStorage.getItem('koala:largeurs')!)).toEqual({ form: 500 });
    localStorage.removeItem(SETTINGS_KEY);
    expect(loadSettings()).toEqual(defaultSettings());
  });

  it('anciens réglages lus même si le navigateur refuse d’écrire', () => {
    localStorage.setItem('koala:affichage', '{"size":"l"}');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('plein'); });
    expect(loadSettings().codeSize).toBe('l');
    expect(localStorage.getItem('koala:affichage')).not.toBeNull();
  });

  it('reprise refusée par le navigateur, puis « Tout rétablir » : les anciens réglages ne reviennent pas', async () => {
    localStorage.setItem('koala:affichage', '{"size":"l","split":true}');
    localStorage.setItem('koala:largeurs', '{"side":300,"form":500}');
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('plein'); });
    Object.assign(settings, loadSettings());
    await tick();
    full.mockRestore();
    resetSettings();
    await tick();
    expect(loadSettings()).toEqual(defaultSettings());
    expect(localStorage.getItem('koala:largeurs')).toBe('{"form":500}');
  });

  it('un autre onglet change un réglage : celui-ci le suit', async () => {
    localStorage.setItem(SETTINGS_KEY, '{"theme":"dark"}');
    window.dispatchEvent(new StorageEvent('storage', { key: SETTINGS_KEY }));
    await tick();
    expect(root.dataset.theme).toBe('dark');
    expect(saved()).toEqual({ theme: 'dark' });
  });
});

describe('export et import', () => {
  it('le fichier ne contient que ce que l’import lit', () => {
    expect(Object.keys(JSON.parse(exportSettings()))).toEqual(['app', 'settings']);
  });

  it('aller-retour identique', () => {
    Object.assign(settings, { theme: 'dark', textSize: 120, switchPrefix: 'COEUR', sideWidth: 300 });
    const text = exportSettings();
    resetSettings();
    expect(importSettings(text)).toEqual({ ok: true, ignored: 0 });
    expect({ ...settings }).toEqual({ ...defaultSettings(), theme: 'dark', textSize: 120, switchPrefix: 'COEUR', sideWidth: 300 });
  });

  it('un fichier étranger est refusé et ne change rien ; une valeur illisible est comptée', () => {
    settings.theme = 'dark';
    for (const bad of ['{', 'null', '[]', '{}', '{"app":"koala","name":"TP"}', '{"app":"koala-parametres","settings":3}']) {
      expect(importSettings(bad).ok).toBe(false);
      expect(settings.theme).toBe('dark');
    }
    expect(importSettings('{"app":"koala-parametres","settings":{"theme":"light","textSize":"grand","futur":1}}')).toEqual({ ok: true, ignored: 2 });
    expect(settings.theme).toBe('light');
  });

  it('une option retirée depuis (« Barres de largeur ») ne compte pas comme une valeur ignorée', () => {
    expect(importSettings('{"app":"koala-parametres","settings":{"theme":"dark","paneBars":false}}')).toEqual({ ok: true, ignored: 0 });
    expect(settings.theme).toBe('dark');
  });

  it('style des menus et recherches : « Phrase » au départ, « Surligneur » posé sur la page', async () => {
    expect(document.documentElement.dataset.fields).toBe('phrase');
    settings.fields = 'marker';
    await tick();
    expect(document.documentElement.dataset.fields).toBe('marker');
  });
});

describe('effet sur la page entière', () => {
  it('par défaut, rien n’est ajouté ; chaque choix se voit puis s’annule', async () => {
    await tick();
    expect(root.dataset.contrast).toBeUndefined();
    expect(root.dataset.motion).toBeUndefined();
    expect(root.style.fontSize).toBe('');
    expect(root.dataset.theme).toBe('light');
    Object.assign(settings, { theme: 'dark', contrast: true, motion: 'reduced', textSize: 120 });
    await tick();
    expect([root.dataset.theme, root.dataset.contrast, root.dataset.motion, root.style.fontSize]).toEqual(['dark', 'high', 'reduced', '120%']);
    resetSettings();
    await tick();
    expect([root.dataset.theme, root.dataset.contrast, root.dataset.motion, root.style.fontSize]).toEqual(['light', undefined, undefined, '']);
  });

  it('ajustement à la place disponible : activé au départ, tailles fixes une fois désactivé, sans recharger', async () => {
    expect(settings.fitSpace).toBe(true);
    await tick();
    expect(root.dataset.fit).toBeUndefined();
    settings.fitSpace = false;
    await tick();
    expect(root.dataset.fit).toBe('fixed');
    expect(saved()).toEqual({ fitSpace: false });
    expect(loadSettings().fitSpace).toBe(false);
    settings.fitSpace = true;
    await tick();
    expect(root.dataset.fit).toBeUndefined();
  });
});

describe('taille du texte et écran étroit', () => {
  it('les seuils des @media suivent la taille, puis reviennent', async () => {
    const style = document.createElement('style');
    style.textContent = '@media (max-width: 56.25rem) { a { color: red } } @media (pointer: coarse) { a { color: red } }';
    document.head.append(style);
    const texts = () => [...style.sheet!.cssRules].map((r) => (r as CSSMediaRule).media.mediaText);
    try {
      settings.textSize = 150;
      await tick();
      expect(texts()).toEqual(['(max-width: 84.375rem)', '(pointer: coarse)']);
      settings.textSize = 120;
      await tick();
      expect(texts()[0]).toBe('(max-width: 67.5rem)');
      resetSettings();
      await tick();
      expect(texts()).toEqual(['(max-width: 56.25rem)', '(pointer: coarse)']);
    } finally {
      style.remove();
    }
  });
});

describe('menu et navigation', () => {


  it('tri : ajout, nom, type, problèmes d’abord ; Alt + ↑/↓ suit le même ordre', () => {
    openProject(project());
    const names = () => orderedDevices().map((d) => d.hostname);
    expect(names()).toEqual(['SW10', 'R1', 'SW2']);
    settings.deviceSort = 'name';
    expect(names()).toEqual(['R1', 'SW2', 'SW10']);
    expect(neighbourDevice(-1, app.selectedDeviceId)?.hostname).toBe('SW2');
    settings.deviceSort = 'kind';
    expect(names()).toEqual(['SW10', 'SW2', 'R1']);
    expect(app.project!.devices.map((d) => d.hostname)).toEqual(['SW10', 'R1', 'SW2']);
  });

  it('équipement supprimé : le premier de la liste affichée prend sa place', () => {
    settings.deviceSort = 'name';
    openProject(project());
    removeDevice(app.selectedDeviceId!); // R1 : restent SW2, SW10
    expect(app.project!.devices.find((d) => d.id === app.selectedDeviceId)?.hostname).toBe('SW2');
  });

  it('tri « problèmes d’abord » : erreurs, avertissements, puis le reste', () => {
    const p = project();
    p.devices[2].hostname = '123'; // nom refusé : erreur
    openProject(p);
    settings.deviceSort = 'problems';
    expect(orderedDevices()[0].hostname).toBe('123');
  });

  it('page ouverte avec un projet ; un équipement seul garde son formulaire, un projet vide son plan', () => {
    settings.openPage = 'configs';
    openProject(project());
    expect(app.view).toBe('configs');
    settings.openPage = 'plan';
    openProject(project());
    expect(app.view).toBe('plan');
    const single = newProject('Seul', 'single');
    single.devices.push(newSwitch());
    openProject(single);
    expect(app.view).toBe('device');
    settings.openPage = 'device';
    openProject(newProject('Vide', 'project'));
    expect(app.view).toBe('plan');
  });

  it('page « Configurations » à l’ouverture : le focus va sur son titre', async () => {
    settings.openPage = 'configs';
    openProject(project());
    render(App);
    await tick();
    expect(document.activeElement?.textContent).toBe('Configurations');
  });

  it('au lancement : accueil par défaut, reprise du projet gardé si demandé, accueil sans projet gardé', () => {
    saveDraft(project());
    launch();
    expect(app.project).toBeNull();
    settings.start = 'resume';
    launch();
    expect(app.project?.name).toBe('TP');
    app.project = null;
    localStorage.removeItem('koala:draft');
    launch();
    expect(app.project).toBeNull();
  });

  it('menu replié : classe posée, noms toujours lus, largeur choisie ignorée', async () => {
    settings.sideWidth = 300;
    openProject(project());
    render(App);
    const workspace = document.querySelector<HTMLElement>('.workspace')!;
    expect(workspace.style.getPropertyValue('--side')).toContain('300px');
    settings.menuCollapsed = true;
    await tick();
    expect(workspace.classList.contains('collapsed')).toBe(true);
    expect(workspace.style.getPropertyValue('--side')).toBe('');
    expect(screen.queryByRole('separator', { name: 'Largeur du menu' })).toBeNull();
    expect(screen.getByRole('button', { name: /^SW10/ }).title).toContain('SW10');
    expect(screen.getByRole('button', { name: /^Plan d'adressage/ }).title).toContain("Plan d'adressage");
  });
});

describe('écran de travail', () => {
  it('configuration à droite, dessous ou masquée ; un équipement seul la garde toujours', async () => {
    openProject(project());
    render(App);
    const workspace = () => document.querySelector('.workspace')!;
    expect(workspace().classList.contains('output-below')).toBe(false);
    settings.outputPosition = 'below';
    await tick();
    expect(workspace().classList.contains('output-below')).toBe(true);
    expect(screen.queryByRole('separator', { name: 'Largeur du formulaire' })).toBeNull();
    settings.outputPosition = 'hidden';
    await tick();
    expect(screen.queryByRole('heading', { name: /^Configuration/ })).toBeNull();
    expect(document.querySelector('.to-config')).toBeNull();
    const single = newProject('Seul', 'single');
    single.devices.push(newSwitch());
    openProject(single);
    await tick();
    expect(screen.getByRole('heading', { name: 'Configuration de SW1' })).toBeTruthy();
  });

  it('bulle des VLAN retirée sur demande', async () => {
    vi.useFakeTimers();
    const p = project();
    (p.devices[0] as ReturnType<typeof newSwitch>).vlanIds = [10];
    (p.devices[0] as ReturnType<typeof newSwitch>).access = [{ ports: 'Fa0/1', vlanId: 10 }] as never;
    openProject(p);
    render(App);
    const hover = async () => {
      await fireEvent.pointerOver(document.querySelector('[data-vlan="10"]')!);
      await vi.advanceTimersByTimeAsync(VLAN_BUBBLE_DELAY);
      return document.querySelector('.vlan-bubble');
    };
    expect(await hover()).toBeTruthy();
    settings.vlanBubble = false;
    await tick();
    expect(await hover()).toBeNull();
    vi.useRealTimers();
  });
});

describe('configuration générée', () => {
  it('explications dépliées d’office, repliables une à une', async () => {
    settings.explanations = true;
    openProject(project());
    render(App);
    const all = () => [...document.querySelectorAll<HTMLDetailsElement>('.output article details')];
    expect(all().length).toBeGreaterThan(0);
    expect(all().every((d) => d.open)).toBe(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Réglages de la configuration' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Explications' }));
    expect(all().some((d) => d.open)).toBe(false);
  });

  it('commentaires retenus', async () => {
    settings.comments = true;
    await tick();
    expect(loadSettings().comments).toBe(true);
  });

  it('mots de passe masqués à l’écran, copie complète', async () => {
    expect(maskSecret('enable secret Azerty1!')).toBe('enable secret ••••••');
    expect(maskSecret(' password a b')).toBe(' password ••••••');
    expect(maskSecret('username admin secret x')).toBe('username admin secret ••••••');
    for (const line of ['service password-encryption', ' login local', ' description password reset', 'hostname secret']) expect(maskSecret(line)).toBe(line);

    const p = project();
    p.devices[0].security.enableSecret = 'Azerty1!';
    openProject(p);
    render(App);
    const shown = () => document.querySelector('.output')!.textContent;
    expect(shown()).toContain('enable secret Azerty1!');
    settings.hideSecrets = true;
    await tick();
    expect(shown()).not.toContain('Azerty1!');
    expect(shown()).toContain('enable secret ••••••');
    settings.colors = false;
    await tick();
    expect(shown()).not.toContain('Azerty1!');
    const writeText = vi.fn(async (_: string) => {});
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText } }));
    expect(configText(app.project!, app.project!.devices[0])).toContain('enable secret Azerty1!');
    vi.unstubAllGlobals();
  });
});

describe('zone de copie à la main', () => {
  it('presse-papiers refusé, mots de passe masqués : texte complet mais invisible', async () => {
    settings.hideSecrets = true;
    const p = project();
    p.devices[0].security.enableSecret = 'Azerty1!';
    openProject(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Copier' }));
    const confirm = screen.queryByRole('button', { name: 'Copier quand même' });
    if (confirm) await fireEvent.click(confirm);
    const area = await screen.findByLabelText<HTMLTextAreaElement>('Configuration à copier');
    expect(area.value).toContain('Azerty1!');
    expect(area.classList.contains('concealed')).toBe(true);
    // Transparent, sélection comprise : un flou reste lisible en grand.
    expect(deviceConfig).toMatch(/\.concealed, \.concealed::selection \{[^}]*color: transparent/);
  });
});

describe('nouveaux équipements', () => {
  it('l’aide de chaque commande de base montre la commande vraiment écrite', () => {
    openProject(project());
    addDevice('switch');
    const d = app.project!.devices.at(-1)!;
    d.security.consolePassword = 'x';
    const text = configText(app.project!, d)!;
    for (const id of ['noDomainLookup', 'loggingSync', 'encryptPasswords', 'save'] as const) expect(text).toContain(OPTIONS[id].help.split(',')[0]);
  });

  it('modèle, nom et commandes de base choisis ; les équipements existants ne changent pas', () => {
    openProject(project());
    const before = JSON.stringify(app.project!.devices);
    Object.assign(settings, {
      switchModel: '3560-24PS', routerModel: '4321', switchPrefix: 'ACCES-', routerPrefix: 'RT',
      noDomainLookup: false, loggingSync: false, save: false, encryptPasswords: false,
    });
    addDevice('switch');
    addDevice('router');
    const [sw, r] = app.project!.devices.slice(-2);
    expect([sw.model, sw.hostname, r.model, r.hostname]).toEqual(['3560-24PS', 'ACCES-1', '4321', 'RT1']);
    // Comme en choisissant ce modèle dans le formulaire : sans elle, ni « ip routing » ni RIP, routes et DHCP.
    expect((sw as SwitchDevice).l3).toEqual(newSwitchL3());
    expect([sw.noDomainLookup, sw.loggingSync, sw.save, sw.security.encryptPasswords]).toEqual([false, false, false, false]);
    expect(JSON.stringify(app.project!.devices.slice(0, 3))).toBe(before);
  });

  it('premier nom libre sans tenir compte des majuscules : pas de doublon', () => {
    openProject(project()); // SW10, R1, SW2
    settings.switchPrefix = 'sw';
    settings.routerPrefix = 'r';
    addDevice('router');
    addDevice('switch');
    addDevice('switch');
    expect(app.project!.devices.slice(3).map((d) => d.hostname)).toEqual(['r2', 'sw1', 'sw3']);
  });

  it('un fichier ancien et incomplet garde les valeurs d’origine, pas mes préférences', async () => {
    const { parseProjectFile } = await import('../../src/persistence/file');
    Object.assign(settings, { switchModel: '3560-24PS', save: false });
    const r = parseProjectFile(JSON.stringify({ app: 'koala', schemaVersion: 1, name: 'x', mode: 'project', vlans: [], devices: [{ kind: 'switch', hostname: 'A' }] }));
    expect(r.ok && [r.project.devices[0].model, r.project.devices[0].save]).toEqual(['2960-24TT', true]);
  });

  it('« Un seul équipement » les suit aussi', async () => {
    Object.assign(settings, { switchModel: '3560-24PS', switchPrefix: 'ACC' });
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: /^Un seul équipement/ }));
    await fireEvent.click(screen.getByRole('button', { name: 'Un switch' }));
    expect([app.project!.devices[0].model, app.project!.devices[0].hostname]).toEqual(['3560-24PS', 'ACC1']);
  });
});

describe('page « Paramètres »', () => {
  it('s’ouvre depuis l’accueil et le projet, montre toutes les options, puis rend la main au bouton', async () => {
    await openPage();
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Paramètres' }));
    for (const id of Object.keys(OPTIONS) as OptionId[]) expect(row(id), id).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: "Revenir à l'accueil" }));
    await tick();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Paramètres' }));
    openProject(project());
    await tick();
    await fireEvent.click(screen.getByRole('button', { name: 'Paramètres' }));
    await fireEvent.click(screen.getByRole('button', { name: 'Revenir au projet' }));
    await tick();
    expect(app.project?.name).toBe('TP');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Paramètres' }));
  });

  it('interrupteur, choix, curseur et texte changent le réglage ; « Remettre » n’apparaît qu’alors', async () => {
    await openPage();
    expect(within(row('contrast')).queryByRole('button')).toBeNull();
    await fireEvent.click(within(within(row('contrast')).getByRole('radiogroup', { name: 'Contraste renforcé' })).getByRole('radio', { name: 'plus marqués' }));
    await fireEvent.click(within(row('theme')).getByRole('radio', { name: 'en sombre' }));
    const size = within(row('textSize')).getByRole('slider') as HTMLInputElement;
    size.value = '120';
    await fireEvent.input(size);
    expect(settings.textSize).toBe(100); // appliqué en relâchant : le curseur ne fuit pas sous le doigt
    expect(row('textSize').textContent).toContain('120 %');
    await fireEvent.change(size);
    expect([settings.contrast, settings.theme, settings.textSize]).toEqual([true, 'dark', 120]);
    await fireEvent.click(within(row('theme')).getByRole('button', { name: 'Remettre « comme l’ordinateur » Thème' }));
    expect(settings.theme).toBe('system');
    expect(document.activeElement && row('theme').contains(document.activeElement)).toBe(true);
  });

  it('le nom du réglage est un titre, séparé de ses choix', async () => {
    await openPage();
    for (const id of Object.keys(OPTIONS) as OptionId[]) {
      const name = within(row(id)).getByRole('heading', { level: 3, name: OPTIONS[id].label });
      expect(name.querySelector('input'), id).toBeNull();
      expect(row(id).textContent, id).toContain(OPTIONS[id].say);
    }
  });

  it('liste des changements : valeur actuelle et d’origine, remise une à une, annulable', async () => {
    Object.assign(settings, { theme: 'dark', lineNumbers: true });
    await openPage();
    const list = () => screen.getByRole('list', { name: /Ce que tu as changé/ });
    expect(within(list()).getAllByRole('listitem').map((li) => li.textContent!.replace(/\s+/g, ' ').trim())).toEqual([
      expect.stringMatching(/^Thème : en sombre.*comme l’ordinateur/), expect.stringMatching(/^Numéros de ligne : numérotées.*sans numéro/),
    ]);
    await fireEvent.click(within(list()).getByRole('button', { name: 'Remettre « sans numéro » Numéros de ligne' }));
    expect(settings.lineNumbers).toBe(false);
    expect(document.querySelector('.undo')!.textContent).toContain('Numéros de ligne');
    await fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect([settings.lineNumbers, settings.theme]).toEqual([true, 'dark']);
    expect(screen.queryByRole('button', { name: 'Annuler' })).toBeNull();
    expect(saved()).toEqual({ theme: 'dark', lineNumbers: true });
  });

  it('« Annuler » disparaît dès qu’un autre réglage change : il n’écrase jamais un choix plus récent', async () => {
    settings.theme = 'dark';
    await openPage();
    await fireEvent.click(within(row('theme')).getByRole('button'));
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeTruthy();
    await fireEvent.click(within(row('contrast')).getByRole('radio', { name: 'plus marqués' }));
    expect(screen.queryByRole('button', { name: 'Annuler' })).toBeNull();
  });

  it('aperçu : suit les réglages et le réglage visé', async () => {
    await openPage();
    const preview = () => document.querySelector('.preview')!.textContent!;
    expect(preview()).toContain('SW1');
    settings.switchPrefix = 'COEUR';
    settings.hideSecrets = true;
    await tick();
    expect(preview()).toContain('hostname COEUR1');
    expect(preview()).toContain('enable secret ••••••');
    await fireEvent.focusIn(within(row('theme')).getAllByRole('radio')[0]);
    expect(preview()).toContain('Thème : comme l’ordinateur. C’est le réglage d’origine.');
  });

  it('aperçu : fidèle à l’application (copie non masquée, équipement ouvert, nom du fichier, détails du VLAN)', async () => {
    Object.assign(settings, { hideSecrets: true, comments: true, openPage: 'device', vlanDetails: true });
    await openPage();
    const aim = (id: Parameters<typeof row>[0]) => fireEvent.focusIn(row(id).querySelector('input')!);
    const preview = () => document.querySelector('.preview')!;
    await fireEvent.click(screen.getByRole('button', { name: /Configuration générée/ }));
    await aim('comments');
    expect(preview().textContent).toContain('enable secret Lycee2026');
    expect(preview().textContent).toMatch(/! VLAN 20 : 172\.16\.0\.128\/26\s*! Masque     : 255\.255\.255\.192\s*vlan 20/);
    await aim('split');
    expect(preview().textContent).toContain('Mon-projet-configs.txt');
    await fireEvent.click(screen.getByRole('button', { name: /Menu et navigation/ }));
    await aim('openPage');
    expect(preview().querySelector('.menu .on')!.textContent).toBe('R1');
  });

  it('un début de nom refusé est expliqué et n’est pas enregistré', async () => {
    await openPage();
    const field = within(row('switchPrefix')).getByRole('textbox');
    await fireEvent.input(field, { target: { value: '9 é' } });
    expect(settings.switchPrefix).toBe('SW');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(row('switchPrefix').textContent).toMatch(/commence par une lettre/i);
    await fireEvent.input(field, { target: { value: 'COEUR' } });
    expect(settings.switchPrefix).toBe('COEUR');
    expect(field.getAttribute('aria-invalid')).toBeNull();
  });

  it('une catégorie à la fois ; la recherche montre les réponses de toutes', async () => {
    await openPage();
    const titles = () => within(screen.getByRole('main')).getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(titles()).toEqual(['Apparence et lecture']);
    pick('Nouveaux équipements');
    expect(titles()).toEqual(['Nouveaux équipements']);
    await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'equipement' } });
    expect(titles()).toEqual(['Résultats']);
    expect(new Set([...document.querySelectorAll('.where')].map((e) => e.textContent)).size).toBeGreaterThan(1);
  });

  it('recherche sans accents, dans les libellés et les aides ; rien trouvé : annoncé', async () => {
    await openPage();
    const search = screen.getByRole('searchbox', { name: 'Rechercher un paramètre' });
    await fireEvent.input(search, { target: { value: 'theme' } });
    expect(row('theme')).toBeTruthy();
    expect(document.querySelector('[data-option="split"]')).toBeNull();
    await fireEvent.input(search, { target: { value: 'zzz' } });
    expect(screen.getByText('Aucun paramètre trouvé.')).toBeTruthy();
  });

  it('prévient quand un autre réglage rend l’option sans effet', async () => {
    await openPage();
    expect(row('sideWidth').textContent).not.toContain('Sans effet');
    settings.menuCollapsed = true;
    await tick();
    expect(row('sideWidth').textContent).toContain('Sans effet');
  });

  it('tout rétablir : demandé, puis toutes les options reviennent par défaut', async () => {
    Object.assign(settings, { theme: 'dark', split: true });
    await openPage();
    await fireEvent.click(screen.getByRole('button', { name: 'Tout rétablir' }));
    const dialog = document.querySelector<HTMLElement>('dialog.confirm')!;
    await fireEvent.click(within(dialog).getByRole('button', { name: 'Tout rétablir' }));
    await tick();
    expect({ ...settings }).toEqual(defaultSettings());
  });

  it('un projet déposé pendant les réglages s’affiche', async () => {
    await openPage();
    openProject(project());
    await tick();
    expect(document.querySelector('.workspace')).toBeTruthy();
  });

  it('tout rétablir vide aussi un nom refusé ; importer de même', async () => {
    settings.theme = 'dark';
    await openPage();
    const type = () => fireEvent.input(within(row('switchPrefix')).getByRole('textbox'), { target: { value: 'é' } });
    const shown = () => [(within(row('switchPrefix')).getByRole('textbox') as HTMLInputElement).value, !!row('switchPrefix').querySelector('.field-err')];
    await type();
    expect(shown()).toEqual(['é', true]);
    await fireEvent.click(screen.getByRole('button', { name: 'Tout rétablir' }));
    await fireEvent.click(within(document.querySelector<HTMLElement>('dialog.confirm')!).getByRole('button', { name: 'Tout rétablir' }));
    await tick();
    expect(shown()).toEqual(['SW', false]);
    await type();
    pick('Confidentialité et données');
    const file = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(file, 'files', { value: [new File([exportSettings()], 'k.json')] });
    await fireEvent.change(file);
    await vi.waitFor(() => expect(shown()).toEqual(['SW', false]));
  });

  it('recherche d’une action : annoncée, sans « 0 paramètre »', async () => {
    await openPage();
    await fireEvent.input(screen.getByRole('searchbox'), { target: { value: 'exporter' } });
    const status = document.querySelector('header [role="status"]')!.textContent;
    expect(status).not.toContain('0');
    expect(status).toContain('Confidentialité et données');
  });

  it('effacé depuis un autre onglet : un projet resté ouvert ici, non modifié, ne revient pas ; modifié, il est gardé', async () => {
    openProject(project());
    render(App);
    window.dispatchEvent(new Event('pagehide'));
    expect(loadDraft()?.name).toBe('TP');
    localStorage.removeItem('koala:draft');
    window.dispatchEvent(new StorageEvent('storage', { key: 'koala:draft', newValue: null }));
    window.dispatchEvent(new Event('pagehide'));
    expect(loadDraft()).toBeNull();
    app.project!.name = 'TP2';
    window.dispatchEvent(new Event('pagehide'));
    expect(loadDraft()?.name).toBe('TP2');
  });

  const erasedElsewhere = () => {
    localStorage.removeItem('koala:draft');
    window.dispatchEvent(new StorageEvent('storage', { key: 'koala:draft', newValue: null }));
  };

  it('effacé depuis un autre onglet, puis « Accueil » : question avec la vraie raison, rien n’est réécrit', async () => {
    openProject(project());
    render(App);
    window.dispatchEvent(new Event('pagehide'));
    erasedElsewhere();
    const leave = confirmLeave();
    await tick();
    const dialog = document.querySelector<HTMLElement>('dialog.confirm[open]')!;
    expect(dialog.textContent).toContain('effacé depuis un autre onglet');
    await fireEvent.click(within(dialog).getByRole('button', { name: 'Quitter sans garder' }));
    expect(await leave).toBe(true);
    closeProject();
    expect(loadDraft()).toBeNull();
  });

  it('effacé ailleurs alors qu’une modification n’avait pas pu être gardée : elle l’est dès que possible', async () => {
    openProject(project());
    render(App);
    window.dispatchEvent(new Event('pagehide'));
    app.project!.name = 'TP2';
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('plein'); });
    window.dispatchEvent(new Event('pagehide'));
    full.mockRestore();
    erasedElsewhere();
    window.dispatchEvent(new Event('pagehide'));
    expect(loadDraft()?.name).toBe('TP2');
  });

  it('tout effacer : ni projet, ni réglage, ni largeur ne restent, et rien n’est réécrit', async () => {
    openProject(project());
    settings.theme = 'dark';
    localStorage.setItem('koala:largeurs', '{"form":400}');
    localStorage.setItem('autre-site', 'x');
    saveDraft(project());
    await tick();
    eraseAll();
    await tick();
    expect(loadDraft()).toBeNull();
    expect(Object.keys(localStorage)).toEqual(['autre-site']);
    expect(app.project).toBeNull();
    expect({ ...settings }).toEqual(defaultSettings());
  });
});
