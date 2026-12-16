import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { app, closeProject, openProject, removeDevice, removeVlanUsages } from '../../src/ui/state.svelte';
import { moveRoas } from '../../src/ui/ports';
import { newAcl } from '../../src/model/factories';
import type { RouterDevice, SwitchDevice } from '../../src/model/types';
import { startAt } from './tab';
import { labProject } from './fixtures/lab-project';

/**
 * Décocher par erreur une SVI, un VLAN du router-on-a-stick ou le router-on-a-stick lui-même, puis le recocher :
 * les ACL appliquées et les choix RIP de ces interfaces reviennent, comme pour un port routé.
 */

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => cleanup());

const acl = (id: string) => ({ ...newAcl('standard', []), id });
const click = (name: RegExp, group?: string) =>
  fireEvent.click((group ? within(screen.getByRole('group', { name: group })) : screen).getByRole('checkbox', { name }));

function router() {
  const p = labProject();
  const r1 = p.devices[1] as RouterDevice;
  r1.acls = [acl('a1'), acl('a2')];
  r1.aclBindings = [{ aclId: 'a1', iface: 'Gi0/0.10', direction: 'in' }, { aclId: 'a1', iface: 'Gi0/0.20', direction: 'out' }];
  r1.rip!.passive.push({ iface: 'Gi0/0.20', passive: false });
  p.devices = [r1];
  openProject(p);
  startAt('roas');
  render(App);
  return () => app.project!.devices[0] as RouterDevice;
}

describe('case décochée par erreur puis recochée', () => {
  it('SVI : ACL, choix RIP et relais DHCP rendus', async () => {
    const p = labProject();
    const sw3 = p.devices[3] as SwitchDevice;
    sw3.acls = [acl('a1')];
    sw3.aclBindings = [{ aclId: 'a1', iface: 'Vlan30', direction: 'in' }];
    sw3.l3!.rip!.passive.push({ iface: 'Vlan30', passive: false });
    sw3.l3!.svis.find((x) => x.vlanId === 30)!.helperAddress = '10.9.9.9';
    p.devices = [sw3];
    openProject(p);
    startAt('routing');
    render(App);
    await click(/^30 – Serveurs/);
    const d = () => app.project!.devices[0] as SwitchDevice;
    expect(d().aclBindings ?? []).toEqual([]);
    await click(/^30 – Serveurs/);
    expect(d().aclBindings).toEqual([{ aclId: 'a1', iface: 'Vlan30', direction: 'in' }]);
    expect(d().l3!.rip!.passive).toContainEqual({ iface: 'Vlan30', passive: false });
    expect(d().l3!.svis.find((x) => x.vlanId === 30)!.helperAddress).toBe('10.9.9.9');
  });

  it('VLAN du ROAS : ACL et choix RIP de sa seule sous-interface rendus', async () => {
    const d = router();
    await click(/^20/, 'VLANs du ROAS');
    expect(d().aclBindings).toEqual([{ aclId: 'a1', iface: 'Gi0/0.10', direction: 'in' }]);
    await click(/^20/, 'VLANs du ROAS');
    expect(d().roas!.vlanIds).toContain(20);
    expect(d().aclBindings).toEqual([{ aclId: 'a1', iface: 'Gi0/0.10', direction: 'in' }, { aclId: 'a1', iface: 'Gi0/0.20', direction: 'out' }]);
    expect(d().rip!.passive).toContainEqual({ iface: 'Gi0/0.20', passive: false });
  });

  it('router-on-a-stick désactivé puis réactivé : ses VLAN, ses ACL et ses choix RIP reviennent', async () => {
    const d = router();
    const before = JSON.parse(JSON.stringify(d().roas));
    await click(/Activer le router-on-a-stick/);
    expect(d().roas).toBeUndefined();
    await click(/Activer le router-on-a-stick/);
    expect(d().roas).toEqual(before);
    expect(d().aclBindings).toHaveLength(2);
    expect(d().rip!.passive).toContainEqual({ iface: 'Gi0/0.20', passive: false });
  });

  it('ACL supprimée ou autre ACL mise dans le même sens entre-temps : rien n’est rendu à sa place', async () => {
    const d = router();
    await click(/^20/, 'VLANs du ROAS');
    await click(/^10/, 'VLANs du ROAS');
    // a1 remise à la main sur Gi0/0.20 dans le même sens avec une autre ACL ; Gi0/0.10 : a1 supprimée.
    d().aclBindings = [{ aclId: 'a2', iface: 'Gi0/0.20', direction: 'out' }];
    d().acls = d().acls!.filter((a) => a.id !== 'a1');
    await click(/^20/, 'VLANs du ROAS');
    await click(/^10/, 'VLANs du ROAS');
    expect(d().aclBindings).toEqual([{ aclId: 'a2', iface: 'Gi0/0.20', direction: 'out' }]);
  });

  it('VLAN natif décoché puis recoché : il redevient natif ; ROAS déplacé entre-temps : rendu sur le nouveau port', async () => {
    const d = router();
    d().roas!.nativeVlan = 20;
    await click(/^20/, 'VLANs du ROAS');
    expect(d().roas!.nativeVlan).toBeUndefined();
    moveRoas(d(), 'Gi0/2');
    await click(/^20/, 'VLANs du ROAS');
    expect(d().roas!.nativeVlan).toBe(20);
    expect(d().aclBindings).toContainEqual({ aclId: 'a1', iface: 'Gi0/2.20', direction: 'out' });
    expect(d().rip!.passive).toContainEqual({ iface: 'Gi0/2.20', passive: false });
  });

  it('port du ROAS pris par une interface entre-temps : ROAS neuf, rien de rendu', async () => {
    const d = router();
    await click(/Activer le router-on-a-stick/);
    d().interfaces.push({ iface: 'Gi0/0', ip: '', description: '' });
    await click(/Activer le router-on-a-stick/);
    expect(d().roas!.vlanIds).toEqual([]);
    expect(d().aclBindings ?? []).toEqual([]);
  });

  it('modèle changé pendant que le ROAS est désactivé (port Gi0/0 absent du 4321) : ROAS neuf, rien de rendu', async () => {
    const d = router();
    await click(/Activer le router-on-a-stick/);
    d().model = '4321';
    d().interfaces = [];
    await click(/Activer le router-on-a-stick/);
    expect(d().roas!.iface).toBe('Gi0/0/0');
    expect(d().roas!.vlanIds).toEqual([]);
    expect(d().aclBindings ?? []).toEqual([]);
  });

  it('VLAN supprimé du plan pendant que le ROAS est désactivé : il ne revient pas avec lui', async () => {
    const d = router();
    await click(/Activer le router-on-a-stick/);
    app.project!.vlans = app.project!.vlans.filter((v) => v.id !== 20);
    removeVlanUsages(app.project!, 20);
    await click(/Activer le router-on-a-stick/);
    expect(d().roas!.vlanIds).not.toContain(20);
    expect(d().aclBindings?.map((b) => b.iface)).toEqual(['Gi0/0.10']);
    expect(d().rip!.passive.some((x) => x.iface.endsWith('.20'))).toBe(false);
  });

  it('VLAN supprimé du plan puis recréé : les anciennes ACL de sa sous-interface ne reviennent pas', async () => {
    const d = router();
    await click(/^20/, 'VLANs du ROAS');
    const vlan20 = app.project!.vlans.find((v) => v.id === 20)!;
    app.project!.vlans = app.project!.vlans.filter((v) => v !== vlan20);
    removeVlanUsages(app.project!, 20);
    app.project!.vlans.push(vlan20);
    await click(/^20/, 'VLANs du ROAS');
    expect(d().aclBindings?.map((b) => b.iface)).toEqual(['Gi0/0.10']);
  });

  it('équipement relié supprimé pendant que le ROAS est désactivé : le lien ne revient pas', async () => {
    const p = labProject();
    const r1 = p.devices[1] as RouterDevice;
    p.devices = [p.devices[0], r1];
    openProject(p);
    app.selectedDeviceId = r1.id;
    startAt('roas');
    render(App);
    const d = () => app.project!.devices.find((x) => x.id === r1.id) as RouterDevice;
    expect(d().roas!.link?.deviceId).toBe(p.devices[0].id);
    await click(/Activer le router-on-a-stick/);
    removeDevice(p.devices[0].id);
    await click(/Activer le router-on-a-stick/);
    expect(d().roas!.vlanIds.length).toBeGreaterThan(0);
    expect(d().roas!.link).toBeUndefined();
  });
});
