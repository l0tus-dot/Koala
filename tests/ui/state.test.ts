import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { answerDialog } from './dialog-helpers';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { openTab } from './tab';
import { loadDraft, saveDraft } from '../../src/persistence/draft';
import * as state from '../../src/ui/state.svelte';
import { signalerMiseAJour } from '../../src/ui/UpdateBanner.svelte';
import { alerts, app, closeProject, flushAlerts, initAutosave, openProject, projectSnapshot, removeDevice } from '../../src/ui/state.svelte';
import { newAcl, newProject, newRouter, newSwitch } from '../../src/model/factories';
import type { RouterDevice, SwitchDevice } from '../../src/model/types';

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const mgmtErrors = () => alerts().filter((a) => a.field === 'mgmt.ip' && a.code === 'ip-invalid');

/** Un switch avec une adresse d'administration (vide au départ). */
function withMgmt() {
  const p = newProject('TP', 'project');
  p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24' });
  const sw = newSwitch() as SwitchDevice;
  sw.vlanIds = [10];
  sw.mgmt = { vlanId: 10, ip: '', defaultGateway: '' };
  p.devices.push(sw);
  openProject(p);
  render(App);
  return sw;
}

describe('validation différée pendant la frappe (point 29)', () => {
  it('les alertes sont calculées tout de suite à l’ouverture', () => {
    const p = newProject('TP', 'project');
    const sw = newSwitch() as SwitchDevice;
    sw.mgmt = { vlanId: 1, ip: 'x', defaultGateway: '' };
    p.devices.push(sw);
    openProject(p);
    expect(mgmtErrors()).toHaveLength(1);
  });

  it('frappe : alertes recalculées 150 ms après la dernière touche, configuration à jour tout de suite', async () => {
    vi.useFakeTimers();
    withMgmt();
    await openTab('mgmt');
    const input = screen.getByLabelText('Adresse IP/CIDR') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: 'x' } });
    await tick();
    expect(mgmtErrors()).toHaveLength(0);
    expect(app.project!.devices[0].kind === 'switch' && app.project!.devices[0].mgmt?.ip).toBe('x');
    await vi.advanceTimersByTimeAsync(100);
    await fireEvent.input(input, { target: { value: 'xy' } });
    await vi.advanceTimersByTimeAsync(100);
    expect(mgmtErrors()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(60);
    expect(mgmtErrors()).toHaveLength(1);
  });

  it('quitter le champ recalcule aussitôt', async () => {
    vi.useFakeTimers();
    withMgmt();
    await openTab('mgmt');
    const input = screen.getByLabelText('Adresse IP/CIDR') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: 'x' } });
    expect(mgmtErrors()).toHaveLength(0);
    await fireEvent.focusOut(input);
    expect(mgmtErrors()).toHaveLength(1);
  });

  it('un changement hors frappe (bouton, liste, suppression) est validé sans attendre : pas d’alerte périmée', async () => {
    vi.useFakeTimers();
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'A', network: 'x' }, { id: 20, name: 'B', network: '192.168.20.0/24' });
    openProject(p);
    expect(alerts().some((a) => a.field === 'vlans[0].network')).toBe(true);
    app.project!.vlans.splice(0, 1);
    await tick();
    // La ligne restante (index 0) est saine : l'ancienne alerte « vlans[0] » ne doit pas lui rester collée.
    expect(alerts().some((a) => a.field?.startsWith('vlans[0]'))).toBe(false);
  });

  it('flushAlerts() calcule tout de suite les alertes en attente', async () => {
    vi.useFakeTimers();
    withMgmt();
    await openTab('mgmt');
    await fireEvent.input(screen.getByLabelText('Adresse IP/CIDR'), { target: { value: 'x' } });
    expect(mgmtErrors()).toHaveLength(0);
    flushAlerts();
    expect(mgmtErrors()).toHaveLength(1);
  });
});

describe('une seule copie du projet (point 30)', () => {
  it('projectSnapshot() renvoie la même copie tant que le projet ne change pas', async () => {
    openProject(newProject('Copie', 'project'));
    const first = projectSnapshot();
    expect(first?.name).toBe('Copie');
    expect(projectSnapshot()).toBe(first);
    app.project!.name = 'Autre';
    await tick();
    const next = projectSnapshot();
    expect(next).not.toBe(first);
    expect(next?.name).toBe('Autre');
  });
});

describe('brouillon (point 31)', () => {
  it('enregistré aussitôt au pagehide, sans attendre 500 ms', async () => {
    vi.useFakeTimers();
    initAutosave();
    openProject(newProject('Départ', 'project'));
    await vi.advanceTimersByTimeAsync(600);
    app.project!.name = 'Dernière frappe';
    await tick();
    window.dispatchEvent(new Event('pagehide'));
    expect(localStorage.getItem('koala:draft')).toContain('Dernière frappe');
  });

  it('enregistré aussitôt quand la page passe en arrière-plan', async () => {
    vi.useFakeTimers();
    initAutosave();
    openProject(newProject('Départ', 'project'));
    await vi.advanceTimersByTimeAsync(600);
    app.project!.name = 'Onglet caché';
    await tick();
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(localStorage.getItem('koala:draft')).toContain('Onglet caché');
  });

  it('quitter un onglet sans modification en attente ne remplace pas le brouillon d’un autre onglet', async () => {
    vi.useFakeTimers();
    initAutosave();
    openProject(newProject('Vieil onglet', 'project'));
    await vi.advanceTimersByTimeAsync(600);
    saveDraft(newProject('Onglet récent', 'project'));
    window.dispatchEvent(new Event('pagehide'));
    expect(loadDraft()?.name).toBe('Onglet récent');
  });

  it('enregistrement refusé : nouvel essai en quittant la page', async () => {
    vi.useFakeTimers();
    initAutosave();
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    openProject(newProject('Refusé puis gardé', 'project'));
    await vi.advanceTimersByTimeAsync(600);
    full.mockRestore();
    window.dispatchEvent(new Event('pagehide'));
    expect(loadDraft()?.name).toBe('Refusé puis gardé');
  });
});

describe('quitter le projet quand le navigateur refuse de garder le brouillon', () => {
  const refuse = () => vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  const clickHome = () => fireEvent.click(screen.getByRole('button', { name: 'Accueil' }));

  it('« Accueil » demande confirmation ; refuser garde le projet', async () => {
    withMgmt();
    refuse();
    await clickHome();
    expect(screen.getByRole('dialog').textContent).toContain('Enregistrer');
    await answerDialog('Rester');
    expect(app.project?.name).toBe('TP');
  });

  it('« Accueil » confirmé : le projet est fermé', async () => {
    withMgmt();
    refuse();
    await clickHome();
    await answerDialog('Quitter sans garder');
    expect(app.project).toBeNull();
  });

  it('projet vide : aucune question', async () => {
    openProject(newProject('Vide', 'project'));
    render(App);
    refuse();
    await clickHome();
    expect(app.project).toBeNull();
  });

  /** Projet ouvert ici et gardé, puis un autre onglet garde le sien à la place. */
  async function replacedByOtherTab() {
    vi.useFakeTimers();
    initAutosave();
    withMgmt();
    await vi.advanceTimersByTimeAsync(600);
    saveDraft(newProject('Onglet récent', 'project'));
    await clickHome();
  }

  it('« Accueil » sans modification : le brouillon plus récent d’un autre onglet n’est pas remplacé, et c’est dit', async () => {
    await replacedByOtherTab();
    expect(screen.getByRole('dialog').textContent).toContain('autre onglet');
    await answerDialog('Quitter sans garder');
    expect(app.project).toBeNull();
    expect(loadDraft()?.name).toBe('Onglet récent');
  });

  it('brouillon d’un autre onglet : « Rester » garde le projet ouvert', async () => {
    await replacedByOtherTab();
    await answerDialog('Rester');
    expect(app.project?.name).toBe('TP');
  });

  it('même projet réécrit à l’identique par un autre onglet (champs dans un autre ordre) : aucune question', async () => {
    vi.useFakeTimers();
    initAutosave();
    // ACL ajoutée avant l'administration : la relecture du brouillon les remet dans l'autre ordre.
    const sw = newSwitch() as SwitchDevice;
    delete sw.mgmt;
    sw.acls = [newAcl('standard', [])];
    sw.mgmt = { vlanId: 1, ip: '', defaultGateway: '' };
    const p = newProject('TP', 'project');
    p.devices.push(sw);
    openProject(p);
    render(App);
    await vi.advanceTimersByTimeAsync(600);
    const before = localStorage.getItem('koala:draft');
    saveDraft(loadDraft()!);
    expect(localStorage.getItem('koala:draft')).not.toBe(before);
    await clickHome();
    expect(app.project).toBeNull();
  });

  it('accueil resté ouvert : « Reprendre » suit le brouillon gardé par un autre onglet', async () => {
    saveDraft(newProject('TP', 'project'));
    render(App);
    saveDraft(newProject('TP v2', 'project'));
    window.dispatchEvent(new StorageEvent('storage', { key: 'koala:draft' }));
    await tick();
    await fireEvent.click(screen.getByRole('button', { name: /Reprendre « TP v2 »/ }));
    expect(app.project?.name).toBe('TP v2');
  });

  it('brouillon effacé entre-temps (données du navigateur vidées) : « Accueil » le garde à nouveau, sans question', async () => {
    vi.useFakeTimers();
    initAutosave();
    withMgmt();
    await vi.advanceTimersByTimeAsync(600);
    localStorage.clear();
    await clickHome();
    expect(app.project).toBeNull();
    expect(loadDraft()?.name).toBe('TP');
  });

  it('« Recharger » (nouvelle version) demande la même confirmation', async () => {
    const reload = vi.fn();
    withMgmt();
    signalerMiseAJour(reload);
    await tick();
    refuse();
    await fireEvent.click(screen.getByRole('button', { name: 'Recharger' }));
    expect(reload).not.toHaveBeenCalled();
    await answerDialog('Quitter sans garder');
    expect(reload).toHaveBeenCalledOnce();
    signalerMiseAJour(null);
  });
});

describe('« Accueil » puis « Reprendre » dans le même onglet : les mots de passe reviennent', () => {
  const clickHome = () => fireEvent.click(screen.getByRole('button', { name: 'Accueil' }));
  const resume = () => fireEvent.click(screen.getByRole('button', { name: /^Reprendre/ }));
  const passwords = () => {
    const s = app.project!.devices[0].security;
    return [s.enableSecret, s.consolePassword, s.vtyPassword, s.ssh.userSecret];
  };
  function withPasswords() {
    withMgmt();
    const s = app.project!.devices[0].security;
    [s.enableSecret, s.consolePassword, s.vtyPassword, s.ssh.userSecret] = ['Ena1', 'Con1', 'Vty1', 'Ssh1'];
  }

  it('gardés en mémoire, jamais écrits dans le navigateur ; une seconde fois aussi', async () => {
    withPasswords();
    for (const enable of ['Ena1', 'Ena2']) {
      app.project!.devices[0].security.enableSecret = enable;
      await clickHome();
      expect(localStorage.getItem('koala:draft')).not.toMatch(/Ena[12]|Con1|Vty1|Ssh1/);
      expect(document.getElementById('start-resume-desc')!.textContent).toContain('mots de passe compris');
      await resume();
      expect(passwords()).toEqual([enable, 'Con1', 'Vty1', 'Ssh1']);
    }
  });

  it('la saisie de l’assistant VLSM reste aussi ; un autre projet la remet à zéro', async () => {
    withMgmt();
    state.vlsmInput.base = '172.16.0.0/16';
    await clickHome();
    await resume();
    expect(state.vlsmInput.base).toBe('172.16.0.0/16');
    openProject(newProject('Autre', 'project'));
    expect(state.vlsmInput.base).toBe('');
  });

  it('projet suivant refusé par le navigateur : sa saisie VLSM ne passe pas dans le projet repris', async () => {
    withMgmt();
    await clickHome();
    openProject({ ...newProject('B', 'project'), devices: [newSwitch()] });
    state.vlsmInput.base = '172.16.0.0/16';
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('plein'); });
    await tick();
    await clickHome();
    await answerDialog('Quitter sans garder');
    await resume();
    expect(app.project?.name).toBe('TP');
    expect(state.vlsmInput.base).toBe('');
  });

  it('un autre onglet a gardé un autre travail : c’est lui qui est repris', async () => {
    withPasswords();
    await clickHome();
    const other = loadDraft()!;
    other.name = 'Ailleurs';
    saveDraft(other);
    window.dispatchEvent(new StorageEvent('storage', { key: 'koala:draft' }));
    await tick();
    expect(document.getElementById('start-resume-desc')!.textContent).toContain('sans les mots de passe');
    await resume();
    expect(app.project?.name).toBe('Ailleurs');
    expect(passwords()).toEqual(['', '', '', '']);
  });

  it('depuis l’accueil, « Recharger » prévient encore : la mémoire sera vidée', async () => {
    withPasswords();
    signalerMiseAJour(() => {});
    await clickHome();
    expect(screen.getByText(/Nouvelle version disponible/).textContent).toContain('mots de passe ne seront pas gardés');
    // Effacé depuis un autre onglet : plus rien à perdre.
    localStorage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    await tick();
    expect(screen.getByText(/Nouvelle version disponible/).textContent).not.toContain('mots de passe');
    signalerMiseAJour(null);
  });

  it('tout effacé depuis l’accueil : le bandeau ne parle plus de mots de passe', async () => {
    withPasswords();
    signalerMiseAJour(() => {});
    await clickHome();
    state.eraseAll();
    await tick();
    expect(screen.getByText(/Nouvelle version disponible/).textContent).not.toContain('mots de passe');
    signalerMiseAJour(null);
  });
});

describe('les mots de passe ne sont pas gardés : c’est dit avant de quitter et au retour', () => {
  it('bouton « Accueil », bandeau de mise à jour et « Reprendre »', async () => {
    withMgmt();
    signalerMiseAJour(() => {});
    await tick();
    const home = screen.getByRole('button', { name: 'Accueil' });
    expect(home.title).toContain('mots de passe, seulement tant que cet onglet reste ouvert');
    expect(screen.getByText(/Nouvelle version disponible/).textContent).toContain('mots de passe ne seront pas gardés');
    await fireEvent.click(home);
    expect(document.getElementById('start-resume-desc')!.textContent).toContain('sans les mots de passe');
    // Aucun projet ouvert : rien à perdre, le bandeau n'en parle plus.
    expect(screen.getByText(/Nouvelle version disponible/).textContent).not.toContain('mots de passe');
    signalerMiseAJour(null);
  });
});

describe('suppressions qui nettoient les références (point 32)', () => {
  it('supprimer un équipement retire les liens des autres qui pointaient vers lui', () => {
    const p = newProject('TP', 'project');
    const sw = newSwitch() as SwitchDevice;
    const r = newRouter() as RouterDevice;
    const sw2 = newSwitch() as SwitchDevice;
    sw2.hostname = 'SW2';
    sw.trunks.push({ iface: 'Gi0/1', allowedVlans: [], nativeVlan: 1, link: { deviceId: r.id, iface: 'Gi0/0' } });
    sw.trunks.push({ iface: 'Gi0/2', allowedVlans: [], nativeVlan: 1, link: { deviceId: sw2.id, iface: 'Gi0/1' } });
    r.interfaces.push({ iface: 'Gi0/1', ip: '', description: '', link: { deviceId: sw2.id, iface: 'Gi0/2' } });
    r.roas = { iface: 'Gi0/0', vlanIds: [], helperAddress: '', link: { deviceId: sw.id, iface: 'Gi0/1' } };
    p.devices.push(sw, r, sw2);
    openProject(p);
    removeDevice(sw2.id);
    const [s, rr] = app.project!.devices as [SwitchDevice, RouterDevice];
    expect(s.trunks[0].link).toEqual({ deviceId: r.id, iface: 'Gi0/0' });
    expect(s.trunks[1].link).toBeUndefined();
    expect(rr.interfaces.at(-1)!.link).toBeUndefined();
    expect(rr.roas?.link).toEqual({ deviceId: sw.id, iface: 'Gi0/1' });
    removeDevice(sw.id);
    expect((app.project!.devices[0] as RouterDevice).roas?.link).toBeUndefined();
  });

  it('switch 3560 : le lien d’un port routé vers l’équipement supprimé est retiré', () => {
    const p = newProject('TP', 'project');
    const l3 = newSwitch('3560-24PS') as SwitchDevice;
    const r = newRouter();
    l3.l3 = { ipRouting: true, svis: [], routedPorts: [{ iface: 'Gi0/1', ip: '', description: '', link: { deviceId: r.id, iface: 'Gi0/0' } }],
      staticRoutes: [], defaultRoute: '', dhcp: [] };
    p.devices.push(l3, r);
    openProject(p);
    removeDevice(r.id);
    expect((app.project!.devices[0] as SwitchDevice).l3!.routedPorts[0].link).toBeUndefined();
  });

  it('projet : supprimer un VLAN du plan le retire des switchs et du ROAS', async () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'A', network: '' }, { id: 20, name: 'ELEVES', network: '' });
    const sw = newSwitch() as SwitchDevice;
    sw.vlanIds = [10, 20];
    const r = newRouter() as RouterDevice;
    r.roas = { iface: 'Gi0/0', vlanIds: [10, 20], nativeVlan: 20, helperAddress: '' };
    p.devices.push(sw, r);
    openProject(p);
    app.view = 'plan';
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer le VLAN 20' }));
    await answerDialog('Supprimer le VLAN 20');
    const [s, rr] = app.project!.devices as [SwitchDevice, RouterDevice];
    expect(app.project!.vlans.map((v) => v.id)).toEqual([10]);
    expect(s.vlanIds).toEqual([10]);
    expect(rr.roas?.vlanIds).toEqual([10]);
    expect(rr.roas?.nativeVlan).toBeUndefined();
  });

  it('projet : supprimer un VLAN le retire aussi des trunks, des SVI et des pools DHCP ; accès et administration restent signalés', async () => {
    const p = newProject('TP', 'project');
    p.vlans.push({ id: 10, name: 'A', network: '192.168.10.0/24', gateway: '192.168.10.1' },
      { id: 20, name: 'B', network: '192.168.20.0/24', gateway: '192.168.20.1' });
    const sw = newSwitch('3560-24PS') as SwitchDevice;
    sw.vlanIds = [10, 20];
    sw.access = [{ ports: 'Fa0/1-5', vlanId: 20 }];
    sw.trunks = [{ iface: 'Gi0/1', allowedVlans: [10, 20], nativeVlan: 1 }];
    sw.mgmt = { vlanId: 20, ip: '192.168.20.2/24', defaultGateway: '' };
    sw.l3 = { ipRouting: true, svis: [{ vlanId: 10, helperAddress: '' }, { vlanId: 20, helperAddress: '' }], routedPorts: [],
      staticRoutes: [], defaultRoute: '', dhcp: [{ vlanId: 20, dns: '', domainName: '', excluded: [] }] };
    const acl = newAcl('standard', []);
    sw.acls = [acl];
    sw.aclBindings = [{ aclId: acl.id, iface: 'Vlan10', direction: 'in' }, { aclId: acl.id, iface: 'Vlan20', direction: 'out' }];
    const r = newRouter() as RouterDevice;
    r.dhcp = [{ vlanId: 10, dns: '', domainName: '', excluded: [] }, { vlanId: 20, dns: '', domainName: '', excluded: [] }];
    p.devices.push(sw, r);
    openProject(p);
    app.view = 'plan';
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer le VLAN 20' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('trunks');
    expect(dialog.textContent).toContain('pools DHCP');
    expect(dialog.textContent).toContain('ACL');
    expect(dialog.textContent).toContain('ports d\'accès');
    await answerDialog('Supprimer le VLAN 20');
    const [s, rr] = app.project!.devices as [SwitchDevice, RouterDevice];
    expect(s.trunks[0].allowedVlans).toEqual([10]);
    expect(s.l3!.svis.map((x) => x.vlanId)).toEqual([10]);
    expect(s.l3!.dhcp).toEqual([]);
    // L'ACL appliquée à la SVI supprimée est retirée avec elle ; l'ACL elle-même reste.
    expect(s.aclBindings!.map((b) => b.iface)).toEqual(['Vlan10']);
    expect(s.acls).toHaveLength(1);
    expect(rr.dhcp.map((x) => x.vlanId)).toEqual([10]);
    // Pas de remplacement sûr : les ports d'accès et l'administration gardent le VLAN 20, et sont signalés.
    expect(s.access[0].vlanId).toBe(20);
    expect(s.mgmt!.vlanId).toBe(20);
    flushAlerts();
    const left = alerts().filter((a) => a.message.includes('VLAN 20')).map((a) => `${a.code} ${a.field}`).sort();
    expect(left).toEqual(['vlan-not-in-plan access[0].vlanId', 'vlan-not-in-plan mgmt.vlanId']);
  });
});

describe('module d’état (point 34)', () => {
  it('projectHasContent n’est plus exporté', () => {
    expect('projectHasContent' in state).toBe(false);
  });
});
