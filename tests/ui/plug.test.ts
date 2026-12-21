import { describe, expect, it } from 'vitest';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import type { Device, Project, RouterDevice, SwitchDevice } from '../../src/model/types';
import { completable, plug as plugTo, portsTo, replug, unplug } from '../../src/ui/plug';
import { followPort, newTrunk, setPortMode } from '../../src/ui/ports';
import { disconnect } from '../../src/ui/schema/link-edit';
import { wiresOf } from '../../src/ui/schema/wires';
import { validateProject } from '../../src/validation';

const sw = (id: string, vlanIds: number[] = [], model?: string): SwitchDevice => Object.assign(newSwitch(model), { id, hostname: id.toUpperCase(), vlanIds });
const rt = (id: string): RouterDevice => Object.assign(newRouter(), { id, hostname: id.toUpperCase() });
function project(...devices: Device[]): Project {
  const p = newProject('Test', 'project');
  p.vlans = [{ id: 10, name: 'A', network: '192.168.10.0/24', gateway: '192.168.10.254' }, { id: 20, name: 'B', network: '192.168.20.0/24', gateway: '192.168.20.254' }];
  p.devices = devices;
  return p;
}
/** Pour préparer un câble d'essai : port d'en face donné, ou le premier de la liste. L'application, elle, le demande toujours. */
const plug = (p: Project, d: Device, owner: Parameters<typeof plugTo>[2], b: Device, stash: Parameters<typeof plugTo>[4], to = portsTo(p, d, owner, b).list[0] ?? '') =>
  plugTo(p, d, owner, b, stash, to);
const linkCodes = (p: Project) => validateProject(p).map((a) => a.code).filter((c) => c.startsWith('link-'));

describe('brancher un câble depuis une ligne du formulaire', () => {
  it('trunk vers un switch neuf : écrit des deux côtés, mêmes VLAN et même natif, aucune alerte de lien', () => {
    const [a, b] = [sw('a', [10, 20]), sw('b')];
    const p = project(a, b);
    a.trunks.push({ ...newTrunk(a, 'Gi0/2'), nativeVlan: 20 });
    expect(plug(p, a, a.trunks[0], b, new Map())).toBeNull();
    expect(a.trunks[0].link).toEqual({ deviceId: 'b', iface: 'Gi0/1' });
    expect(b.trunks).toMatchObject([{ iface: 'Gi0/1', allowedVlans: [10, 20], nativeVlan: 20, link: { deviceId: 'a', iface: 'Gi0/2' } }]);
    expect(b.vlanIds).toEqual([10, 20]);
    expect(linkCodes(p)).toEqual([]);
  });

  it('trunk neuf en face : seulement les VLAN autorisés ici, sans alerte', () => {
    const [a, b] = [sw('a', [10, 20]), sw('b', [10, 20])];
    const p = project(a, b);
    a.trunks.push({ ...newTrunk(a, 'Gi0/1'), allowedVlans: [10] });
    plug(p, a, a.trunks[0], b, new Map());
    expect(b.trunks[0].allowedVlans).toEqual([10]);
    expect(validateProject(p).filter((x) => /trunk|link/.test(x.code))).toEqual([]);
  });

  it('trunk vers un routeur : router-on-a-stick avec les VLAN du trunk', () => {
    const [a, r] = [sw('a', [10, 20]), rt('r')];
    const p = project(a, r);
    a.trunks.push(newTrunk(a, 'Gi0/1'));
    plug(p, a, a.trunks[0], r, new Map());
    expect(r.roas).toMatchObject({ iface: 'Gi0/0', vlanIds: [10, 20], link: { deviceId: 'a', iface: 'Gi0/1' } });
    expect(linkCodes(p)).toEqual([]);
  });

  it('le port proposé est libre : jamais un port déjà relié', () => {
    const [a, b, c] = [sw('a', [10]), sw('b', [10]), sw('c', [10])];
    const p = project(a, b, c);
    a.trunks.push(newTrunk(a, 'Gi0/1'));
    c.trunks.push(newTrunk(c, 'Gi0/1'));
    plug(p, a, a.trunks[0], b, new Map());
    plug(p, c, c.trunks[0], b, new Map());
    expect(c.trunks[0].link!.iface).toBe('Gi0/2');
    expect(portsTo(p, c, c.trunks[0], b).list).not.toContain('Gi0/1');
  });

  it('refus : le message dit pourquoi et rien ne change', () => {
    const [a, b, r] = [sw('a', [10]), sw('b', [10]), rt('r')];
    const p = project(a, b, r);
    a.trunks.push(newTrunk(a, 'Gi0/1'));
    b.trunks.push(newTrunk(b, 'Gi0/1'), newTrunk(b, 'Gi0/2'));
    plug(p, a, a.trunks[0], r, new Map());
    const before = JSON.stringify(p);
    expect(plug(p, b, b.trunks[0], r, new Map())).toContain('R a déjà son router-on-a-stick');
    expect(JSON.stringify(p)).toBe(before);
  });

  it('changer d’équipement : l’ancien n’est plus cité, ses réglages restent', () => {
    const [a, b, c] = [sw('a', [10]), sw('b', [10]), sw('c', [10])];
    const p = project(a, b, c);
    a.trunks.push(newTrunk(a, 'Gi0/1'));
    plug(p, a, a.trunks[0], b, new Map());
    plug(p, a, a.trunks[0], c, new Map());
    expect(b.trunks).toHaveLength(1);
    expect('link' in b.trunks[0]).toBe(false);
    expect(wiresOf(p)).toMatchObject([{ a: { id: 'a' }, b: { id: 'c' }, oneSided: false }]);
  });

  it('changer le port d’en face : son réglage suit ; « rien » débranche les deux bouts', () => {
    const [a, r] = [sw('a', [10]), rt('r')];
    const p = project(a, r);
    a.trunks.push(newTrunk(a, 'Gi0/1'));
    plug(p, a, a.trunks[0], r, new Map());
    expect(replug(p, a, a.trunks[0], 'Gi0/2', new Map())).toBeNull();
    expect(r.roas).toMatchObject({ iface: 'Gi0/2', link: { deviceId: 'a' } });
    expect(linkCodes(p)).toEqual([]);
    const back = unplug(p, a, a.trunks[0]);
    expect(wiresOf(p)).toEqual([]);
    expect(r.roas!.vlanIds).toEqual([10]);
    back();
    expect(wiresOf(p)).toMatchObject([{ oneSided: false }]);
  });

  it('interface de routeur vers un switch : port d’accès en face, sans alerte de lien', () => {
    const [a, r] = [sw('a', [10]), rt('r')];
    const p = project(a, r);
    r.interfaces.push({ iface: 'Gi0/1', ip: '192.168.10.254/24', description: '' });
    plug(p, r, r.interfaces[0], a, new Map());
    expect(a.access).toHaveLength(1);
    expect(linkCodes(p)).toEqual([]);
  });

  it('port routé d’un 3560 vers un 2960 : le 2960 reçoit un port d’accès, dans un de ses VLAN', () => {
    const [c, a] = [sw('c', [10], '3560-24PS'), sw('a', [10])];
    c.l3 = { ipRouting: true, svis: [], routedPorts: [{ iface: 'Gi0/1', ip: '10.0.0.1/30', description: '' }], staticRoutes: [], defaultRoute: '', dhcp: [] };
    const p = project(c, a);
    expect(plug(p, c, c.l3.routedPorts[0], a, new Map())).toBeNull();
    const { link } = c.l3.routedPorts[0];
    expect(link).toMatchObject({ deviceId: 'a' });
    expect(a.access).toEqual([{ ports: link!.iface, vlanId: 10 }]);
    expect(a.trunks).toEqual([]);
    expect(c.l3.routedPorts).toHaveLength(1);
  });

  it('compléter un câble décrit d’un seul côté', () => {
    const [a, r] = [sw('a', [10]), rt('r')];
    const p = project(a, r);
    a.trunks.push({ ...newTrunk(a, 'Gi0/1'), link: { deviceId: 'r', iface: 'Gi0/2' } });
    expect(plug(p, a, a.trunks[0], r, new Map(), 'Gi0/2')).toBeNull();
    expect(r.roas).toMatchObject({ iface: 'Gi0/2', vlanIds: [10], link: { deviceId: 'a', iface: 'Gi0/1' } });
  });

  it('la ligne change de port : l’autre bout suit', () => {
    const [a, r] = [sw('a', [10]), rt('r')];
    const p = project(a, r);
    a.trunks.push(newTrunk(a, 'Gi0/1'));
    plug(p, a, a.trunks[0], r, new Map());
    followPort(p, a, a.trunks[0], 'Gi0/2');
    a.trunks[0].iface = 'Gi0/2';
    expect(r.roas!.link).toEqual({ deviceId: 'a', iface: 'Gi0/2' });
    expect(linkCodes(p)).toEqual([]);
  });

  const l3 = () => {
    const c = sw('c', [10], '3560-24PS');
    c.l3 = { ipRouting: true, svis: [], routedPorts: [{ iface: 'Gi0/1', ip: '10.0.0.1/30', description: '' }], staticRoutes: [], defaultRoute: '', dhcp: [] };
    return c;
  };
  it('décrit de ce côté seulement : jamais un port déjà câblé, et rien à compléter en face', () => {
    const [c, a, b] = [l3(), sw('a', [10]), sw('b', [10])];
    const p = project(c, a, b);
    b.trunks.push(newTrunk(b, 'Gi0/1'));
    plug(p, b, b.trunks[0], a, new Map(), 'Fa0/1');
    const row = c.l3!.routedPorts[0];
    plug(p, c, row, a, new Map());
    expect(row.link!.iface).not.toBe('Fa0/1');
    expect(portsTo(p, c, row, a).list).not.toContain('Fa0/1');
    expect(portsTo(p, c, row, a).list).toContain(row.link!.iface);
    expect(completable(p, c, row)).toBe(false);
  });

  it('compléter : nom de port écrit autrement dans le fichier', () => {
    const [a, b] = [sw('a', [10]), sw('b', [10])];
    const p = project(a, b);
    a.trunks.push({ ...newTrunk(a, 'Gi0/1'), link: { deviceId: 'b', iface: 'gi0/2' } });
    expect(completable(p, a, a.trunks[0])).toBe(true);
    expect(plug(p, a, a.trunks[0], b, new Map(), 'gi0/2')).toBeNull();
    expect(a.trunks[0].link!.iface).toBe('Gi0/2');
    expect(linkCodes(p)).toEqual([]);
  });

  it('ligne en double : la retirer ne débranche pas la première', () => {
    const [a, b] = [sw('a', [10]), sw('b', [10])];
    const p = project(a, b);
    a.trunks.push(newTrunk(a, 'Gi0/1'));
    plug(p, a, a.trunks[0], b, new Map());
    a.trunks.push({ ...newTrunk(a, 'Gi0/1'), link: { ...a.trunks[0].link! } });
    unplug(p, a, a.trunks[1]);
    expect(a.trunks[0].link).toBeDefined();
    expect(b.trunks[0].link).toBeDefined();
    expect(a.trunks[1].link).toBeUndefined();
  });

  it('ligne encore sans port : choisir son port ne réécrit aucun lien d’en face', () => {
    const [a, b] = [sw('a', [10]), sw('b', [10])];
    const p = project(a, b);
    b.trunks.push({ ...newTrunk(b, 'Gi0/1'), link: { deviceId: 'a', iface: '' } });
    followPort(p, a, { iface: '' }, 'Gi0/2');
    expect(b.trunks[0].link!.iface).toBe('');
  });
});

describe('relecture : câbles depuis le formulaire', () => {
  it('interface de routeur avec une adresse vers un switch de niveau 3 : port routé en face, pas un port d’accès', () => {
    const [r, c] = [rt('r'), sw('c', [10], '3560-24PS')];
    const p = project(r, c);
    r.interfaces.push({ iface: 'Gi0/1', ip: '10.0.0.1/30', description: '' });
    plug(p, r, r.interfaces[0], c, new Map());
    expect(c.access).toEqual([]);
    expect(c.l3?.routedPorts).toHaveLength(1);
    expect(wiresOf(p)[0].kind).toBe('routed');
  });

  it('câble coupé pendant que le port était mis de côté : il ne revient pas avec le port', () => {
    const [a, b] = [sw('a', [10]), sw('b', [10])];
    const p = project(a, b);
    const stash = new Map();
    a.trunks.push(newTrunk(a, 'Gi0/1'));
    plug(p, a, a.trunks[0], b, stash);
    setPortMode(p, a, ['Gi0/1'], 'free', stash);
    disconnect(p, wiresOf(p)[0]);
    setPortMode(p, a, ['Gi0/1'], 'trunk', stash);
    expect(wiresOf(p)).toEqual([]);
    expect(a.trunks[0].link).toBeUndefined();
  });
});

describe('relecture : changer le port d’en face', () => {
  it('refuse un port déjà pris, sans rien changer', () => {
    const [a, b, c] = [sw('a', [10]), sw('b', [10]), sw('c', [10])];
    const p = project(a, b, c);
    a.trunks.push(newTrunk(a, 'Gi0/1'));
    b.trunks.push(newTrunk(b, 'Gi0/2'));
    expect(plug(p, b, b.trunks[0], c, new Map())).toBeNull();
    expect(plug(p, a, a.trunks[0], b, new Map())).toBeNull();
    const before = JSON.stringify(p);
    expect(replug(p, a, a.trunks[0], 'Gi0/2', new Map())).toMatch(/sert déjà/);
    expect(JSON.stringify(p)).toBe(before);
  });
});
