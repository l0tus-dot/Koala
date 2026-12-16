import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { app, closeProject, initAutosave, openFile, openProject } from '../../src/ui/state.svelte';
import { signalerMiseAJour } from '../../src/ui/UpdateBanner.svelte';
import { serializeProject, stripPasswords } from '../../src/persistence/file';
import { vi } from 'vitest';
import { newAcl, newProject, newRouter } from '../../src/model/factories';
import type { RouterDevice, SwitchDevice } from '../../src/model/types';
import { answerDialog } from './dialog-helpers';
import { openTab, startAt } from './tab';
import { labProject } from './fixtures/lab-project';

/**
 * Bugs trouvés par la relecture de décembre 2026, corrigés depuis : ces tests empêchent leur retour.
 * Un bug connu et pas encore corrigé s'écrit `it.fails` (la suite reste verte) ; une fois corrigé, `it`.
 */

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => cleanup());

const acl = () => ({ ...newAcl('standard', []), id: 'a1' });

describe('bugs connus des formulaires', () => {
  it('BUG 1 : routeur seul sans ROAS, supprimer un VLAN du plan le retire aussi de ses pools DHCP', async () => {
    const p = newProject('TP', 'single');
    p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.1' },
      { id: 30, name: 'Serveurs', network: '192.168.30.0/24', gateway: '192.168.30.1' });
    const r = newRouter('2911');
    r.dhcp = [{ vlanId: 30, dns: '', domainName: '', excluded: [] }];
    p.devices.push(r);
    openProject(p);
    render(App);
    await openTab('vlans');
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer le VLAN 30' }));
    await answerDialog('Supprimer le VLAN 30');
    expect(app.project!.vlans.map((v) => v.id)).toEqual([10]);
    expect((app.project!.devices[0] as RouterDevice).dhcp).toEqual([]);
  });

  it('BUG 2a : décocher une SVI retire aussi les ACL appliquées dessus', async () => {
    const p = labProject();
    const sw3 = p.devices[3] as SwitchDevice;
    sw3.acls = [acl()];
    sw3.aclBindings = [{ aclId: 'a1', iface: 'Vlan30', direction: 'in' }];
    p.devices = [sw3];
    openProject(p);
    startAt('routing');
    render(App);
    await fireEvent.click(screen.getByRole('checkbox', { name: /^30 – Serveurs/ }));
    const d = app.project!.devices[0] as SwitchDevice;
    expect(d.l3!.svis).toEqual([]);
    expect(d.aclBindings ?? []).toEqual([]);
  });

  it('BUG 2b : désactiver le router-on-a-stick retire aussi les ACL appliquées à ses sous-interfaces', async () => {
    const p = labProject();
    const r1 = p.devices[1] as RouterDevice;
    r1.acls = [acl()];
    r1.aclBindings = [{ aclId: 'a1', iface: 'Gi0/0.10', direction: 'in' }];
    p.devices = [r1];
    openProject(p);
    startAt('roas');
    render(App);
    await fireEvent.click(screen.getByRole('checkbox', { name: /Activer le router-on-a-stick/ }));
    const d = app.project!.devices[0] as RouterDevice;
    expect(d.roas).toBeUndefined();
    expect(d.aclBindings ?? []).toEqual([]);
  });

  it('décocher un VLAN du router-on-a-stick retire l’ACL et le choix RIP de sa seule sous-interface', async () => {
    const p = labProject();
    const r1 = p.devices[1] as RouterDevice;
    r1.acls = [acl()];
    r1.aclBindings = [{ aclId: 'a1', iface: 'Gi0/0.10', direction: 'in' }, { aclId: 'a1', iface: 'Gi0/0.20', direction: 'in' }];
    r1.rip!.passive.push({ iface: 'Gi0/0.20', passive: false });
    p.devices = [r1];
    openProject(p);
    startAt('roas');
    render(App);
    await fireEvent.click(within(screen.getByRole('group', { name: 'VLANs du ROAS' })).getByRole('checkbox', { name: /^20/ }));
    const d = app.project!.devices[0] as RouterDevice;
    expect(d.roas!.vlanIds).toEqual([10]);
    expect(d.aclBindings!.map((b) => b.iface)).toEqual(['Gi0/0.10']);
    expect(d.rip!.passive.some((x) => x.iface === 'Gi0/0.20')).toBe(false);
  });

  it('BUG 3 : retirer le dernier pool DHCP laisse le focus sur « + Pool DHCP » (accessibilité clavier)', async () => {
    const p = labProject();
    p.vlans = p.vlans.filter((v) => v.id === 30);
    const sw3 = p.devices[3] as SwitchDevice;
    sw3.l3!.dhcp = [{ vlanId: 30, dns: '', domainName: '', excluded: [] }];
    p.devices = [sw3];
    openProject(p);
    startAt('dhcp');
    render(App);
    const remove = screen.getByRole('button', { name: 'Retirer le pool 1' });
    remove.focus();
    await fireEvent.click(remove);
    await tick();
    await tick();
    expect(document.activeElement?.textContent?.trim()).toBe('+ Pool DHCP');
  });
});

describe('bugs connus de la sauvegarde et des fichiers', () => {
  it('BUG 4 : un fichier dont un équipement s’appelle « constructor » s’ouvre et sa configuration s’affiche', async () => {
    const p = labProject();
    p.devices = [p.devices[0]];
    p.devices[0].id = 'constructor';
    await openFile(new File([serializeProject(p, { includePasswords: false })], 'tp.json'));
    render(App);
    await tick();
    expect(document.querySelector('pre')?.textContent).toContain('hostname SW1');
  });

  it('BUG 5 : fermer l’onglet alors que le brouillon n’a pas pu être gardé (stockage plein) demande confirmation', async () => {
    openProject(labProject());
    initAutosave();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError'); });
    app.project!.name = 'Changé';
    await tick();
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    vi.restoreAllMocks();
    expect(event.defaultPrevented).toBe(true);
  });

  it('fermer l’onglet sans rien à perdre (brouillon gardé, pas de mot de passe) ne pose pas de question', async () => {
    openProject(stripPasswords(labProject()));
    initAutosave();
    app.project!.name = 'Changé';
    await tick();
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('fermer l’onglet avec des mots de passe saisis et non enregistrés dans un fichier demande confirmation', async () => {
    openProject(labProject());
    initAutosave();
    app.project!.name = 'Changé';
    await tick();
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  // Dernier du fichier : une fois le départ accepté, il le reste jusqu'au rechargement.
  it('« Recharger » la nouvelle version : pas de seconde question du navigateur (le bandeau a déjà prévenu)', async () => {
    openProject(labProject());
    initAutosave();
    app.project!.name = 'Changé';
    let prevented: boolean | null = null;
    signalerMiseAJour(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      prevented = event.defaultPrevented;
    });
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Recharger' }));
    await tick();
    expect(prevented).toBe(false);
    signalerMiseAJour(null);
  });
});
