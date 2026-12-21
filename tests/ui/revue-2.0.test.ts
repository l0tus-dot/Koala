/** Défauts trouvés à la revue avant la 2.0. */
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import type { Device, Project, RouterDevice, SwitchDevice } from '../../src/model/types';
import { loadDraft, saveDraft } from '../../src/persistence/draft';
import { MAX_DEVICES, MAX_PORT_ROWS, parseProjectFile, serializeProject } from '../../src/persistence/file';
import { roomFor } from '../../src/ui/forms/helpers';
import { clearToasts, toasts } from '../../src/ui/motion/toasts.svelte';
import { followPort, setPortMode, type Stash } from '../../src/ui/ports';
import CablePanel from '../../src/ui/schema/CablePanel.svelte';
import { connectPorts, disconnect, linkOptions } from '../../src/ui/schema/link-edit';
import { cutWire, enter, schema, sync } from '../../src/ui/schema/schema.svelte';
import { redo, undo } from '../../src/ui/history.svelte';
import { endName, wiresOf } from '../../src/ui/schema/wires';
import { addDevice, app, closeProject, duplicateDevice, openProject, removeDevice } from '../../src/ui/state.svelte';
import { linksOf } from '../../src/validation/rules/links';
import { validateProject } from '../../src/validation';

const sw = (hostname: string, model = '2960-24TT'): SwitchDevice => {
  const d: SwitchDevice = { ...newSwitch(), id: hostname, hostname, model, vlanIds: [10, 20] };
  if (model.startsWith('3560')) d.l3 = { ipRouting: true, svis: [], routedPorts: [], staticRoutes: [], defaultRoute: '', dhcp: [] };
  return d;
};
const router = (hostname: string): RouterDevice => ({ ...newRouter(), id: hostname, hostname, model: '2911', interfaces: [] });
const net = (...devices: Device[]): Project => ({
  ...newProject('Revue', 'project'), devices,
  vlans: [10, 20].map((id) => ({ id, name: `V${id}`, network: `10.0.${id}.0/24`, gateway: `10.0.${id}.1` })),
});
const wire = (p: Project, a: string, x: string, b: string, y: string, kind: 'trunk' | 'access' | 'routed', stash: Stash = new Map()) => {
  const at = (id: string) => p.devices.find((d) => d.id === id)!;
  expect(connectPorts(p, at(a), x, at(b), y, stash, kind)).toBeTruthy();
};
const cables = (p: Project) => wiresOf(p).map((w) => [`${w.a.id} ${w.a.port}`, `${w.b.id} ${w.b.port}`].sort().join(' = ')).sort();
/** Bouts de câble qui servent plus d'une fois : aucun port réel n'en reçoit deux. */
const shared = (p: Project) => { const ends = cables(p).flatMap((c) => c.split(' = ')); return [...new Set(ends.filter((e, i) => ends.indexOf(e) !== i))]; };
const live = () => app.project!;

afterEach(() => { cleanup(); clearToasts(); if (app.project) closeProject(); flushSync(); });

describe('un port ne reçoit qu’un câble', () => {
  it('trunk passé par un port déjà pris : le câble de l’autre équipement ne bouge pas', () => {
    const p = net(sw('A'), sw('B'), sw('C'));
    wire(p, 'A', 'Gi0/1', 'B', 'Gi0/1', 'trunk');
    wire(p, 'A', 'Gi0/2', 'C', 'Gi0/1', 'trunk');
    const row = (p.devices[0] as SwitchDevice).trunks[0];
    for (const to of ['Gi0/2', 'Fa0/24']) { followPort(p, p.devices[0], row, to); row.iface = to; }
    expect(linksOf(p.devices[2])[0].link.iface).toBe('Gi0/2');
  });

  it('usage rendu à un port : son ancien câble ne revient pas sur une prise occupée depuis', () => {
    const stash: Stash = new Map();
    const p = net(router('R1'), router('R2'), sw('S'));
    wire(p, 'R1', 'Gi0/2', 'S', 'Fa0/3', 'access', stash);
    setPortMode(p, p.devices[0], ['Gi0/2'], 'free', stash);
    wire(p, 'R2', 'Gi0/0', 'S', 'Fa0/3', 'access', stash);
    setPortMode(p, p.devices[0], ['Gi0/2'], 'routed', stash);
    expect(shared(p)).toEqual([]);
  });

  describe('sur le schéma', () => {
    beforeEach(() => {
      localStorage.clear();
      document.documentElement.style.setProperty('--motion-travel', '0ms');
      const p = net(sw('A'), sw('B'), sw('C'));
      wire(p, 'A', 'Gi0/2', 'B', 'Gi0/1', 'trunk');
      openProject(p); flushSync(); enter();
    });
    const undoToast = () => toasts.list.at(-1)!.undo!();

    it('« Annuler » sans rien toucher entre-temps rend le câble', () => {
      const before = cables(live());
      cutWire(schema.wires[0].id); expect(cables(live())).toEqual([]);
      undoToast(); sync();
      expect(cables(live())).toEqual(before);
    });

    it('« Annuler » une coupure après avoir recâblé la prise ne crée pas un second câble', () => {
      cutWire(schema.wires[0].id);
      const undo = toasts.list.at(-1)!.undo!;
      wire(live(), 'A', 'Gi0/2', 'C', 'Gi0/1', 'trunk');
      undo();
      expect(shared(live())).toEqual([]);
    });

    it('équipement rendu après que sa prise d’en face a été recâblée : pas de second câble', () => {
      const back = removeDevice('B');
      wire(live(), 'A', 'Gi0/2', 'C', 'Gi0/1', 'trunk');
      back();
      expect(shared(live())).toEqual([]);
    });
  });
});

it('VLAN décoché dans le panneau du câble : ses ACL et son choix RIP partent avec sa sous-interface', async () => {
  localStorage.clear();
  const p = net(router('R'), sw('S'));
  wire(p, 'R', 'Gi0/0', 'S', 'Gi0/1', 'trunk');
  const r = p.devices[0] as RouterDevice;
  r.roas!.vlanIds = [10, 20]; (p.devices[1] as SwitchDevice).trunks[0].allowedVlans = [10, 20];
  r.acls = [{ id: 'acl', type: 'standard', naming: 'numbered', number: 10, name: '', rules: [] }];
  r.aclBindings = [{ aclId: 'acl', iface: 'Gi0/0.10', direction: 'in' }];
  openProject(p); flushSync(); enter();
  render(CablePanel, { id: schema.wires[0].id });
  await fireEvent.click(screen.getByRole('checkbox', { name: /10/ }));
  const now = live().devices[0] as RouterDevice;
  expect(now.roas!.vlanIds).toEqual([20]);
  expect(now.aclBindings ?? []).toEqual([]);
});

it('port routé d’un 3560 vers un port d’accès d’un 2960 : câble proposé, comme dans le formulaire', () => {
  const p = net(sw('L3', '3560-24PS'), sw('L2'));
  expect(linkOptions(p, p.devices[0], p.devices[1]).map((o) => o.kind)).toContain('access');
});

describe('ajouter et supprimer', () => {
  const start = () => { localStorage.clear(); const p = net(router('R'), sw('A'), sw('B')); wire(p, 'R', 'Gi0/0', 'A', 'Gi0/1', 'trunk'); wire(p, 'A', 'Gi0/2', 'B', 'Gi0/1', 'trunk'); openProject(p); flushSync(); };
  it.each(['R', 'A', 'B'])('supprimer %s ne laisse aucun lien vers lui, et « Annuler » rend tout', (id) => {
    start();
    const before = JSON.stringify(live());
    const back = removeDevice(id);
    expect(live().devices.flatMap(linksOf).some((l) => l.link.deviceId === id)).toBe(false);
    back();
    expect(JSON.stringify(live())).toBe(before);
  });
  it('un équipement recréé sous le même nom n’hérite d’aucun câble', () => {
    start(); removeDevice('B'); addDevice('switch'); flushSync();
    expect(cables(live())).toEqual(['A Gi0/1 = R Gi0/0']);
  });
});

it('500 équipements : « Annuler » une suppression ne dépasse pas la limite que Koala sait rouvrir', () => {
  localStorage.clear();
  openProject(net(...Array.from({ length: MAX_DEVICES }, (_, i) => sw(`S${i}`)))); flushSync();
  const back = removeDevice('S0');
  addDevice('switch'); flushSync();
  back(); flushSync();
  expect(live().devices.length).toBeLessThanOrEqual(MAX_DEVICES);
});

describe('corrections de la revue', () => {
  const codes = (p: Project) => validateProject(p).filter((a) => a.code.startsWith('link-')).map((a) => a.code);

  it('deux câbles sur un port d’accès ou de trunk : une seule alerte, qui nomme le port', () => {
    const p = net(router('R1'), router('R2'), sw('S'));
    wire(p, 'R1', 'Gi0/0', 'S', 'Fa0/3', 'access');
    expect(codes(p)).toEqual([]);
    (p.devices[1] as RouterDevice).interfaces.push({ iface: 'Gi0/0', ip: '', description: '', link: { deviceId: 'S', iface: 'fa0/3' } });
    expect(codes(p)).toEqual(['link-port-twice']);
    expect(validateProject(p).find((a) => a.code === 'link-port-twice')!.message).toContain('Fa0/3');
    const q = net(sw('A'), sw('B'), sw('C'));
    wire(q, 'A', 'Gi0/2', 'B', 'Gi0/1', 'trunk');
    (q.devices[2] as SwitchDevice).trunks.push({ ...(q.devices[1] as SwitchDevice).trunks[0], link: { deviceId: 'A', iface: 'Gi0/2' } });
    expect(codes(q)).toEqual(['link-port-twice']);
  });

  it('3560 vers 2960 en accès : port routé d’un côté, port d’accès de l’autre, sans alerte de câble', () => {
    for (const [a, b] of [['L3', 'L2'], ['L2', 'L3']]) {
      const p = net(sw(a, a === 'L3' ? '3560-24PS' : undefined), sw(b, b === 'L3' ? '3560-24PS' : undefined));
      wire(p, 'L3', 'Fa0/24', 'L2', 'Fa0/1', 'access');
      expect((p.devices.find((d) => d.id === 'L3') as SwitchDevice).l3!.routedPorts[0].link).toEqual({ deviceId: 'L2', iface: 'Fa0/1' });
      expect((p.devices.find((d) => d.id === 'L2') as SwitchDevice).access).toEqual([{ ports: 'Fa0/1', vlanId: 10 }]);
      expect(wiresOf(p)[0]).toMatchObject({ kind: 'access', vlans: [10], oneSided: false });
      expect(codes(p)).toEqual([]);
    }
  });
  it('deux 2960, ou deux 3560 : pas d’usage « Accès »', () => {
    for (const m of ['2960-24TT', '3560-24PS']) {
      const p = net(sw('A', m), sw('B', m));
      expect(linkOptions(p, p.devices[0], p.devices[1]).map((o) => o.kind)).not.toContain('access');
    }
  });

  it('câble décrit en face seulement : il suit la ligne seule sur son port, pas une ligne de passage', () => {
    const p = net(sw('A'), sw('B'));
    wire(p, 'A', 'Gi0/1', 'B', 'Gi0/1', 'trunk');
    const a = p.devices[0] as SwitchDevice;
    delete a.trunks[0].link;
    followPort(p, a, a.trunks[0], 'Gi0/2'); a.trunks[0].iface = 'Gi0/2';
    expect(linksOf(p.devices[1])[0].link.iface).toBe('Gi0/2');
    a.trunks.push({ iface: 'Gi0/2', allowedVlans: [], nativeVlan: 1 });
    followPort(p, a, a.trunks[1], 'Fa0/9');
    expect(linksOf(p.devices[1])[0].link.iface).toBe('Gi0/2');
  });

  it('VLAN natif qui passe sans être coché : montré coché, dit « natif », et on ne peut pas le retirer là', () => {
    localStorage.clear();
    const p = net(sw('A'), sw('B'));
    wire(p, 'A', 'Gi0/1', 'B', 'Gi0/1', 'trunk');
    for (const d of p.devices as SwitchDevice[]) Object.assign(d.trunks[0], { allowedVlans: [10], nativeVlan: 20 });
    openProject(p); flushSync(); enter();
    render(CablePanel, { id: schema.wires[0].id });
    const box = screen.getByRole<HTMLInputElement>('checkbox', { name: /20.*natif/ });
    expect([box.checked, box.disabled]).toEqual([true, true]);
  });

  it('VLAN recoché dans le panneau du câble : ACL et natif reviennent', async () => {
    localStorage.clear();
    const p = net(router('R'), sw('S'));
    wire(p, 'R', 'Gi0/0', 'S', 'Gi0/1', 'trunk');
    const r = p.devices[0] as RouterDevice;
    r.roas!.vlanIds = [10, 20]; (p.devices[1] as SwitchDevice).trunks[0].allowedVlans = [10, 20];
    r.acls = [{ id: 'acl', type: 'standard', naming: 'numbered', number: 10, name: '', rules: [] }];
    r.aclBindings = [{ aclId: 'acl', iface: 'Gi0/0.10', direction: 'in' }];
    openProject(p); flushSync(); enter();
    render(CablePanel, { id: schema.wires[0].id });
    const box = screen.getByRole('checkbox', { name: /10/ });
    await fireEvent.click(box); await fireEvent.click(box);
    expect((live().devices[0] as RouterDevice).aclBindings).toEqual([{ aclId: 'acl', iface: 'Gi0/0.10', direction: 'in' }]);
  });

  it('router-on-a-stick essayé sur un autre port : son câble le suit des deux bouts, et revient', () => {
    const stash: Stash = new Map();
    const p = net(router('R'), sw('S'));
    wire(p, 'R', 'Gi0/0', 'S', 'Gi0/1', 'trunk', stash);
    setPortMode(p, p.devices[0], ['Gi0/1'], 'trunk', stash);
    expect(cables(p)).toEqual(['R Gi0/1 = S Gi0/1']);
    setPortMode(p, p.devices[0], ['Gi0/1'], 'free', stash);
    expect(cables(p)).toEqual(['R Gi0/0 = S Gi0/1']);
    expect(codes(p)).toEqual([]);
  });

  it('ancien fichier sans port d’en face : le câble coupé revient, même si un autre est dans le même cas', () => {
    const p = net(router('R'), sw('S'));
    const r = p.devices[0] as RouterDevice;
    for (const iface of ['Gi0/0', 'Gi0/1']) r.interfaces.push({ iface, ip: '', description: '', link: { deviceId: 'S', iface: '' } });
    const back = disconnect(p, wiresOf(p)[0]);
    expect(r.interfaces[0].link).toBeUndefined();
    expect(back()).toBe(true);
    expect(r.interfaces[0].link).toEqual({ deviceId: 'S', iface: '' });
  });

  it('VLAN natifs différents aux deux bouts : aucun n’est dit « natif »', () => {
    localStorage.clear();
    const p = net(sw('A'), sw('B'));
    wire(p, 'A', 'Gi0/1', 'B', 'Gi0/1', 'trunk');
    (p.devices[0] as SwitchDevice).trunks[0].nativeVlan = 20;
    openProject(p); flushSync(); enter();
    render(CablePanel, { id: schema.wires[0].id });
    expect(screen.queryByRole('checkbox', { name: /natif/ })).toBeNull();
  });
});

describe('réunion avec la 1.10', () => {
  it('lignes sans port (ancien fichier) : câble à compléter, jamais une liaison où poser une adresse', () => {
    const p = net(router('R1'), router('R2'));
    for (const [i, to] of [[0, 'R2'], [1, 'R1']] as const) (p.devices[i] as RouterDevice).interfaces.push({ iface: '', ip: '', description: '', link: { deviceId: to, iface: '' } });
    const [w] = wiresOf(p);
    expect(w.kind).toBe('partial');
    expect(endName(p, w.a)).toBe('R1 (port à choisir)');
  });
  it('Dupliquer s’annule et se rétablit', () => {
    localStorage.clear();
    openProject(net(sw('A'))); flushSync();
    duplicateDevice('A'); flushSync();
    expect(live().devices).toHaveLength(2);
    undo(); flushSync();
    expect(live().devices.map((d) => d.id)).toEqual(['A']);
    redo(); flushSync();
    expect(live().devices).toHaveLength(2);
  });
});

describe('limites de lignes : jamais un projet que Koala ne rouvre pas', () => {
  it('« + » refusé au-delà de la limite, et c’est dit', () => {
    clearToasts();
    const rows = Array.from({ length: MAX_PORT_ROWS }, () => ({}));
    expect(roomFor(rows.slice(1))).toBe(true);
    expect(roomFor(rows)).toBe(false);
    expect(toasts.list[0].text).toContain(String(MAX_PORT_ROWS));
  });
  it('mon propre brouillon se rouvre même hors limites ; un fichier venu d’ailleurs non', () => {
    localStorage.clear();
    const p = net(sw('A'));
    (p.devices[0] as SwitchDevice).trunks = Array.from({ length: MAX_PORT_ROWS + 1 }, () => ({ iface: 'Gi0/1', allowedVlans: [], nativeVlan: 1 }));
    expect(saveDraft(p)).toBe(true);
    expect(loadDraft()?.devices[0]).toMatchObject({ trunks: { length: MAX_PORT_ROWS + 1 } });
    expect(parseProjectFile(serializeProject(p, { includePasswords: false })).ok).toBe(false);
  });
});

describe('limite de lignes depuis le schéma', () => {
  it('équipement déjà plein : changer l’usage d’un port n’ajoute pas de ligne, et c’est dit', () => {
    clearToasts();
    const p = net(sw('A'));
    const a = p.devices[0] as SwitchDevice;
    a.trunks = Array.from({ length: MAX_PORT_ROWS }, () => ({ iface: '', allowedVlans: [], nativeVlan: 1 }));
    setPortMode(p, a, ['Fa0/5'], 'trunk', new Map());
    expect(a.trunks).toHaveLength(MAX_PORT_ROWS);
    expect(toasts.list[0].text).toContain(String(MAX_PORT_ROWS));
  });
});
