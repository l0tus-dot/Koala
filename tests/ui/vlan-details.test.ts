import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { openTab, startAt } from './tab';
import { closeProject, openProject, selectDevice } from '../../src/ui/state.svelte';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import type { Device, Project } from '../../src/model/types';

beforeEach(() => { closeProject(); localStorage.clear(); });
afterEach(() => cleanup());

function open(mode: Project['mode'], device?: Device): Project {
  const p = newProject('TP', mode);
  p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.254' }, { id: 20, name: 'Profs', network: '' });
  if (device) p.devices.push(device);
  openProject(p);
  if (device) { selectDevice(device.id); startAt('vlans'); }
  render(App);
  return p;
}
/** Texte d'un bloc de détails, espaces (insécables compris) ramenés à un seul. */
const text = (el: Element) => el.textContent!.replace(/\s+/g, ' ');

describe('détails des VLAN', () => {
  it('plan d’adressage : adresses, plage, masque et diffusion sous la ligne, recalculés à la saisie', async () => {
    open('project');
    const details = document.querySelectorAll('.vlan-details');
    expect(details).toHaveLength(1);
    expect(text(details[0])).toContain('254, dont 253 pour les postes');
    expect(text(details[0])).toContain('192.168.10.1 à 192.168.10.254');
    expect(text(details[0])).toContain('255.255.255.0');
    expect(text(details[0])).toContain('192.168.10.255');
    await fireEvent.input(screen.getByLabelText('Réseau du VLAN 20'), { target: { value: '192.168.20.0/26' } });
    expect(text(document.querySelectorAll('.vlan-details')[1])).toContain('192.168.20.1 à 192.168.20.62');
    expect(text(document.querySelectorAll('.vlan-details')[1])).not.toContain('postes');
  });

  it('section VLANs d’un switch : seulement les VLAN cochés, avec réseau et passerelle', async () => {
    const sw = newSwitch();
    sw.vlanIds = [10];
    open('project', sw);
    await openTab('vlans');
    const list = screen.getByRole('list', { name: 'Détails des VLANs du switch' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(text(list)).toContain('10 – Admin (192.168.10.0/24)');
    expect(text(list)).toContain('Passerelle 192.168.10.254');
    await fireEvent.click(screen.getByRole('checkbox', { name: '20 – Profs' }));
    expect(text(list)).toContain('Réseau à compléter dans le plan d\'adressage.');
  });

  it('section VLANs : réseau rempli mais inutilisable, passerelle faite d’espaces', () => {
    const sw = newSwitch();
    sw.vlanIds = [10, 20];
    const p = open('project', sw);
    cleanup();
    p.vlans[0].gateway = ' ';
    p.vlans[1].network = '10.0.0.0/31';
    openProject(p);
    selectDevice(sw.id);
    startAt('vlans');
    render(App);
    const list = screen.getByRole('list', { name: 'Détails des VLANs du switch' });
    expect(text(list)).toContain('Passerelle aucune');
    expect(text(list)).toContain('Réseau illisible ou inutilisable pour un VLAN');
    expect(text(list)).not.toContain('Réseau à compléter');
  });

  it('plan : supprimer un VLAN place le focus sur le suivant, malgré les lignes de détails', async () => {
    const p = newProject('TP', 'project');
    for (const id of [10, 20, 30]) p.vlans.push({ id, name: '', network: `192.168.${id}.0/24` });
    openProject(p);
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Supprimer le VLAN 20' }));
    await fireEvent.click(within(document.querySelector('dialog')!).getByRole('button', { name: 'Supprimer le VLAN 20' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('ID du VLAN 30')));
    expect(document.querySelectorAll('.vlan-details')).toHaveLength(2);
  });

  it('équipement seul : détails sous chaque VLAN, sans liste en double', () => {
    open('single', newRouter());
    expect(document.querySelectorAll('.vlan-details')).toHaveLength(1);
    expect(screen.queryByRole('list', { name: 'Détails des VLANs du switch' })).toBeNull();
    expect(document.querySelectorAll('.plan .wide')).toHaveLength(1); // pas de bloc vide sous le VLAN 20
    cleanup();
    const sw = newSwitch();
    sw.vlanIds = [10];
    open('single', sw);
    expect(document.querySelectorAll('.vlan-details')).toHaveLength(1);
  });
});
