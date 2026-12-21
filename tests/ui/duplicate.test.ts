import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App.svelte';
import { newAcl, newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { Project, RouterDevice, SwitchDevice } from '../../src/model/types';
import { MAX_DEVICES, parseProjectFile } from '../../src/persistence/file';
import { toasts } from '../../src/ui/motion/toasts.svelte';
import { app, duplicateDevice, notice, openFile, openProject } from '../../src/ui/state.svelte';
import { APP_VERSION } from '../../src/version';
import { validateProject } from '../../src/validation';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const sw = (over: Partial<SwitchDevice> = {}): SwitchDevice => ({ ...newSwitch(), ...over });
const rt = (over: Partial<RouterDevice> = {}): RouterDevice => ({ ...newRouter(), ...over });
function open(...devices: Project['devices']): Project {
  const p = newProject('TP', 'project');
  p.vlans = [{ id: 10, name: 'A', network: '192.168.10.0/24', gateway: '192.168.10.254' }];
  p.devices = devices;
  openProject(p);
  return app.project!;
}

describe('dupliquer un équipement', () => {
  it('switch : réglages et mots de passe gardés, adresse et câbles vidés, original intact', () => {
    const a = sw({ vlanIds: [10], access: [{ ports: 'Fa0/1-10', vlanId: 10 }], mgmt: { vlanId: 10, ip: '192.168.10.2/24', defaultGateway: '192.168.10.254' } });
    a.security.enableSecret = 'essai';
    a.trunks = [{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1, link: { deviceId: 'r', iface: 'Gi0/0' } }];
    const p = open(a, rt({ id: 'r' }));
    const before = JSON.stringify(p.devices[0]);
    duplicateDevice(a.id);
    const copy = p.devices[1] as SwitchDevice;
    expect(p.devices.map((d) => d.hostname)).toEqual(['SW1', 'SW2', 'R1']);
    expect(copy.id).not.toBe(a.id);
    expect(app.selectedDeviceId).toBe(copy.id);
    expect(copy).toMatchObject({ vlanIds: [10], access: a.access, mgmt: { vlanId: 10, ip: '', defaultGateway: '192.168.10.254' } });
    expect(copy.security.enableSecret).toBe('essai');
    expect(copy.trunks).toEqual([{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1 }]);
    copy.security.ssh.enabled = true;
    copy.vlanIds.push(20);
    expect(JSON.stringify(p.devices[0])).toBe(before);
  });

  it('les mots de passe copiés ne sont jamais gardés dans le navigateur', async () => {
    const a = sw();
    a.security.enableSecret = 'essai-secret';
    open(a);
    render(App);
    duplicateDevice(a.id);
    await vi.waitFor(() => expect(Object.values({ ...localStorage }).join()).toContain('SW2'), { timeout: 4000 });
    expect(Object.values({ ...localStorage }).join()).not.toContain('essai-secret');
  });

  it('routeur : ni passerelle, ni DHCP, ni adresse en double', () => {
    const acl = newAcl('extended', []);
    const r = rt({
      interfaces: [{ iface: 'Gi0/1', ip: '10.0.0.1/30', description: 'WAN', link: { deviceId: 'x', iface: 'Gi0/1' } }],
      roas: { iface: 'Gi0/0', vlanIds: [10], helperAddress: '' },
      dhcp: [{ vlanId: 10, dns: '', domainName: '', excluded: [] }],
      acls: [acl], aclBindings: [{ aclId: acl.id, iface: 'Gi0/0.10', direction: 'in' }, { aclId: acl.id, iface: 'Gi0/1', direction: 'in' }],
      rip: { excluded: [], passive: [{ iface: 'Gi0/0.10', passive: true }], defaultOriginate: false },
    });
    const p = open(r);
    duplicateDevice(r.id);
    const copy = p.devices[1] as RouterDevice;
    expect(copy.interfaces).toEqual([{ iface: 'Gi0/1', ip: '', description: 'WAN' }]);
    expect('roas' in copy).toBe(false);
    expect(copy.dhcp).toEqual([]);
    expect(copy.acls).toEqual([acl]);
    expect(copy.aclBindings).toEqual([{ aclId: acl.id, iface: 'Gi0/1', direction: 'in' }]);
    expect(copy.rip!.passive).toEqual([]);
    const codes = validateProject(p).map((a) => a.code);
    for (const c of ['ip-duplicate', 'gateway-served-twice', 'hostname-duplicate']) expect(codes).not.toContain(c);
  });

  it('switch de niveau 3 : ports routés sans adresse, ni SVI ni DHCP', () => {
    const c = sw({ ...newSwitch('3560-24PS'), l3: { ...newSwitchL3(), svis: [{ vlanId: 10, helperAddress: '' }],
      routedPorts: [{ iface: 'Gi0/1', ip: '10.0.0.1/30', description: '' }], dhcp: [{ vlanId: 10, dns: '', domainName: '', excluded: [] }] } });
    const p = open(c);
    duplicateDevice(c.id);
    expect((p.devices[1] as SwitchDevice).l3).toMatchObject({ svis: [], dhcp: [], routedPorts: [{ iface: 'Gi0/1', ip: '' }] });
  });

  it.each([[['SW1', 'sw2'], 'SW3'], [['SW09'], 'SW10'], [['SW01'], 'SW02'], [['Accueil'], 'Accueil2'], [['SW-2960'], 'SW-2961'],
    [[''], 'SW1'], [['', 'SW1'], 'SW2'], [['A'.repeat(63)], `${'A'.repeat(62)}2`], [[`${'A'.repeat(62)}9`], `${'A'.repeat(61)}10`]])('nom libre : %j donne %s', (names, want) => {
    const list = names.map((hostname) => sw({ hostname }));
    const p = open(...list);
    duplicateDevice(list[0].id);
    expect(p.devices[1].hostname).toBe(want);
  });

  it('bouton « Dupliquer » : la copie s’ouvre, le focus va sur son titre ; absent pour un équipement seul', async () => {
    open(sw());
    const { unmount } = render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Dupliquer SW1' }));
    await tick();
    expect(document.activeElement?.id).toBe('device-title');
    expect(document.activeElement?.textContent).toContain('SW2');
    unmount();
    const single = newProject('SW1', 'single');
    single.devices.push(newSwitch());
    openProject(single);
    render(App);
    expect(screen.queryByRole('button', { name: /^Dupliquer/ })).toBeNull();
  });
});

describe('fichier enregistré avec une version plus récente', () => {
  const file = (koalaVersion: unknown) => new File([JSON.stringify({ ...newProject('TP', 'project'), koalaVersion })], 'tp.json');
  it('s’ouvre, avec un avertissement', async () => {
    await openFile(file('99.0.0'));
    expect(app.project?.name).toBe('TP');
    expect(notice.error).toContain('Koala 99.0.0');
    expect(notice.error).toContain('certains réglages peuvent manquer');
    expect('koalaVersion' in app.project!).toBe(false);
  });
  it('même version, ancienne, absente ou illisible : aucun message', async () => {
    for (const v of [APP_VERSION, '0.9.12', undefined, 12, '<b>99</b>', '99', '99.0.0-x']) {
      await openFile(file(v));
      expect(notice.error, String(v)).toBe('');
    }
  });
  it('comparée nombre par nombre, pas comme un texte', () => {
    const [major, minor] = APP_VERSION.split('.').map(Number);
    const newer = (koalaVersion: string) => {
      const r = parseProjectFile(JSON.stringify({ ...newProject('TP', 'project'), koalaVersion }));
      return r.ok && r.newer;
    };
    expect(newer(`${major}.${minor + 10}.0`)).toBe(`${major}.${minor + 10}.0`);
    expect(newer(`${major - 1}.99.99`)).toBeUndefined();
  });
});

describe('dupliquer, avec le schéma', () => {
  it('la copie ne reprend pas la place de l’original, dans aucune des deux vues, mais reste dans sa zone', () => {
    const p = open(sw({ pos: { x: 100, y: 40 }, facePos: { x: 0, y: 200 }, zone: 'z' }));
    p.zones = [{ id: 'z', name: 'Bât A' }];
    duplicateDevice(p.devices[0].id);
    expect(p.devices[0]).toMatchObject({ pos: { x: 100, y: 40 }, facePos: { x: 0, y: 200 } });
    expect(p.devices[1].pos).toBeUndefined();
    expect(p.devices[1].facePos).toBeUndefined();
    expect(p.devices[1].zone).toBe('z');
  });
  it('projet plein : pas de copie, et un message', () => {
    const p = open(...Array.from({ length: MAX_DEVICES }, (_, i) => sw({ id: `s${i}` })));
    duplicateDevice('s0');
    expect(p.devices).toHaveLength(MAX_DEVICES);
    expect(toasts.list[0].text).toContain(String(MAX_DEVICES));
  });
});
