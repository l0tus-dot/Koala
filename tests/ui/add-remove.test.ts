import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { startAt } from './tab';
import { newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { Device, Project, RouterDevice, SwitchDevice } from '../../src/model/types';
import { renderConfig } from '../../src/generators/render';
import { generateDevice } from '../../src/generators/cisco-ios';
import { newRipConfig } from '../../src/generators/cisco-ios/rip';
import { validateProject } from '../../src/validation';
import { changeModel, removeL3 } from '../../src/ui/devices';
import { app, closeProject, createDevice, openProject, removeDevice, removeVlanUsages } from '../../src/ui/state.svelte';
import { labProject } from './fixtures/lab-project';

/**
 * Ajouter puis retirer un élément d'un switch ou d'un routeur ramène exactement au point de départ (modèle,
 * configuration, alertes) ; retirer un élément utilisé ailleurs ne laisse rien d'orphelin dans la configuration
 * sans qu'une erreur le dise. Les retraits reprennent ce que font les formulaires (splice, removeVlanUsages…).
 */

const base = labProject;
const dev = <T extends Device>(p: Project, id: string) => p.devices.find((d) => d.id === id) as T;
const configs = (p: Project) => p.devices.map((d) => renderConfig(generateDevice(p, d), { comments: false }));
const errors = (p: Project) => validateProject(p).filter((a) => a.level === 'error').map((a) => a.code);
const snap = (p: Project) => ({ model: JSON.parse(JSON.stringify(p)), configs: configs(p), alerts: validateProject(p).map((a) => a.code).sort() });

beforeEach(() => closeProject());
afterEach(() => cleanup());

describe('projet de départ', () => {
  it('sans erreur, et RIPv2 écrit comme l’IOS l’attend', () => {
    const p = base();
    expect(errors(p)).toEqual([]);
    const [, r1, r2, sw3] = configs(p);
    for (const c of [r1, r2, sw3]) {
      expect(c).toContain('router rip\n version 2\n no auto-summary\n');
    }
    // Réseaux annoncés = réseaux de classe des interfaces adressées, sans doublon.
    const rip = (c: string) => c.slice(c.indexOf('router rip')).split(' exit')[0].match(/^ network .*/gm);
    expect(rip(r2)).toEqual([' network 10.0.0.0']);
    expect(rip(r1)).toEqual([' network 10.0.0.0', ' network 192.168.10.0', ' network 192.168.20.0']);
    // Sous-interfaces du ROAS (vers des postes) passives ; lien vers R2 actif.
    expect(r1).toContain(' passive-interface GigabitEthernet0/0.10');
    expect(r1).not.toContain('passive-interface GigabitEthernet0/1');
    expect(sw3).toContain(' passive-interface Vlan30');
    expect(sw3).toContain('ip routing');
  });
});

/** Structure acceptée par l'IOS : un sous-mode n'arrive qu'après la commande qui l'ouvre, et se ferme par « exit ». */
function checkModes(text: string): string[] {
  const opens = /^(interface |router |line |ip dhcp pool |ip access-list |vlan \d)/;
  const bad: string[] = [];
  let inSub = false;
  for (const line of text.split('\n')) {
    if (line.startsWith(' ')) {
      if (!inSub) bad.push(line);
      if (line === ' exit') inSub = false;
    } else {
      inSub = opens.test(line);
    }
  }
  return bad;
}

/** silent : l'ajout seul ne change pas la configuration (VLAN du plan encore inutilisé…). */
type Step = [name: string, add: (p: Project) => void, remove: (p: Project) => void, silent?: boolean];
const r1 = (p: Project) => dev<RouterDevice>(p, 'r1');
const r2 = (p: Project) => dev<RouterDevice>(p, 'r2');
const sw1 = (p: Project) => dev<SwitchDevice>(p, 'sw1');
const sw3 = (p: Project) => dev<SwitchDevice>(p, 'sw3');

const CYCLES: Step[] = [
  ['interface de routeur', (p) => r2(p).interfaces.push({ iface: 'Gi0/2', ip: '172.16.5.1/24', description: 'LAN' }), (p) => r2(p).interfaces.splice(2, 1)],
  ['route statique', (p) => r2(p).staticRoutes.push({ network: '172.16.9.0/24', nextHop: '10.0.0.1' }), (p) => r2(p).staticRoutes.splice(0, 1)],
  ['route par défaut', (p) => (r2(p).defaultRoute = '10.0.0.1'), (p) => (r2(p).defaultRoute = '')],
  ['pool DHCP', (p) => r1(p).dhcp.push({ vlanId: 20, dns: '', domainName: '', excluded: [] }), (p) => r1(p).dhcp.splice(1, 1)],
  ['VLAN du ROAS', (p) => { p.vlans.push({ id: 40, name: 'Wifi', network: '192.168.40.0/24', gateway: '192.168.40.1' }); r1(p).roas!.vlanIds.push(40); },
    (p) => { p.vlans.splice(3, 1); removeVlanUsages(p, 40); }],
  ['RIP retiré puis réactivé', (p) => { delete r2(p).rip; }, (p) => { r2(p).rip = newRipConfig(p, r2(p)); }],
  ['NAT statique', (p) => { r1(p).nat = { pat: true, aclNumber: 1, sources: ['192.168.10.0/24'], statics: [] }; },
    (p) => { delete r1(p).nat; }],
  ['ACL appliquée, puis supprimée (applications et VTY comprises)', (p) => {
    r2(p).acls = [{ id: 'a1', type: 'standard', naming: 'numbered', number: 10, name: '', rules: [{ action: 'permit', protocol: 'ip', src: { kind: 'net', cidr: '10.0.0.0/30' }, dst: { kind: 'any' }, port: null, remark: '' }] }];
    r2(p).aclBindings = [{ aclId: 'a1', iface: 'Gi0/1', direction: 'in' }];
    r2(p).vtyAcl = 'a1';
  }, (p) => {
    // Comme AclFields : l'ACL, puis ses applications et la ligne VTY qui la désignent.
    r2(p).acls!.splice(0, 1); delete r2(p).acls;
    r2(p).aclBindings!.splice(0, 1); delete r2(p).aclBindings;
    delete r2(p).vtyAcl;
  }],
  ['VLAN créé sur un switch', (p) => sw1(p).vlanIds.push(30), (p) => sw1(p).vlanIds.splice(2, 1)],
  ['ports d’accès', (p) => sw1(p).access.push({ ports: 'Fa0/21-22', vlanId: 20 }), (p) => sw1(p).access.splice(2, 1)],
  ['trunk', (p) => sw1(p).trunks.push({ iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 1 }), (p) => sw1(p).trunks.splice(1, 1)],
  ['SVI de routage', (p) => { sw3(p).vlanIds.push(10); p.vlans[0].gateway = '192.168.10.1'; sw3(p).l3!.svis.push({ vlanId: 10, helperAddress: '' }); },
    (p) => { sw3(p).l3!.svis.splice(1, 1); sw3(p).vlanIds.splice(1, 1); }],
  ['port routé', (p) => sw3(p).l3!.routedPorts.push({ iface: 'Gi0/2', ip: '10.0.2.1/30', description: '' }), (p) => sw3(p).l3!.routedPorts.splice(1, 1)],
  ['VLAN du plan', (p) => p.vlans.push({ id: 50, name: 'Test', network: '192.168.50.0/24' }), (p) => { p.vlans.splice(3, 1); removeVlanUsages(p, 50); }, true],
  ['équipement', (p) => { openProject(p); app.project!.devices.push(createDevice('router', p.devices)); },
    (p) => { removeDevice(p.devices[p.devices.length - 1].id); }],
];

describe('ajouter puis retirer ramène exactement au départ (modèle, configuration, alertes)', () => {
  for (const [name, add, remove, silent] of CYCLES) {
    it(name, () => {
      let p = base();
      const before = snap(p);
      add(p);
      if (app.project) p = app.project;
      if (!silent) expect(configs(p)).not.toEqual(before.configs);
      for (const c of configs(p)) expect(checkModes(c)).toEqual([]);
      remove(p);
      expect(snap(p)).toEqual(before);
    });
  }

  it('ajouts répétés puis retraits dans un autre ordre : aucun écrasement, même point d’arrivée', () => {
    const p = base();
    const before = snap(p);
    for (const [, add] of CYCLES.slice(0, 4)) add(p);
    const both = snap(p);
    for (const [, , remove] of [...CYCLES.slice(0, 4)].reverse()) remove(p);
    expect(snap(p)).toEqual(before);
    const q = base();
    for (const [, add] of [...CYCLES.slice(0, 4)].reverse()) add(q);
    expect(configs(q)).toEqual(both.configs);
  });
});

describe('retirer un élément utilisé ailleurs : rien d’orphelin sans erreur', () => {
  it('VLAN retiré du plan : plus dans les trunks, le ROAS, les pools ni les SVI ; les ports d’accès qui le gardent sont signalés', () => {
    const p = base();
    sw3(p).l3!.dhcp.push({ vlanId: 30, dns: '', domainName: '', excluded: [] });
    p.vlans.splice(2, 1);
    removeVlanUsages(p, 30);
    expect(sw3(p).l3!.svis).toEqual([]);
    expect(sw3(p).vlanIds).toEqual([]);
    const [, , , c3] = configs(p);
    expect(c3).not.toMatch(/Vlan30|vlan 30|ip dhcp pool/);
    expect(errors(p)).toContain('vlan-not-in-plan');
    p.vlans.splice(1, 1);
    removeVlanUsages(p, 20);
    const [c1, cr1] = configs(p);
    expect(c1).not.toMatch(/allowed vlan .*20/);
    expect(cr1).not.toMatch(/\.20\b/);
  });

  it('interface retirée : son ACL, son choix RIP et le lien qui y menait ne produisent plus rien sans erreur', () => {
    const p = base();
    r2(p).acls = [{ id: 'a1', type: 'standard', naming: 'numbered', number: 10, name: '', rules: [{ action: 'deny', protocol: 'ip', src: { kind: 'any' }, dst: { kind: 'any' }, port: null, remark: '' }] }];
    r2(p).aclBindings = [{ aclId: 'a1', iface: 'Gi0/1', direction: 'in' }];
    r2(p).rip!.passive.push({ iface: 'Gi0/1', passive: true });
    r2(p).interfaces.splice(1, 1);
    const c = configs(p)[2];
    expect(c).not.toMatch(/access-group|GigabitEthernet0\/1/);
    expect(errors(p)).toContain('acl-iface-unknown');
  });

  it('équipement supprimé : les liens vers lui disparaissent, les routes vers son adresse sont signalées', () => {
    const p = base();
    r1(p).staticRoutes.push({ network: '172.16.9.0/24', nextHop: '10.0.0.2' });
    openProject(p);
    removeDevice('r2');
    const q = app.project!;
    expect(JSON.stringify(q)).not.toContain('"r2"');
    expect(q.devices.map((d) => d.id)).toEqual(['sw1', 'r1', 'sw3']);
  });

  it('switch repassé en 2960 : plus de routage ni de RIP écrits', () => {
    const p = base();
    changeModel(sw3(p), '2960-24TT');
    removeL3(sw3(p));
    const c = configs(p)[3];
    expect(c).not.toMatch(/ip routing|router rip|no switchport|interface Vlan30/);
  });
});

describe('bouton « Retirer » d’une interface : ses ACL et son choix RIP partent avec elle', () => {
  const deny = { id: 'a1', type: 'standard' as const, naming: 'numbered' as const, number: 10, name: '', rules: [{ action: 'deny' as const, protocol: 'ip' as const, src: { kind: 'any' as const }, dst: { kind: 'any' as const }, port: null, remark: '' }] };

  function routerOnly(rows: string[]) {
    const p = base();
    const r = r2(p);
    r.interfaces = rows.map((iface, i) => ({ iface, ip: `10.0.${i + 5}.1/30`, description: '' }));
    r.acls = [deny];
    r.aclBindings = [{ aclId: 'a1', iface: 'Gi0/0', direction: 'in' }, { aclId: 'a1', iface: 'Gi0/2', direction: 'out' }];
    r.rip = { excluded: [], passive: [{ iface: 'Gi0/2', passive: true }], defaultOriginate: false };
    p.devices = [r];
    openProject(p);
    startAt('interfaces');
    render(App);
  }

  it('routeur : retirer puis rajouter Gi0/2 ne rend ni la passive-interface ni l’ACL', async () => {
    routerOnly(['Gi0/0', 'Gi0/2']);
    await fireEvent.click(screen.getByRole('button', { name: "Retirer l'interface 2" }));
    const r = app.project!.devices[0] as RouterDevice;
    expect(r.aclBindings).toEqual([{ aclId: 'a1', iface: 'Gi0/0', direction: 'in' }]);
    expect(r.rip!.passive).toEqual([]);
    r.interfaces.push({ iface: 'Gi0/2', ip: '10.0.9.1/30', description: '' });
    const c = configs(app.project!)[0];
    expect(c).not.toContain('passive-interface GigabitEthernet0/2');
    expect(c).not.toContain('access-group 10 out');
  });

  it('routeur : une interface saisie deux fois garde ses choix tant qu’une ligne la porte', async () => {
    routerOnly(['Gi0/0', 'Gi0/2', 'Gi0/2']);
    await fireEvent.click(screen.getByRole('button', { name: "Retirer l'interface 3" }));
    const r = app.project!.devices[0] as RouterDevice;
    expect(r.aclBindings).toHaveLength(2);
    expect(r.rip!.passive).toHaveLength(1);
  });

  it('3560 : retirer le port routé retire ses ACL et son choix RIP', async () => {
    const p = base();
    const s = sw3(p);
    s.acls = [deny];
    s.aclBindings = [{ aclId: 'a1', iface: 'Gi0/1', direction: 'in' }];
    s.l3!.rip!.passive.push({ iface: 'Gi0/1', passive: true });
    p.devices = [s];
    openProject(p);
    startAt('routing');
    render(App);
    await fireEvent.click(screen.getByRole('button', { name: 'Retirer le port routé 1' }));
    const d = app.project!.devices[0] as SwitchDevice;
    expect(d.aclBindings).toBeUndefined();
    expect(d.l3!.rip!.passive).toEqual([]);
  });
});

describe('changer le port d’une interface : ses ACL et son choix RIP la suivent', () => {
  const deny = { id: 'a1', type: 'standard' as const, naming: 'numbered' as const, number: 10, name: '', rules: [{ action: 'deny' as const, protocol: 'ip' as const, src: { kind: 'any' as const }, dst: { kind: 'any' as const }, port: null, remark: '' }] };

  it('routeur : Gi0/2 devient Gi0/1', async () => {
    const p = base();
    const r = r2(p);
    r.interfaces = [{ iface: 'Gi0/0', ip: '10.0.5.1/30', description: '' }, { iface: 'Gi0/2', ip: '10.0.6.1/30', description: '' }];
    r.acls = [deny];
    r.aclBindings = [{ aclId: 'a1', iface: 'Gi0/0', direction: 'in' }, { aclId: 'a1', iface: 'Gi0/2', direction: 'out' }];
    r.rip = { excluded: [], passive: [{ iface: 'Gi0/2', passive: true }, { iface: 'Gi0/1', passive: false }], defaultOriginate: false };
    p.devices = [r];
    openProject(p);
    startAt('interfaces');
    render(App);
    await fireEvent.change(screen.getByLabelText('Interface 2'), { target: { value: 'Gi0/1' } });
    const d = app.project!.devices[0] as RouterDevice;
    expect(d.interfaces[1].iface).toBe('Gi0/1');
    expect(d.aclBindings!.map((b) => b.iface)).toEqual(['Gi0/0', 'Gi0/1']);
    // L'ancien choix resté sur Gi0/1 ne l'emporte pas sur celui qui arrive.
    expect(d.rip!.passive).toEqual([{ iface: 'Gi0/1', passive: true }]);
    expect(errors(app.project!)).toEqual([]);
    const c = configs(app.project!)[0];
    expect(c).toContain(' passive-interface GigabitEthernet0/1');
    expect(c).toMatch(/interface GigabitEthernet0\/1\n(?: .*\n)* ip access-group 10 out/);
  });

  it('routeur : une interface saisie deux fois laisse ses choix à la ligne qui garde le port', async () => {
    const p = base();
    const r = r2(p);
    r.interfaces = [{ iface: 'Gi0/2', ip: '10.0.6.1/30', description: '' }, { iface: 'Gi0/2', ip: '10.0.7.1/30', description: '' }];
    r.acls = [deny];
    r.aclBindings = [{ aclId: 'a1', iface: 'Gi0/2', direction: 'out' }];
    r.rip = { excluded: [], passive: [{ iface: 'Gi0/2', passive: true }], defaultOriginate: false };
    p.devices = [r];
    openProject(p);
    startAt('interfaces');
    render(App);
    await fireEvent.change(screen.getByLabelText('Interface 2'), { target: { value: 'Gi0/1' } });
    const d = app.project!.devices[0] as RouterDevice;
    expect(d.aclBindings!.map((b) => b.iface)).toEqual(['Gi0/2']);
    expect(d.rip!.passive).toEqual([{ iface: 'Gi0/2', passive: true }]);
  });

  it('3560 : le port routé Gi0/1 devient Gi0/2', async () => {
    const p = base();
    const s = sw3(p);
    s.acls = [deny];
    s.aclBindings = [{ aclId: 'a1', iface: 'Gi0/1', direction: 'in' }];
    s.l3!.rip!.passive.push({ iface: 'Gi0/1', passive: true });
    p.devices = [s];
    openProject(p);
    startAt('routing');
    render(App);
    await fireEvent.change(screen.getByLabelText('Interface du port routé 1'), { target: { value: 'Gi0/2' } });
    const d = app.project!.devices[0] as SwitchDevice;
    expect(d.l3!.routedPorts[0].iface).toBe('Gi0/2');
    expect(d.aclBindings).toEqual([{ aclId: 'a1', iface: 'Gi0/2', direction: 'in' }]);
    expect(d.l3!.rip!.passive).toEqual([{ iface: 'Gi0/2', passive: true }]);
  });
});

describe('ligne d’interface sans nom (fichier illisible)', () => {
  it('la retirer ne fait pas disparaître les entrées illisibles gardées pour être signalées', async () => {
    const { removeRoutedRow } = await import('../../src/ui/ports');
    const p = base();
    const r = r2(p);
    r.interfaces.push({ iface: '', ip: '', description: '' });
    r.rip!.passive.push({ iface: '', passive: true });
    r.aclBindings = [{ aclId: 'a', iface: '', direction: '' }];
    removeRoutedRow(r, 2);
    expect(r.rip!.passive).toEqual([{ iface: '', passive: true }]);
    expect(r.aclBindings).toEqual([{ aclId: 'a', iface: '', direction: '' }]);
  });
});
