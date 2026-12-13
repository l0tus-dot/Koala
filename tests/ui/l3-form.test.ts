import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { choose, openTab, panel, startAt, tabTitles as titles } from './tab';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { newAcl, newProject, newSwitch, newSwitchL3 } from '../../src/model/factories';
import { HELP } from '../../src/ui/help';
import { sectionOf } from '../../src/ui/devices';
import type { SwitchDevice } from '../../src/model/types';

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const VLANS = [
  { id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.254' },
  { id: 20, name: 'Profs', network: '192.168.20.0/24', gateway: '192.168.20.254' },
];

function open(setup?: (sw: SwitchDevice) => void) {
  const p = newProject('Lycée', 'project');
  p.vlans.push(...VLANS);
  const sw = newSwitch();
  sw.vlanIds = [10, 20];
  setup?.(sw);
  p.devices.push(sw);
  openProject(p);
  startAt('routing');
  render(App);
}

const sw = () => app.project!.devices[0] as SwitchDevice;
/** Panneau ouvert, après avoir vérifié que c'est bien cette catégorie. */
const section = (title: string) => {
  expect(panel().querySelector('h3')!.textContent).toBe(title);
  return panel();
};
const click = (name: string, root: HTMLElement = document.body) => fireEvent.click(within(root).getByRole('button', { name }));
const pickModel = (key: string) => choose('Modèle', key);
const to3560 = (s: SwitchDevice) => {
  s.model = '3560-24PS';
  s.l3 = newSwitchL3();
};

describe('formulaire du 3560', () => {
  it('passer en 3560 crée l3 (routage actif) et ajoute les sections Routage IP, Routage statique, RIPv2 et Pools DHCP', async () => {
    open();
    await pickModel('3560-24PS');
    await openTab('routing');
    expect(sw().model).toBe('3560-24PS');
    expect(sw().l3).toEqual(newSwitchL3());
    expect(titles()).toEqual(['Général', 'Mots de passe', 'SSH', 'VLANs', "Ports d'accès", 'Trunks',
      'Administration à distance', 'Ports inutilisés', 'Routage IP', 'Routage statique', 'RIPv2', 'Pools DHCP', 'ACL']);
    expect((screen.getByRole('checkbox', { name: 'Activer le routage IP (ip routing)' }) as HTMLInputElement).checked).toBe(true);
  });

  it('cocher la SVI 10 ajoute une SVI sans helper, puis le champ helper apparaît', async () => {
    open(to3560);
    await fireEvent.click(screen.getByRole('checkbox', { name: '10 – Admin (passerelle 192.168.10.254)' }));
    expect(sw().l3!.svis).toEqual([{ vlanId: 10, helperAddress: '' }]);
    await fireEvent.input(screen.getByLabelText('Serveur DHCP (helper) de la SVI du VLAN 10'), { target: { value: '192.168.99.10' } });
    expect(sw().l3!.svis[0].helperAddress).toBe('192.168.99.10');
    await fireEvent.click(screen.getByRole('checkbox', { name: '10 – Admin (passerelle 192.168.10.254)' }));
    expect(sw().l3!.svis).toEqual([]);
  });

  it('valeurs illisibles du fichier : modèle, sens et SVI signalés et corrigeables', async () => {
    open((s) => {
      to3560(s);
      s.l3!.svis = [{ vlanId: NaN, helperAddress: '' }];
      s.acls = [newAcl('standard', [])];
      s.aclBindings = [{ aclId: s.acls[0].id, iface: 'Vlan10', direction: '' }];
    });
    await fireEvent.click(screen.getByRole('checkbox', { name: /numéro illisible/ }));
    expect(sw().l3!.svis).toEqual([]);
    await openTab('acl');
    const dir = screen.getByLabelText("Sens de l'application 1") as HTMLSelectElement;
    expect(dir.selectedOptions[0].text).toBe('(choisir)');
    await fireEvent.change(dir, { target: { value: 'out' } });
    expect(sw().aclBindings![0].direction).toBe('out');
    await pickModel('3560-24PS');
    sw().model = 'x';
    await vi.waitFor(() => expect(screen.getAllByText(/n'est pas un switch connu/).length).toBeGreaterThan(0));
  });

  it('ajouter un port routé donne une ligne et place le focus dessus', async () => {
    open(to3560);
    await click('+ Port routé');
    expect(sw().l3!.routedPorts).toEqual([{ iface: 'Gi0/1', ip: '', description: '' }]);
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Interface du port routé 1')));
    await fireEvent.input(screen.getByLabelText('IP/CIDR du port routé 1'), { target: { value: '10.0.0.2/30' } });
    expect(sw().l3!.routedPorts[0].ip).toBe('10.0.0.2/30');
    expect(screen.getByLabelText('Équipement relié au port routé 1')).toBeTruthy();
    await click('Retirer le port routé 1');
    expect(sw().l3!.routedPorts).toEqual([]);
  });

  it('la route par défaut saisie sur le 3560 va dans l3.defaultRoute', async () => {
    open(to3560);
    await openTab('routes');
    await fireEvent.input(within(section('Routage statique')).getByLabelText('Route par défaut (prochain saut)'), { target: { value: '10.0.0.1' } });
    expect(sw().l3!.defaultRoute).toBe('10.0.0.1');
    await click('+ Route statique');
    expect(sw().l3!.staticRoutes).toEqual([{ network: '', nextHop: '' }]);
  });

  it('un pool DHCP créé avec les exclusions par défaut va dans l3.dhcp', async () => {
    open(to3560);
    await openTab('dhcp');
    await click('+ Pool DHCP');
    expect(sw().l3!.dhcp).toEqual([{ vlanId: 10, dns: '', domainName: '',
      excluded: [{ from: '192.168.10.1', to: '192.168.10.10' }, { from: '192.168.10.254', to: '192.168.10.254' }] }]);
  });

  it('une ACL étendue s’applique sur Vlan20', async () => {
    open((s) => {
      to3560(s);
      s.l3!.svis = [{ vlanId: 20, helperAddress: '' }];
    });
    await openTab('acl');
    const acl = section('ACL');
    expect(within(acl).getByRole('button', { name: '+ ACL standard' })).toBeTruthy();
    await click('+ ACL étendue', acl);
    await click('+ Appliquer une ACL', acl);
    expect(sw().aclBindings).toEqual([{ aclId: sw().acls![0].id, iface: 'Vlan20', direction: 'in' }]);
  });

  it('repasser en 2960 masque les sections L3, avertit, et le bouton retire l3 et les applications', async () => {
    open((s) => {
      to3560(s);
      s.acls = [newAcl('extended', [])];
      s.aclBindings = [{ aclId: s.acls[0].id, iface: 'Vlan20', direction: 'in' }];
    });
    await pickModel('2960-24TT');
    expect(sw().l3).toBeDefined();
    expect(titles()).not.toContain('Routage IP');
    expect(titles()).not.toContain('Routage statique');
    expect(screen.getByText(/la configuration de niveau 3 .* est ignorée/)).toBeTruthy();
    await click('Retirer la configuration de niveau 3');
    await vi.waitFor(() => expect(document.activeElement).toBe(within(screen.getByRole('radiogroup', { name: 'Modèle' })).getByRole('radio', { checked: true })));
    expect(sw().l3).toBeUndefined();
    expect(sw().aclBindings).toBeUndefined();
    expect(screen.queryByText(/la configuration de niveau 3 .* est ignorée/)).toBeNull();
  });

  it('2960 avec des applications d’ACL : avertissement et bouton pour les retirer', async () => {
    open((s) => {
      s.acls = [newAcl('standard', [])];
      s.aclBindings = [{ aclId: s.acls[0].id, iface: 'Vlan10', direction: 'in' }];
    });
    await openTab('acl');
    expect(screen.getByText(/les applications d'ACL sur interface sont ignorées/i)).toBeTruthy();
    await click("Retirer les applications d'ACL");
    expect(sw().aclBindings).toBeUndefined();
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: '+ ACL standard (administration)' })));
    await openTab('acl');
    expect(within(section('ACL')).queryByRole('button', { name: '+ ACL étendue' })).toBeNull();
  });

  it('le 2960 n’a aucune section L3', () => {
    open();
    expect(titles()).toEqual(['Général', 'Mots de passe', 'SSH', 'VLANs', "Ports d'accès", 'Trunks',
      'Administration à distance', 'Ports inutilisés', 'ACL']);
    expect(screen.queryByRole('button', { name: '+ Port routé' })).toBeNull();
  });

  it('les aides ipRouting et routedPort sont rendues', () => {
    open(to3560);
    const texts = [...document.querySelectorAll('.bubble')].map((e) => e.textContent);
    expect(texts).toContain(HELP.ipRouting);
    expect(texts).toContain(HELP.routedPort);
  });

  it('3560 sans l3 : la case est décochée, la cocher crée l3 avec le routage actif', async () => {
    open((s) => { s.model = '3560-24PS'; });
    expect(titles()).not.toContain('Routage statique');
    const box = screen.getByRole('checkbox', { name: 'Activer le routage IP (ip routing)' }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    await fireEvent.click(box);
    expect(sw().l3).toEqual(newSwitchL3());
    expect(titles()).toContain('Routage statique');
  });

  it('libellés des SVI : VLAN absent du switch, VLAN sans passerelle au plan', () => {
    const p = newProject('Lycée', 'project');
    p.vlans.push(VLANS[0], { id: 30, name: 'Wifi', network: '192.168.30.0/24', gateway: '' });
    const s = newSwitch('3560-24PS');
    s.vlanIds = [10, 30];
    s.l3 = newSwitchL3();
    s.l3.svis = [{ vlanId: 40, helperAddress: '' }];
    p.devices.push(s);
    openProject(p);
    startAt('routing');
    render(App);
    expect(screen.getByRole('checkbox', { name: '30 – Wifi (pas de passerelle au plan)' })).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: '40 (absent du plan, absent du switch)' }) as HTMLInputElement).checked).toBe(true);
  });

  it('les alertes L3 sont affichées sur leur ligne : SVI sans passerelle, routage décoché avec des routes', () => {
    const p = newProject('Lycée', 'project');
    p.vlans.push({ id: 30, name: 'Wifi', network: '192.168.30.0/24', gateway: '' });
    const s = newSwitch('3560-24PS');
    s.vlanIds = [30];
    s.l3 = newSwitchL3();
    s.l3.ipRouting = false;
    s.l3.svis = [{ vlanId: 30, helperAddress: '' }];
    s.l3.defaultRoute = '10.0.0.1';
    p.devices.push(s);
    openProject(p);
    startAt('routing');
    render(App);
    const svi = screen.getByRole('checkbox', { name: '30 – Wifi (pas de passerelle au plan)' });
    const sviAlert = document.getElementById(svi.getAttribute('aria-describedby')!)!;
    expect(sviAlert.textContent).toMatch(/n'a pas de passerelle utilisable/);
    expect(svi.closest('.entry')!.contains(sviAlert)).toBe(true);
    const box = screen.getByRole('checkbox', { name: 'Activer le routage IP (ip routing)' });
    expect(document.getElementById(box.getAttribute('aria-describedby')!)!.textContent).toMatch(/est décoché alors que des routes sont saisies/);
  });

  it('3560 → 2960 → 3560 garde la partie L3', async () => {
    open((s) => {
      to3560(s);
      s.l3!.svis = [{ vlanId: 20, helperAddress: '192.168.99.10' }];
      s.l3!.defaultRoute = '10.0.0.1';
    });
    const before = JSON.parse(JSON.stringify(sw().l3));
    await pickModel('2960-24TT');
    await pickModel('3560-24PS');
    expect(sw().l3).toEqual(before);
    await openTab('routing');
    expect((screen.getByLabelText('Serveur DHCP (helper) de la SVI du VLAN 20') as HTMLInputElement).value).toBe('192.168.99.10');
  });

  it('cocher une SVI trie les SVI par VLAN, même si elles ne l’étaient pas', async () => {
    open((s) => {
      to3560(s);
      s.vlanIds = [10, 20, 30];
      s.l3!.svis = [{ vlanId: 30, helperAddress: '' }, { vlanId: 10, helperAddress: '' }];
    });
    await fireEvent.click(screen.getByRole('checkbox', { name: '20 – Profs (passerelle 192.168.20.254)' }));
    expect(sw().l3!.svis.map((x) => x.vlanId)).toEqual([10, 20, 30]);
  });

  it('un nouveau port routé évite les ports pris (routés, trunks, accès) et préfère les Gi', async () => {
    open((s) => {
      to3560(s);
      s.trunks.push({ iface: 'Gi0/1', allowedVlans: [], nativeVlan: 1 });
      s.access.push({ ports: 'Fa0/1-2', vlanId: 10 });
    });
    await click('+ Port routé');
    await click('+ Port routé');
    expect(sw().l3!.routedPorts.map((x) => x.iface)).toEqual(['Gi0/2', 'Fa0/3']);
  });

  it('les champs L3 sont rangés dans les sections du 3560', () => {
    expect(sectionOf('l3')).toBe('routing');
    expect(sectionOf('l3.ipRouting')).toBe('routing');
    expect(sectionOf('l3.svis[0].helperAddress')).toBe('routing');
    expect(sectionOf('l3.routedPorts[1].ip')).toBe('routing');
    expect(sectionOf('l3.staticRoutes[0].network')).toBe('routes');
    expect(sectionOf('l3.defaultRoute')).toBe('routes');
    expect(sectionOf('l3.dhcp[0].dns')).toBe('dhcp');
  });
});

it('numéro illisible dans la liste des VLANs : affiché, décochable, pas recopié dans un nouveau trunk', async () => {
  open((s) => { s.vlanIds = [NaN, 10]; });
  await openTab('trunks');
  await click('+ Trunk', section('Trunks'));
  await openTab('access');
  await click("+ Ports d'accès", section("Ports d'accès"));
  expect(sw().trunks[0].allowedVlans).toEqual([10]);
  expect(sw().access[0].vlanId).toBe(10);
  await openTab('vlans');
  await fireEvent.click(within(section('VLANs')).getByRole('checkbox', { name: '20 – Profs' }));
  expect(sw().vlanIds).toEqual([10, 20, NaN]);
  const box = within(section('VLANs')).getByRole('checkbox', { name: 'numéro illisible (décoche-le)' });
  await fireEvent.click(box);
  expect(sw().vlanIds).toEqual([10, 20]);
});

it('« + Trunk » ne prend ni un port routé ni un port d’accès (C6)', async () => {
  open((s) => {
    to3560(s);
    s.l3!.routedPorts.push({ iface: 'Gi0/1', ip: '10.0.0.1/30', description: '' });
    s.access.push({ ports: 'Gi0/2', vlanId: 10 }, { ports: 'Fa0/1-3', vlanId: 20 });
  });
  await openTab('trunks');
  await click('+ Trunk', section('Trunks'));
  expect(sw().trunks[0].iface).toBe('Fa0/4');
});
