import { describe, expect, it } from 'vitest';
import { newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { Project, RouterDevice, SwitchDevice } from '../../src/model/types';
import { facePorts, moveRoas, portAlerts, portMode, setPortMode, setPortVlan, type PortMode, type Stash } from '../../src/ui/ports';
import { app, openProject, portMemory, removeVlanUsages } from '../../src/ui/state.svelte';
import { validateProject } from '../../src/validation';

/** Modification des ports depuis la façade : les lignes du projet gardent le format des fichiers existants. */
function project(model = '3560-24PS'): { p: Project; sw: SwitchDevice; stash: Stash } {
  const p = newProject('TP', 'project');
  p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24' }, { id: 20, name: 'Profs', network: '192.168.20.0/24' });
  const sw = newSwitch(model) as SwitchDevice;
  sw.vlanIds = [10, 20];
  sw.access = [{ ports: 'Fa0/1-10', vlanId: 10 }];
  sw.trunks = [{ iface: 'gi0/1', allowedVlans: [10], nativeVlan: 99, link: { deviceId: 'x', iface: 'Gi0/0' } }];
  p.devices.push(sw);
  return { p, sw, stash: new Map() };
}
const access = (sw: SwitchDevice) => sw.access.map((a) => `${a.ports}=${a.vlanId}`);

describe('VLAN de plusieurs ports', () => {
  it('découpe la plage autour des ports changés', () => {
    const { sw } = project();
    setPortVlan(sw, ['Fa0/5', 'Fa0/6'], 20);
    expect(access(sw)).toEqual(['Fa0/1-4=10', 'Fa0/7-10=10', 'Fa0/5-6=20']);
  });
  it('regroupe les ports voisins du même VLAN, sans toucher aux lignes illisibles ou hors du modèle', () => {
    const { sw } = project();
    sw.access.push({ ports: 'n’importe quoi', vlanId: 10 }, { ports: 'Fa0/40', vlanId: 10 });
    setPortVlan(sw, ['Fa0/12', 'Fa0/11'], 10);
    expect(access(sw)).toEqual(['Fa0/1-12=10', 'n’importe quoi=10', 'Fa0/40=10']);
  });
  it('remettre le VLAN déjà choisi ne change rien', () => {
    const { sw } = project();
    sw.access = [{ ports: 'Fa0/1', vlanId: 10 }, { ports: 'Fa0/2', vlanId: 10 }];
    setPortVlan(sw, ['Fa0/1'], 10);
    expect(access(sw)).toEqual(['Fa0/1=10', 'Fa0/2=10']);
  });
  it('un port présent dans deux lignes n’en garde qu’une', () => {
    const { sw } = project();
    sw.access.push({ ports: 'Fa0/10-11', vlanId: 20 });
    setPortVlan(sw, ['Fa0/10'], 20);
    expect(access(sw)).toEqual(['Fa0/1-9=10', 'Fa0/10-11=20']);
  });
});

describe('usage d’un port', () => {
  it('lit l’usage comme le générateur : le port routé passe avant le trunk et l’accès', () => {
    const { sw } = project();
    expect(['Fa0/1', 'Gi0/1', 'Gi0/2'].map((x) => portMode(sw, x))).toEqual(['access', 'trunk', 'free']);
    sw.l3 = newSwitchL3();
    sw.l3.routedPorts.push({ iface: 'Fa0/1', ip: '', description: '' });
    expect(portMode(sw, 'Fa0/1')).toBe('routed');
    sw.model = '2960-24TT'; // partie L3 gardée mais ignorée
    expect(portMode(sw, 'Fa0/1')).toBe('access');
  });
  it('passe plusieurs ports en trunk, et les retire des ports d’accès', () => {
    const { p, sw, stash } = project();
    setPortMode(p, sw, ['Fa0/1', 'Fa0/2'], 'trunk', stash);
    expect(access(sw)).toEqual(['Fa0/3-10=10']);
    expect(sw.trunks.slice(1)).toEqual([
      { iface: 'Fa0/1', allowedVlans: [10, 20], nativeVlan: 1 }, { iface: 'Fa0/2', allowedVlans: [10, 20], nativeVlan: 1 },
    ]);
    // Deux trunks, deux listes de VLAN : cocher l'un ne coche pas l'autre.
    expect(sw.trunks[1].allowedVlans).not.toBe(sw.trunks[2].allowedVlans);
  });
  it('revenir à l’usage précédent retrouve ses réglages', () => {
    const { p, sw, stash } = project();
    const trunk = structuredClone(sw.trunks[0]);
    setPortMode(p, sw, ['Gi0/1'], 'access', stash);
    expect(sw.trunks).toEqual([]);
    expect(access(sw)).toEqual(['Fa0/1-10=10', 'Gi0/1=10']);
    setPortVlan(sw, ['Gi0/1'], 20);
    setPortMode(p, sw, ['Gi0/1'], 'trunk', stash);
    expect(sw.trunks).toEqual([trunk]);
    setPortMode(p, sw, ['Gi0/1'], 'access', stash);
    expect(access(sw)).toContain('Gi0/1=20');
  });
  it('l’usage déjà choisi garde la ligne telle quelle', () => {
    const { p, sw, stash } = project();
    const row = sw.trunks[0];
    setPortMode(p, sw, ['Gi0/1', 'Gi0/2'], 'trunk', stash);
    expect(sw.trunks[0]).toBe(row);
    expect(sw.trunks).toHaveLength(2);
  });
  it('port routé puis libre', () => {
    const { p, sw, stash } = project();
    setPortMode(p, sw, ['Gi0/1'], 'routed', stash);
    expect(sw.l3!.routedPorts).toEqual([{ iface: 'Gi0/1', ip: '', description: '' }]);
    setPortMode(p, sw, ['Gi0/1', 'Fa0/1'], 'free', stash);
    expect([sw.l3, sw.trunks, access(sw)]).toEqual([undefined, [], ['Fa0/2-10=10']]);
  });
});

describe('interfaces d’un routeur', () => {
  function router() {
    const p = newProject('TP', 'project');
    const r = newRouter('2911') as RouterDevice;
    r.interfaces = [{ iface: 'Gi0/0', ip: '10.0.0.1/30', description: 'FAI', nat: 'outside' }];
    p.devices.push(r);
    return { p, r, stash: new Map() as Stash };
  }
  it('adresse IP, router-on-a-stick, libre : l’usage suit les données', () => {
    const { p, r, stash } = router();
    expect([portMode(r, 'Gi0/0'), portMode(r, 'Gi0/1')]).toEqual(['routed', 'free']);
    setPortMode(p, r, ['Gi0/1'], 'trunk', stash);
    expect(r.roas).toEqual({ iface: 'Gi0/1', vlanIds: [], helperAddress: '' });
    r.roas!.vlanIds.push(10);
    // Un seul router-on-a-stick par routeur : il change de port avec ses VLAN.
    setPortMode(p, r, ['Gi0/2'], 'trunk', stash);
    expect(r.roas).toMatchObject({ iface: 'Gi0/2', vlanIds: [10] });
    // Simple essai sur Gi0/2 : il retourne d'où il vient. « Libre » sur son propre port le retire, la mémoire le garde.
    setPortMode(p, r, ['Gi0/2'], 'free', stash);
    expect(r.roas).toMatchObject({ iface: 'Gi0/1', vlanIds: [10] });
    setPortMode(p, r, ['Gi0/1'], 'free', stash);
    expect('roas' in r).toBe(false);
    setPortMode(p, r, ['Gi0/2'], 'trunk', stash);
    expect(r.roas).toMatchObject({ iface: 'Gi0/2', vlanIds: [10] });
  });
  it('la façade dit l’adresse, les sous-interfaces et les interfaces éteintes', () => {
    const { p, r } = router();
    r.roas = { iface: 'Gi0/1', vlanIds: [10, 20], helperAddress: '' };
    expect(facePorts(p, r)).toEqual([
      { name: 'Gi0/0', kind: 'routed', mark: '10.0.0.1/30', said: 'adresse 10.0.0.1/30, NAT outside' },
      { name: 'Gi0/1', kind: 'trunk', mark: '2 VLANs', said: 'router-on-a-stick, 2 VLANs' },
      { name: 'Gi0/2', kind: 'free', mark: 'éteint', said: 'non configuré, éteint' },
    ]);
  });
});

describe('façade d’un switch', () => {
  it('chaque port porte son état en texte', () => {
    const { p, sw } = project();
    const face = new Map(facePorts(p, sw).map((x) => [x.name, x]));
    expect(face.size).toBe(26);
    expect(face.get('Fa0/1')).toEqual({ name: 'Fa0/1', kind: 'access', mark: '10', said: 'VLAN 10 Admin', vlan: 10 });
    expect(face.get('Gi0/1')).toMatchObject({ kind: 'trunk', mark: 'T' });
    expect(face.get('Gi0/2')).toMatchObject({ kind: 'free', mark: '', said: 'non configuré' });
    sw.parkUnused = { vlanId: 999, name: 'X' };
    expect(facePorts(p, sw).at(-1)).toMatchObject({ kind: 'park', mark: '×', said: 'inutilisé, éteint' });
  });
  it('repère les ports dont un réglage est en erreur', () => {
    const { p, sw } = project();
    sw.access = [{ ports: 'Fa0/1-2', vlanId: 77 }];
    const found = portAlerts(sw, validateProject(p));
    expect(found.get('Fa0/1')).toBe('error');
    expect(found.get('Fa0/2')).toBe('error');
    expect(found.has('Fa0/3')).toBe(false);
  });
});

describe('port à deux usages, et mémoire des usages quittés', () => {
  it('sortir d’un usage double garde les réglages de l’usage choisi', () => {
    const a = project();
    a.sw.l3 = { ...newSwitchL3(), routedPorts: [{ iface: 'Gi0/1', ip: '10.0.0.1/30', description: '' }] };
    setPortMode(a.p, a.sw, ['Gi0/1'], 'trunk', a.stash);
    expect(a.sw.trunks).toMatchObject([{ iface: 'gi0/1', allowedVlans: [10], nativeVlan: 99 }]);
    expect(a.sw.l3.routedPorts).toEqual([]);

    const b = project();
    b.sw.access = [{ ports: 'Fa0/1', vlanId: 20 }];
    b.sw.trunks = [{ iface: 'Fa0/1', allowedVlans: [], nativeVlan: 1 }];
    setPortMode(b.p, b.sw, ['Fa0/1'], 'access', b.stash);
    expect(access(b.sw)).toEqual(['Fa0/1=20']);
    expect(b.sw.trunks).toEqual([]);

    const r = newRouter('2911') as RouterDevice;
    r.roas = { iface: 'Gi0/0', vlanIds: [10], helperAddress: '' };
    r.interfaces = [{ iface: 'Gi0/0', ip: '10.0.0.1/30', description: 'vers R2' }];
    setPortMode(b.p, r, ['Gi0/0'], 'routed', new Map());
    expect(r.interfaces).toEqual([{ iface: 'Gi0/0', ip: '10.0.0.1/30', description: 'vers R2' }]);
    expect(r.roas).toBeUndefined();
  });

  it('la mémoire est une copie : elle ne suit pas la ligne partie sur un autre port', () => {
    const { p, sw, stash } = project();
    setPortMode(p, sw, ['Gi0/1'], 'free', stash);
    setPortMode(p, sw, ['Gi0/1'], 'trunk', stash);
    sw.trunks[0].iface = 'Gi0/2';
    sw.trunks[0].allowedVlans.push(20);
    setPortMode(p, sw, ['Gi0/1'], 'trunk', stash);
    expect(sw.trunks.map((t) => [t.iface, t.allowedVlans])).toEqual([['Gi0/2', [10, 20]], ['gi0/1', [10]]]);

    const r = newRouter('2911') as RouterDevice;
    r.roas = { iface: 'Gi0/0', vlanIds: [10], helperAddress: '' };
    for (const [port, mode] of [['Gi0/0', 'free'], ['Gi0/0', 'trunk'], ['Gi0/1', 'trunk'], ['Gi0/1', 'free'], ['Gi0/0', 'trunk']] as const) setPortMode(p, r, [port], mode, stash);
    expect(r.roas).toEqual({ iface: 'Gi0/0', vlanIds: [10], helperAddress: '' });
  });
});

it('un routeur n’a qu’un router-on-a-stick : sa mémoire le suit d’un port à l’autre', () => {
  const p = newProject('TP', 'project');
  const r = newRouter('2911') as RouterDevice;
  const stash: Stash = new Map();
  r.roas = { iface: 'Gi0/0', vlanIds: [10], helperAddress: '10.0.0.9' };
  for (const [port, mode] of [['Gi0/0', 'free'], ['Gi0/0', 'trunk'], ['Gi0/1', 'trunk']] as const) setPortMode(p, r, [port], mode, stash);
  r.roas!.vlanIds.push(20);
  for (const [port, mode] of [['Gi0/1', 'free'], ['Gi0/0', 'trunk']] as const) setPortMode(p, r, [port], mode, stash);
  expect(r.roas).toEqual({ iface: 'Gi0/0', vlanIds: [10, 20], helperAddress: '10.0.0.9' });
});

describe('router-on-a-stick essayé sur un autre port, puis quitté', () => {
  const run = (steps: (readonly [string, PortMode])[], setup?: (r: RouterDevice) => void) => {
    const r = newRouter('2911') as RouterDevice;
    r.roas = { iface: 'Gi0/0', vlanIds: [10], helperAddress: '' };
    r.rip = { networks: [], passive: [{ iface: 'Gi0/0.10' }] } as unknown as RouterDevice['rip'];
    setup?.(r);
    const stash: Stash = new Map();
    for (const [port, mode] of steps) setPortMode(newProject('TP', 'project'), r, [port], mode, stash);
    return r;
  };

  it.each(['free', 'routed'] as const)('il revient sur son port d’origine (%s), choix RIP compris', (mode) => {
    const r = run([['Gi0/1', 'trunk'], ['Gi0/1', mode]]);
    expect(r.roas).toEqual({ iface: 'Gi0/0', vlanIds: [10], helperAddress: '' });
    expect(r.rip!.passive.map((x) => x.iface)).toEqual(['Gi0/0.10']);
    expect(portMode(r, 'Gi0/1')).toBe(mode);
  });

  it('essayé sur plusieurs ports : il revient sur celui du départ, où « Libre » le retire', () => {
    const there = [['Gi0/1', 'trunk'], ['Gi0/2', 'trunk']] as const;
    expect(run([...there, ['Gi0/2', 'free']]).roas?.iface).toBe('Gi0/0');
    expect(run([...there, ['Gi0/2', 'free'], ['Gi0/0', 'free']]).roas).toBeUndefined();
    expect(run([...there, ['Gi0/0', 'trunk'], ['Gi0/0', 'free']]).roas).toBeUndefined();
  });

  it('retiré puis recréé ailleurs que par la façade : l’ancien départ est oublié', () => {
    const p = newProject('TP', 'project');
    const r = run([]);
    const stash: Stash = new Map();
    setPortMode(p, r, ['Gi0/1'], 'trunk', stash);
    r.roas = { iface: 'Gi0/1', vlanIds: [], helperAddress: '' };
    setPortMode(p, r, ['Gi0/1'], 'free', stash);
    expect(r.roas).toBeUndefined();
  });

  it('remis à la main sur son port, puis « Libre » : il est bien retiré, pas renvoyé ailleurs', () => {
    expect(run([['Gi0/1', 'trunk'], ['Gi0/0', 'trunk'], ['Gi0/0', 'free']]).roas).toBeUndefined();
  });

  it('port d’origine pris entre-temps, ou absent du nouveau modèle : il est retiré', () => {
    expect(run([['Gi0/1', 'trunk'], ['Gi0/0', 'routed'], ['Gi0/1', 'free']]).roas).toBeUndefined();
    expect(run([['Gi0/1', 'trunk'], ['Gi0/1', 'free']], (r) => { r.roas!.iface = 'Gi0/0/9'; }).roas).toBeUndefined();
  });
});

it.each([['directement', false], ['en passant par « Libre »', true]])('déplacer le router-on-a-stick %s garde ses choix RIP et ses ACL', (_, freed) => {
  const p = newProject('TP', 'project');
  const r = newRouter('2911') as RouterDevice;
  const stash: Stash = new Map();
  r.roas = { iface: 'Gi0/0', vlanIds: [10], helperAddress: '' };
  r.rip = { excluded: [], passive: [{ iface: 'gi0/0.10', passive: false }, { iface: 'Gi0/2', passive: true }], defaultOriginate: false };
  r.aclBindings = [{ aclId: 'a', iface: 'Gi0/0.10', direction: 'in' }, { aclId: 'b', iface: 'Gi0/0', direction: 'in' }];
  if (freed) setPortMode(p, r, ['Gi0/0'], 'free', stash);
  setPortMode(p, r, ['Gi0/1'], 'trunk', stash);
  expect(r.roas).toEqual({ iface: 'Gi0/1', vlanIds: [10], helperAddress: '' });
  // Le port lui-même et les autres interfaces ne sont pas concernés.
  expect(r.rip.passive.map((x) => x.iface)).toEqual(['Gi0/1.10', 'Gi0/2']);
  expect(r.aclBindings.map((b) => b.iface)).toEqual(['Gi0/1.10', 'Gi0/0']);
});

it('un vieux choix RIP resté sur le port d’arrivée ne l’emporte pas', () => {
  const r = newRouter('2911') as RouterDevice;
  r.roas = { iface: 'Gi0/1', vlanIds: [10, 20], helperAddress: '' };
  r.rip = { excluded: [], passive: [{ iface: 'Gi0/0.10', passive: false }, { iface: 'Gi0/1.20', passive: false }], defaultOriginate: false };
  moveRoas(r, 'Gi0/0');
  expect(r.rip.passive).toEqual([{ iface: 'Gi0/0.20', passive: false }]);
  moveRoas(r, 'Gi0/0');
  expect(r.rip.passive).toEqual([{ iface: 'Gi0/0.20', passive: false }]);
});

it('supprimer un VLAN retire aussi les choix RIP et les ACL de son interface', () => {
  const p = newProject('TP', 'project');
  const r = newRouter('2911') as RouterDevice;
  const s = newSwitch('3560-24PS') as SwitchDevice;
  p.devices.push(r, s);
  r.roas = { iface: 'Gi0/0', vlanIds: [10, 110], helperAddress: '' };
  r.rip = { excluded: [], passive: ['Gi0/0.10', 'Gi0/0.110', 'Gi0/1'].map((iface) => ({ iface, passive: false })), defaultOriginate: false };
  r.aclBindings = [{ aclId: 'a', iface: 'Gi0/0.10', direction: 'in' }, { aclId: 'a', iface: 'Gi0/0.110', direction: 'in' }];
  s.l3 = { ...newSwitchL3(), rip: { excluded: [], passive: ['Vlan10', 'Vlan110'].map((iface) => ({ iface, passive: false })), defaultOriginate: false } };
  removeVlanUsages(p, 10);
  expect(r.rip.passive.map((x) => x.iface)).toEqual(['Gi0/0.110', 'Gi0/1']);
  expect(r.aclBindings.map((b) => b.iface)).toEqual(['Gi0/0.110']);
  expect(s.l3.rip!.passive.map((x) => x.iface)).toEqual(['Vlan110']);
});

describe('ACL appliquées à un port qui n’a plus d’adresse', () => {
  const acl = (id: string) => ({ id, type: 'standard', naming: 'numbered', ref: '10', rules: [] }) as unknown as NonNullable<SwitchDevice['acls']>[number];
  const bind = (iface: string, aclId = 'a') => ({ aclId, iface, direction: 'in' as const });

  it.each(['free', 'access', 'trunk'] as const)('port routé passé en %s : ses ACL partent, celles des autres restent', (mode) => {
    const { p, sw, stash } = project();
    sw.l3 = { ...newSwitchL3(), routedPorts: [{ iface: 'fa0/20', ip: '10.0.0.1/30', description: '' }, { iface: 'Fa0/2', ip: '', description: '' }] };
    sw.acls = [acl('a')];
    sw.aclBindings = [bind('Fa0/20'), bind('Fa0/2'), bind('Vlan10')];
    setPortMode(p, sw, ['Fa0/20'], mode, stash);
    expect(sw.aclBindings).toEqual([bind('Fa0/2'), bind('Vlan10')]);
    // Retour en arrière : elles reviennent avec l'adresse.
    setPortMode(p, sw, ['Fa0/20'], 'routed', stash);
    expect(sw.aclBindings).toEqual([bind('Fa0/2'), bind('Vlan10'), bind('Fa0/20')]);
  });

  it('interface d’un routeur : de même ; une ACL supprimée entre-temps ne revient pas', () => {
    const r = newRouter('2911') as RouterDevice;
    const stash: Stash = new Map();
    const p = newProject('TP', 'project');
    r.interfaces = [{ iface: 'Gi0/0', ip: '10.0.0.1/30', description: '' }];
    r.acls = [acl('a'), acl('b')];
    r.aclBindings = [bind('Gi0/0', 'a'), bind('Gi0/0', 'b')];
    setPortMode(p, r, ['Gi0/0'], 'free', stash);
    expect('aclBindings' in r).toBe(false);
    r.acls.shift();
    setPortMode(p, r, ['Gi0/0'], 'routed', stash);
    expect(r.aclBindings).toEqual([bind('Gi0/0', 'b')]);
  });

  it('remise à la main entre-temps : pas rendue en double', () => {
    const { p, sw, stash } = project();
    sw.l3 = { ...newSwitchL3(), routedPorts: [{ iface: 'Fa0/20', ip: '10.0.0.1/30', description: '' }] };
    sw.acls = [acl('a')];
    sw.aclBindings = [bind('Fa0/20')];
    setPortMode(p, sw, ['Fa0/20'], 'free', stash);
    sw.aclBindings = [bind('fa0/20')];
    setPortMode(p, sw, ['Fa0/20'], 'routed', stash);
    expect(sw.aclBindings).toEqual([bind('fa0/20')]);
  });

  it('2960 : les ACL gardées pour un éventuel retour en 3560 ne bougent pas', () => {
    const { p, sw, stash } = project('2960-24TT');
    sw.l3 = { ...newSwitchL3(), routedPorts: [{ iface: 'Fa0/5', ip: '10.0.0.1/30', description: '' }] };
    sw.aclBindings = [bind('Fa0/5')];
    setPortMode(p, sw, ['Fa0/5'], 'trunk', stash);
    expect(sw.aclBindings).toEqual([bind('Fa0/5')]);
  });
});

describe('partie de niveau 3 créée par un essai', () => {
  it('« Routé » puis « Libre » : le routage IP ne reste pas allumé', () => {
    const { p, sw, stash } = project();
    setPortMode(p, sw, ['Fa0/1', 'Fa0/2'], 'routed', stash);
    expect(sw.l3?.ipRouting).toBe(true);
    setPortMode(p, sw, ['Fa0/1'], 'free', stash);
    expect(sw.l3?.routedPorts).toHaveLength(1);
    setPortMode(p, sw, ['Fa0/2'], 'free', stash);
    expect(sw.l3).toBeUndefined();
  });
  it('dans le projet ouvert : retirée en quittant « Routé », pas en réglant un autre port', () => {
    openProject(project().p);
    const open = app.project!;
    const sw = open.devices[0] as SwitchDevice;
    setPortMode(open, sw, ['Fa0/1'], 'routed', portMemory);
    setPortMode(open, sw, ['Fa0/1'], 'free', portMemory);
    expect(sw.l3).toBeUndefined();
    setPortMode(open, sw, ['Fa0/1'], 'routed', portMemory);
    // Ligne retirée depuis « Routage IP », où le routage reste coché.
    sw.l3!.routedPorts.splice(0, 1);
    setPortMode(open, sw, ['Fa0/15'], 'access', portMemory);
    expect(sw.l3?.ipRouting).toBe(true);
  });
  it('gardée si elle existait avant', () => {
    const { p, sw, stash } = project();
    sw.l3 = newSwitchL3();
    setPortMode(p, sw, ['Fa0/1'], 'routed', stash);
    setPortMode(p, sw, ['Fa0/1'], 'free', stash);
    expect(sw.l3).toEqual(newSwitchL3());
  });
  it('gardée si elle a servi depuis', () => {
    const { p, sw, stash } = project();
    setPortMode(p, sw, ['Fa0/1'], 'routed', stash);
    sw.l3!.defaultRoute = '10.0.0.1';
    setPortMode(p, sw, ['Fa0/1'], 'free', stash);
    expect(sw.l3?.defaultRoute).toBe('10.0.0.1');
  });
});
