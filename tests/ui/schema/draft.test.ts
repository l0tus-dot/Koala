import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Project } from '../../../src/model/types';
import { undo } from '../../../src/ui/history.svelte';
import { commit, portChoices, type Draft } from '../../../src/ui/schema/draft';
import { definePort, disconnect } from '../../../src/ui/schema/link-edit';
import { add, cancelDraft, confirmDraft, cutWire, draftMissing, draftReady, editWire, enter, link, pickKind, pickPort, schema, setView, startLink, sync, type View } from '../../../src/ui/schema/schema.svelte';
import { wiresOf } from '../../../src/ui/schema/wires';
import { addDevice, app, closeProject, openProject, saveNow } from '../../../src/ui/state.svelte';
import { validateProject } from '../../../src/validation';
import { r1, sw1, validProject } from '../../validation/helpers';

const text = () => JSON.stringify(app.project);
const stored = () => JSON.stringify(Object.entries({ ...localStorage }).sort());
const choices = (side: 'a' | 'b', state: string) => schema.draftView![side].filter((c) => c.state === state).map((c) => c.port);

/** Projet d'essai (SW1 Gi0/1 – R1 Gi0/0) et un switch neuf, sans câble ; tout est déjà enregistré. */
let sw2 = '';
function start(view: View) {
  localStorage.clear();
  document.documentElement.style.setProperty('--motion-travel', '0ms');
  openProject(validProject());
  flushSync();
  sw2 = addDevice('switch')!;
  flushSync();
  enter();
  setView(view);
  saveNow();
}
afterEach(() => {
  setView('net');
  closeProject();
  flushSync();
});

describe.each<View>(['net', 'ports'])('brouillon d’un câble, vue « %s »', (view) => {
  let before = '';
  let saved = '';
  beforeEach(() => {
    start(view);
    before = text();
    saved = stored();
  });
  const untouched = () => {
    saveNow();
    expect(text()).toBe(before);
    expect(stored()).toBe(saved);
    expect(schema.edges).toHaveLength(1);
  };

  it('deux équipements choisis : aucun port attribué, rien d’écrit, et l’on dit quoi choisir', () => {
    expect(link('sw1', sw2)).toBeNull();
    expect(schema.draft).toMatchObject({ a: { id: 'sw1', port: '' }, b: { id: sw2, port: '' } });
    expect(draftMissing()).toMatch(/^choisis le port de SW1 et celui de SW/);
    expect(draftReady()).toBe(false);
    confirmDraft();
    expect(schema.draft).not.toBeNull();
    untouched();
  });

  it('annuler, quitter la vue ou commencer autre chose : aucune trace', () => {
    for (const leave of [cancelDraft, () => setView(view === 'net' ? 'ports' : 'net'), () => startLink(sw2)]) {
      setView(view);
      link('sw1', sw2);
      pickPort('a', 'Fa0/22');
      pickPort('b', 'Fa0/3');
      leave();
      expect(schema.draft).toBeNull();
      expect(text()).toBe(before);
    }
    setView(view);
    untouched();
  });

  it('confirmer : enregistré sur ces ports, dans les deux vues et après réouverture, en une étape annulable', () => {
    link('sw1', sw2);
    expect(pickPort('a', 'Fa0/22')).toBeNull();
    expect(draftReady()).toBe(false);
    expect(pickPort('b', 'Fa0/3')).toBeNull();
    expect(draftReady()).toBe(true);
    expect(text()).toBe(before);
    expect(confirmDraft()).toBeNull();
    expect(schema.draft).toBeNull();
    const id = ['sw1 Fa0/22', `${sw2} Fa0/3`].sort().join(' ~ ');
    expect(schema.cables).toEqual([id]);
    for (const v of ['net', 'ports'] as const) {
      setView(v);
      expect(schema.edges.map((e) => e.id)).toContain(id);
    }
    const kept = Object.values({ ...localStorage }).filter((x) => x.includes('"devices"')).map((x) => JSON.parse(x)).map((x) => (x.project ?? x) as Project);
    expect(kept.some((p) => wiresOf(p).some((w) => w.id === id))).toBe(true);
    undo();
    sync();
    expect(schema.wires).toHaveLength(1);
  });

  it('câble existant modifié puis abandonné : intact ; confirmé : déplacé avec ses réglages', () => {
    const { id } = schema.wires[0];
    editWire(id);
    expect(schema.draft).toMatchObject({ a: { port: 'Gi0/1' }, b: { port: 'Gi0/0' }, wire: id });
    expect(draftReady()).toBe(false);
    pickPort('a', 'Gi0/2');
    expect(draftReady()).toBe(true);
    cancelDraft();
    untouched();
    editWire(id);
    pickPort('a', 'Gi0/2');
    confirmDraft();
    expect(schema.wires).toHaveLength(1);
    expect(sw1(app.project!).trunks).toMatchObject([{ iface: 'Gi0/2', allowedVlans: [10, 20], link: { deviceId: 'r1', iface: 'Gi0/0' } }]);
    expect(r1(app.project!).roas!.link).toEqual({ deviceId: 'sw1', iface: 'Gi0/2' });
  });

  it('port occupé : montré avec ce qu’il relie, et refusé', () => {
    link(sw2, 'sw1');
    expect(schema.draftView!.b.find((c) => c.port === 'Gi0/1')).toEqual({ port: 'Gi0/1', state: 'used', said: 'relié à R1 Gi0/0' });
    expect(choices('b', 'free')).toContain('Fa0/22');
    expect(choices('b', 'other')).toContain('Fa0/1');
    expect(pickPort('b', 'Gi0/1')).toBe('Gi0/1 de SW1 est déjà occupé : relié à R1 Gi0/0.');
    expect(schema.draft!.b.port).toBe('');
    untouched();
  });
});

describe('brouillon : autres cas', () => {
  beforeEach(() => start('net'));

  it('câble lâché dans le vide : l’équipement est posé, son câble reste à confirmer', () => {
    add('switch', { x: 900, y: 900 }, 'sw1');
    expect(schema.draft).toMatchObject({ a: { id: 'sw1', port: '' }, b: { port: '' } });
    expect(schema.edges).toHaveLength(1);
    cancelDraft();
  });
  it('port désigné sur le dessin : gardé, l’autre reste à choisir', () => {
    link('sw1', sw2, { from: 'Fa0/22' });
    expect(schema.draft).toMatchObject({ a: { port: 'Fa0/22' }, b: { port: '' } });
    pickPort('a', '');
    expect(schema.draft!.a.port).toBe('');
  });
  it('changer l’usage : aussi à confirmer', () => {
    // Un switch de niveau 3 et un routeur : trunk, accès ou routé.
    const sw = app.project!.devices.find((d) => d.id === sw2)!;
    sw.model = '3560-24PS';
    flushSync();
    sync();
    link(sw2, 'r1');
    pickPort('a', 'Fa0/3');
    pickPort('b', 'Gi0/2');
    pickKind('access');
    expect(schema.draftView!.kind).toBe('access');
    confirmDraft();
    const w = schema.wires.find((x) => x.a.id === sw2 || x.b.id === sw2)!;
    expect(w.kind).toBe('access');
    const before = text();
    editWire(w.id);
    pickKind('routed');
    expect(text()).toBe(before);
    confirmDraft();
    expect(schema.wires.find((x) => x.id === w.id)!.kind).toBe('routed');
  });
  it('câble ou équipement disparu entre-temps : le brouillon se ferme', () => {
    editWire(schema.wires[0].id);
    cutWire(schema.wires[0].id);
    expect(schema.draft).toBeNull();
  });
  it('navigateur plein : rien n’est gardé et le brouillon reste ouvert', () => {
    link('sw1', sw2, { from: 'Fa0/22', to: 'Fa0/3' });
    const before = text();
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('plein', 'QuotaExceededError'); });
    try {
      confirmDraft();
    } finally {
      full.mockRestore();
    }
    expect(text()).toBe(before);
    expect(schema.draft).toMatchObject({ a: { port: 'Fa0/22' }, b: { port: 'Fa0/3' } });
  });
});

describe('écriture du brouillon', () => {
  const draft = (over: Partial<Draft>): Draft => ({ a: { id: 'sw1', port: '' }, b: { id: 'r1', port: '' }, wire: null, want: null, ...over });

  it('sans les deux ports, ou sur un port pris : refus, rien d’autre n’est remplacé', () => {
    for (const [a, b] of [['Gi0/2', ''], ['', 'Gi0/2'], ['Gi0/1', 'Gi0/2'], ['Gi0/2', 'Gi0/0']]) {
      const p = validProject();
      expect(commit(p, draft({ a: { id: 'sw1', port: a }, b: { id: 'r1', port: b } }), new Map())).toBeNull();
      expect(wiresOf(p)).toHaveLength(1);
    }
  });
  it('les deux ports d’un câble changés d’un coup', () => {
    const p = validProject();
    const id = commit(p, draft({ a: { id: 'sw1', port: 'Gi0/2' }, b: { id: 'r1', port: 'Gi0/2' }, wire: wiresOf(p)[0].id }), new Map());
    expect(wiresOf(p)).toMatchObject([{ id, kind: 'trunk', vlans: [10, 20], a: { port: 'Gi0/2' }, b: { port: 'Gi0/2' }, oneSided: false }]);
    expect(validateProject(p).filter((x) => x.code.startsWith('link'))).toEqual([]);
  });
  it('usage et port changés ensemble', () => {
    const p = validProject();
    const id = commit(p, draft({ a: { id: 'sw1', port: 'Fa0/22' }, b: { id: 'r1', port: 'Gi0/2' }, wire: wiresOf(p)[0].id, want: 'access' }), new Map());
    expect(wiresOf(p)).toMatchObject([{ id, kind: 'access', a: { port: 'Fa0/22' }, b: { port: 'Gi0/2' } }]);
  });
  it('câble décrit d’un seul côté : confirmé tel quel, les deux bouts le décrivent', () => {
    const p = validProject();
    delete r1(p).roas!.link;
    const [w] = wiresOf(p);
    expect(w.oneSided).toBe(true);
    commit(p, draft({ a: { id: 'sw1', port: 'Gi0/1' }, b: { id: 'r1', port: 'Gi0/0' }, wire: w.id }), new Map());
    expect(wiresOf(p)).toMatchObject([{ id: w.id, oneSided: false }]);
  });
  it('deux ports absents des modèles : choisis tous les deux, le câble garde ses VLAN', () => {
    const p = validProject();
    sw1(p).trunks[0] = { ...sw1(p).trunks[0], iface: 'Gi9/1', link: { deviceId: 'r1', iface: 'Gi9/0' } };
    r1(p).roas = { ...r1(p).roas!, iface: 'Gi9/0', link: { deviceId: 'sw1', iface: 'Gi9/1' } };
    const id = commit(p, draft({ a: { id: 'sw1', port: 'Gi0/2' }, b: { id: 'r1', port: 'Gi0/2' }, wire: wiresOf(p)[0].id }), new Map());
    expect(wiresOf(p)).toMatchObject([{ id, kind: 'trunk', vlans: [10, 20], oneSided: false }]);
  });
  it('bout sans port connu : seulement les ports qui vont, puis les deux bouts s’accordent comme avant', () => {
    const make = () => {
      const p = validProject();
      disconnect(p, wiresOf(p)[0]);
      sw1(p).trunks[0].link = { deviceId: 'r1', iface: '' };
      return p;
    };
    const p = make();
    const w = wiresOf(p)[0];
    const d = draft({ a: { id: 'sw1', port: 'Gi0/1' }, wire: w.id });
    expect(portChoices(p, wiresOf(p), d, 'b').filter((c) => c.state === 'free' || c.state === 'ready').map((c) => c.port)).toEqual(['Gi0/0']);
    expect(commit(p, { ...d, b: { id: 'r1', port: 'Gi0/0' } }, new Map())).toBeTruthy();
    const q = make();
    definePort(q, w, 'b', 'Gi0/0', new Map());
    expect(p.devices).toEqual(q.devices);
  });
});
