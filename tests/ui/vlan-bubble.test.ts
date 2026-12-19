import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import type { SectionKey } from '../../src/ui/devices';
import { openTab, startAt } from './tab';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { VLAN_BUBBLE_DELAY } from '../../src/ui/bubble';
import { newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { RouterDevice, SwitchDevice } from '../../src/model/types';

/** Bulle des détails d'un VLAN, au survol de tout ce qui le représente dans le formulaire. */
beforeEach(() => {
  closeProject();
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function open(edit?: (sw: SwitchDevice, r: RouterDevice) => void, show: 'switch' | 'router' = 'switch') {
  const p = newProject('TP', 'project');
  p.vlans.push(
    { id: 15, name: 'Admin', network: '192.168.1.0/24', gateway: '192.168.1.254' },
    { id: 30, name: 'Test', network: '' },
    { id: 7, name: 'Supervision', network: '10.0.0.0/31' },
  );
  const sw = newSwitch('3560-24PS');
  const r = newRouter('2911');
  sw.vlanIds = [7, 15, 30];
  sw.mgmt = { vlanId: 15, ip: '', defaultGateway: '' };
  edit?.(sw, r);
  p.devices.push(sw, r);
  openProject(p);
  app.selectedDeviceId = show === 'switch' ? sw.id : r.id;
  startAt('mgmt');
  render(App);
}

const bubble = () => document.querySelector<HTMLElement>('.vlan-bubble');
const wait = async (ms = VLAN_BUBBLE_DELAY) => { await vi.advanceTimersByTimeAsync(ms); await tick(); };
async function hover(el: Element) {
  await fireEvent.pointerOver(el);
  await wait();
}
const mgmtChip = (name: RegExp) => [...document.querySelectorAll('[role=radiogroup] .chip')].find((c) => name.test(c.textContent!))!;

describe('bulle de détails d’un VLAN', () => {
  it('survol d’une pastille : nom, réseau et détails ; sortie ou Échap : fermée', async () => {
    open();
    expect(bubble()).toBeNull();
    await hover(mgmtChip(/Admin/));
    expect(bubble()!.textContent).toContain('15 – Admin (192.168.1.0/24)');
    expect(bubble()!.textContent).toContain('254, dont 253 pour les postes');
    expect(bubble()!.textContent).toContain('192.168.1.1 à 192.168.1.254');
    await hover(document.body);
    expect(bubble()).toBeNull();
    await hover(mgmtChip(/Admin/));
    await fireEvent.keyDown(window, { key: 'Escape' });
    expect(bubble()).toBeNull();
  });

  it('laisse passer la souris (elle ne cache aucune pastille au clic) ; un clic la ferme', async () => {
    open();
    await hover(mgmtChip(/Admin/));
    const css = readFileSync('src/ui/forms/VlanBubble.svelte', 'utf8');
    expect(css).toMatch(/\.vlan-bubble \{[^}]*pointer-events: none/);
    await fireEvent.pointerDown(mgmtChip(/Admin/));
    expect(bubble()).toBeNull();
  });

  it('s’ouvre après 500 ms de survol ; sortie avant : rien ne s’ouvre, même plus tard', async () => {
    expect(VLAN_BUBBLE_DELAY).toBe(500);
    open();
    await fireEvent.pointerOver(mgmtChip(/Admin/));
    await wait(VLAN_BUBBLE_DELAY - 1);
    expect(bubble()).toBeNull();
    await wait(1);
    expect(bubble()).not.toBeNull();
    await hover(document.body);
    await fireEvent.pointerOver(mgmtChip(/Admin/));
    await wait(VLAN_BUBBLE_DELAY - 1);
    await fireEvent.pointerOut(mgmtChip(/Admin/), { relatedTarget: null });
    await wait(VLAN_BUBBLE_DELAY * 2);
    expect(bubble()).toBeNull();
  });

  it('un passage rapide ou un toucher n’ouvre rien', async () => {
    open();
    await fireEvent.pointerOver(mgmtChip(/Admin/));
    await wait(50);
    await hover(document.body);
    expect(bubble()).toBeNull();
    const touch = new Event('pointerover', { bubbles: true });
    Object.defineProperty(touch, 'pointerType', { value: 'touch' });
    mgmtChip(/Admin/).dispatchEvent(touch);
    await wait();
    expect(bubble()).toBeNull();
  });

  it('réseau vide ou inutilisable : la bulle le dit', async () => {
    open();
    await hover(mgmtChip(/Test/));
    expect(bubble()!.textContent).toContain('Réseau à compléter');
    await hover(mgmtChip(/Supervision/));
    expect(bubble()!.textContent).toContain('Réseau illisible ou inutilisable');
  });

  it('au clavier : ouverte au focus, reliée au champ, fermée quand il le perd', async () => {
    open();
    const radio = mgmtChip(/Admin/).querySelector('input')!;
    await tabTo(radio);
    expect(radio.getAttribute('aria-describedby')).toBe(bubble()!.id);
    await fireEvent.focusOut(radio);
    await wait();
    expect(bubble()).toBeNull();
    expect(radio.hasAttribute('aria-describedby')).toBe(false);
  });

  /** Focus venu du clavier (Tab) ; :focus-visible n'existe pas dans jsdom. */
  async function tabTo(el: HTMLElement) {
    vi.spyOn(el, 'matches').mockReturnValue(true);
    await fireEvent.keyDown(document.body, { key: 'Tab' });
    el.focus();
    await wait(0);
  }

  it('un clic ou un toucher dans un champ n’ouvre rien, même si le navigateur dit :focus-visible', async () => {
    open((sw) => { sw.parkUnused = { vlanId: 15, name: 'P' }; });
    await openTab('park');
    const field = screen.getByLabelText('VLAN des ports inutilisés');
    vi.spyOn(field, 'matches').mockReturnValue(true);
    await fireEvent.pointerDown(field);
    field.focus();
    await wait();
    expect(bubble()).toBeNull();
  });

  it('option survolée dans une liste ouverte : pas de bulle par-dessus la liste', async () => {
    const select = document.body.appendChild(document.createElement('select'));
    select.dataset.vlan = '10';
    const option = select.appendChild(document.createElement('option'));
    await fireEvent.pointerOver(option);
    await wait(VLAN_BUBBLE_DELAY * 2);
    expect(bubble()).toBeNull();
    select.remove();
  });

  it('autre VLAN choisi au clavier dans une liste : la bulle suit', async () => {
    open((_, r) => { r.roas = { iface: 'Gi0/0', vlanIds: [15, 30], nativeVlan: 15, helperAddress: '' } as RouterDevice['roas']; }, 'router');
    await openTab('roas');
    const select = screen.getByLabelText('VLAN natif du ROAS') as HTMLSelectElement;
    await tabTo(select);
    expect(bubble()!.textContent).toContain('15 – Admin');
    select.value = '30';
    await fireEvent.input(select);
    await fireEvent.change(select);
    await wait(0);
    expect(bubble()!.textContent).toContain('30 – Test');
  });

  it('survol d’un autre VLAN pendant qu’un champ a le focus : la bulle revient ensuite au champ', async () => {
    open();
    const field = mgmtChip(/Admin/).querySelector('input')!;
    await tabTo(field);
    await hover(mgmtChip(/Test/));
    expect(bubble()!.textContent).toContain('30 – Test');
    expect(field.hasAttribute('aria-describedby')).toBe(false);
    await hover(document.body);
    expect(bubble()!.textContent).toContain('15 – Admin');
    expect(field.getAttribute('aria-describedby')).toBe(bubble()!.id);
  });

  it('champ vidé ou VLAN absent du plan : ni bulle ni description', async () => {
    open((sw) => { sw.parkUnused = { vlanId: 15, name: 'P' }; });
    await openTab('park');
    const field = screen.getByLabelText('VLAN des ports inutilisés') as HTMLInputElement;
    await tabTo(field);
    for (const value of ['', '999']) {
      await fireEvent.input(field, { target: { value } });
      await wait(0);
      expect(bubble()).toBeNull();
      for (const id of (field.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)) expect(document.getElementById(id)).not.toBeNull();
    }
    await fireEvent.input(field, { target: { value: '15' } });
    await wait(0);
    expect(bubble()!.textContent).toContain('15 – Admin');
  });

  it('numéro en double : signalé, sans les détails du premier ; sans numéro : rien', async () => {
    open((sw) => { sw.l3 = { ...newSwitchL3(), dhcp: [{ vlanId: NaN, excluded: [], dns: '', domainName: '' }] }; });
    app.project!.vlans.push({ id: 15, name: 'Doublon', network: '10.9.9.0/24' }, { id: NaN, name: 'SansNum', network: '10.8.0.0/24' });
    await tick();
    await hover(mgmtChip(/Doublon/));
    expect(bubble()!.textContent).toContain('Numéro de VLAN en double');
    expect(bubble()!.textContent).not.toContain('192.168.1.0');
    await openTab('dhcp');
    await hover(document.querySelector('.pool-title')!);
    await wait();
    expect(bubble()).toBeNull();
  });

  it('élément sorti de l’écran : fermée ; aide épinglée ouverte : pas de deuxième bulle', async () => {
    open();
    const chip = mgmtChip(/Admin/);
    await hover(chip);
    vi.spyOn(chip, 'getBoundingClientRect').mockReturnValue({ top: -80, bottom: -50, left: 0, right: 50, width: 50, height: 30, x: 0, y: -80, toJSON: () => ({}) });
    await fireEvent.scroll(document.querySelector('.pane.editor')!, { bubbles: false });
    expect(bubble()).toBeNull();
    const help = document.querySelector<HTMLElement>('.help-btn')!;
    await fireEvent.click(help);
    await hover(mgmtChip(/Test/));
    expect(bubble()).toBeNull();
  });

  it('équipement changé : la bulle disparaît', async () => {
    open();
    await hover(mgmtChip(/Admin/));
    app.selectedDeviceId = app.project!.devices[1].id;
    await tick();
    expect(bubble()).toBeNull();
  });

  it('switch : présente partout où un VLAN apparaît', async () => {
    open((sw) => {
      sw.access = [{ ports: 'Fa0/1', vlanId: 15 }];
      sw.trunks = [{ iface: 'Gi0/1', nativeVlan: 15, allowedVlans: [15] }];
      sw.parkUnused = { vlanId: 15, name: 'P' };
      sw.l3 = { ...newSwitchL3(), svis: [{ vlanId: 15, helperAddress: '' }], dhcp: [{ vlanId: 15, excluded: [], dns: '', domainName: '' }], rip: { excluded: [], passive: [], defaultOriginate: false } };
      sw.acls = [{ id: 'a', type: 'standard', naming: 'numbered', number: 10, name: '', rules: [{ action: 'permit', protocol: 'ip', src: { kind: 'net', cidr: '192.168.1.0/24' }, dst: { kind: 'any' } }] }] as unknown as SwitchDevice['acls'];
      sw.aclBindings = [{ aclId: 'a', iface: 'Vlan15', direction: 'in' }];
    });
    const spots: [SectionKey, string, () => Element | null | undefined][] = [
      ['vlans', 'VLANs créés', () => screen.getByRole('group', { name: 'VLANs créés sur ce switch', hidden: true }).querySelectorAll('.chip')[0]],
      ['general', 'panneau de ports', () => document.querySelector('[data-port="Fa0/1"]')],
      ['access', 'ports d’accès', () => document.querySelector('[aria-label^="VLAN des ports d\'accès"] .chip')],
      ['trunks', 'natif', () => screen.getByLabelText('VLAN natif du trunk 1')],
      ['park', 'ports inutilisés', () => screen.getByLabelText('VLAN des ports inutilisés')],
      ['routing', 'SVI', () => screen.getByRole('checkbox', { name: /^15 – Admin \(passerelle/, hidden: true }).parentElement],
      ['dhcp', 'pool DHCP', () => [...document.querySelectorAll('.pool-title')][0]],
      ['acl', 'réseau d’une ACL', () => screen.getByLabelText('Réseau source de la règle 1')],
      ['rip', 'réseau RIP', () => screen.getByRole('checkbox', { name: '192.168.1.0 (Vlan15)', hidden: true }).parentElement],
      ['rip', 'interface passive RIP', () => screen.getByRole('checkbox', { name: 'Vlan15', hidden: true }).parentElement],
      ['acl', 'interface d’une ACL', () => screen.getByLabelText("Interface de l'application 1")],
    ];
    for (const [cat, where, find] of spots) {
      await hover(document.body);
      await openTab(cat);
      const el = find();
      expect(el, where).toBeTruthy();
      await hover(el!);
      expect(bubble()?.textContent, where).toContain('15 – Admin');
    }
  });

  it('routeur : VLANs et natif du router-on-a-stick, nouveau pool', async () => {
    open((_, r) => { r.roas = { iface: 'Gi0/0', vlanIds: [15], nativeVlan: 15, helperAddress: '' } as RouterDevice['roas']; }, 'router');
    const spots: [SectionKey, () => Element][] = [
      ['roas', () => document.querySelector('.vlan-checks .chip')!],
      ['roas', () => screen.getByLabelText('VLAN natif du ROAS')],
      ['dhcp', () => screen.getByLabelText('VLAN du nouveau pool')],
    ];
    for (const [cat, find] of spots) {
      await hover(document.body);
      await openTab(cat);
      const el = find();
      await hover(el);
      expect(bubble()?.textContent).toContain('15 – Admin');
    }
  });
});
