import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audit } from '../../../src/model/memo';
import { toasts } from '../../../src/ui/motion/toasts.svelte';
import { answerConfirm } from '../../../src/ui/confirm.svelte';
import { strandOf } from '../../../src/ui/fibres';
import { redo, undo } from '../../../src/ui/history.svelte';
import { schemaSvg } from '../../../src/ui/schema/export-image';
import { GRID, NODE, places } from '../../../src/ui/schema/layout';
import { add, arrange, clearAnalysis, removeDevices, removeSelection, confirmDraft, cutWire, enter, link, placed, schema, select, setZone, startLink, sync } from '../../../src/ui/schema/schema.svelte';
import { wiresOf } from '../../../src/ui/schema/wires';
import { addDevice, app, closeProject, openProject, removeDevice } from '../../../src/ui/state.svelte';
import { validProject } from '../../validation/helpers';

const at = (id: string) => schema.nodes.find((n) => n.id === id)!.position;
const pos = (id: string) => ({ ...app.project!.devices.find((d) => d.id === id)!.pos });

beforeEach(() => {
  localStorage.clear();
  // Déplacements immédiats : seule l'arrivée compte ici.
  document.documentElement.style.setProperty('--motion-travel', '0ms');
  openProject(validProject());
  flushSync();
  enter();
});
afterEach(() => {
  clearAnalysis();
  closeProject();
  flushSync();
});

describe('le tableau suit le projet', () => {
  it('un nœud par équipement, un câble par lien', () => {
    expect(schema.nodes.map((n) => n.id)).toEqual(app.project!.devices.map((d) => d.id));
    expect(schema.edges).toHaveLength(wiresOf(app.project!).length);
  });

  it('équipement supprimé ailleurs : il quitte le tableau, avec ses câbles', () => {
    const id = app.project!.devices[1].id;
    removeDevice(id);
    sync();
    expect(schema.nodes.some((n) => n.id === id)).toBe(false);
    expect(schema.edges.some((e) => e.source === id || e.target === id)).toBe(false);
  });

  it('un nouvel équipement trouve une place libre sans déplacer les autres', () => {
    const a = schema.nodes[0].id;
    const before = new Map(schema.nodes.map((n) => [n.id, { ...n.position }]));
    add('switch', at(a));
    for (const [id, p] of before) expect(at(id)).toEqual(p);
    const fresh = schema.nodes.at(-1)!;
    for (const p of before.values()) expect(Math.abs(p.x - fresh.position.x) >= NODE.w || Math.abs(p.y - fresh.position.y) >= NODE.h).toBe(true);
  });
});

describe('déplacer, annuler, rétablir', () => {
  const move = (id: string, x: number, y: number) => {
    schema.nodes = schema.nodes.map((n) => (n.id === id ? { ...n, position: { x, y } } : n));
    placed([id]);
  };
  it('la place est enregistrée sur la grille, puis suit Annuler et Rétablir', () => {
    const { id } = schema.nodes[0];
    const start = { ...at(id) };
    move(id, 503, 298);
    expect(pos(id)).toEqual({ x: 500, y: 300 });
    expect(at(id)).toEqual({ x: 500, y: 300 });
    undo();
    sync();
    expect(at(id)).toEqual(start);
    redo();
    sync();
    expect(at(id)).toEqual({ x: 500, y: 300 });
  });

  it('taille d’un équipement en multiples de deux cases, coin et centre sur la même grille', () => {
    expect([NODE.w % (2 * GRID), NODE.h % (2 * GRID)]).toEqual([0, 0]);
  });

  it('« Organiser » s’annule d’un coup', () => {
    move(schema.nodes[0].id, 900, 900);
    move(schema.nodes[1].id, -900, 900);
    const before = schema.nodes.map((n) => ({ ...n.position }));
    arrange();
    expect(schema.nodes.map((n) => n.position)).not.toEqual(before);
    undo();
    sync();
    expect(schema.nodes.map((n) => n.position)).toEqual(before);
  });
});

describe('câbles et zones', () => {
  it('relier, couper, annuler', () => {
    const n = schema.edges.length;
    add('switch');
    const id = schema.nodes.at(-1)!.id;
    const sw = app.project!.devices.find((d) => d.kind === 'switch' && d.id !== id)!;
    expect(link(id, sw.id, { from: 'Gi0/1', to: 'Gi0/2' })).toBeNull();
    confirmDraft();
    expect(schema.edges).toHaveLength(n + 1);
    cutWire(schema.wires.find((w) => w.a.id === id || w.b.id === id)!.id);
    expect(schema.edges).toHaveLength(n);
    undo();
    sync();
    expect(schema.edges).toHaveLength(n + 1);
  });

  it('refus : la raison, et rien ne change', () => {
    const [a] = app.project!.devices;
    const before = JSON.stringify(app.project);
    expect(link(a.id, a.id)).toBeTruthy();
    expect(JSON.stringify(app.project)).toBe(before);
  });

  it('la dernière zone vide disparaît', () => {
    const { id } = schema.nodes[0];
    setZone([id], { name: 'Étage 1' });
    expect(app.project!.zones).toHaveLength(1);
    setZone([id], null);
    expect(app.project!.zones ?? []).toHaveLength(0);
  });
});

describe('équipement disparu pendant un geste', () => {
  it('annuler son ajout abandonne le câble et le menu qui partaient de lui', () => {
    add('switch');
    const { id } = schema.nodes.at(-1)!;
    startLink(id);
    schema.menu = { x: 0, y: 0, at: { x: 0, y: 0 }, from: id };
    undo();
    sync();
    expect(schema.linkFrom).toBeNull();
    expect(schema.menu).toBeNull();
  });
  it('fin de déplacement d’un équipement déjà retiré : rien ne casse', () => {
    expect(() => placed(['parti'])).not.toThrow();
  });
  it('« Retour » après la suppression du seul équipement d’une zone : la zone revient avec lui', async () => {
    const id = app.project!.devices[0].id;
    setZone([id], { name: 'Salle' });
    const zones = JSON.parse(JSON.stringify(app.project!.zones));
    const done = removeDevices([id]);
    answerConfirm(true);
    await done;
    expect(app.project!.devices.some((d) => d.id === id)).toBe(false);
    toasts.list[0].undo!();
    expect(app.project!.zones).toEqual(zones);
    expect(app.project!.devices.find((d) => d.id === id)!.zone).toBe(zones![0].id);
  });
  it('annuler depuis le message, navigateur plein : le câble reste supprimé, et c’est dit', () => {
    const n = schema.edges.length;
    cutWire(schema.wires[0].id);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('plein'); });
    toasts.list[0].undo!();
    spy.mockRestore();
    expect(schema.edges).toHaveLength(n - 1);
    expect(toasts.list[0].text).toContain('elle est annulée');
  });
});

describe('mise en avant', () => {
  it('équipement choisi : ses câbles et ses voisins ; isolé : le réseau reste lisible', () => {
    const w = schema.wires[0];
    select([w.a.id]);
    expect(schema.lit!.wires.has(w.id)).toBe(true);
    expect(schema.lit!.devices.has(w.b.id)).toBe(true);
    add('switch');
    expect(schema.lit).toBeNull();
  });
});

describe('image exportée', () => {
  const draw = () => {
    const p = app.project!;
    const wires = wiresOf(p);
    return schemaSvg(p, wires, places(p, wires, new Map()), (c) => c, (s, size) => s.length * size * 0.55);
  };
  it('nom de 100 000 caractères : coupé vite, avec « … »', () => {
    app.project!.devices[0].hostname = 'A'.repeat(100000);
    const t = performance.now();
    const { svg } = draw();
    expect(performance.now() - t).toBeLessThan(500);
    expect(svg).toMatch(/A{5,40}…/);
  });
  it('tous les équipements et les couleurs des VLAN y sont', () => {
    const { svg } = draw();
    for (const d of app.project!.devices) expect(svg).toContain(d.hostname);
    expect(svg).toContain(strandOf(app.project!.vlans, schema.wires.find((w) => w.kind === 'trunk')!.vlans.at(-1)!));
  });
  it('un nom ne peut rien injecter dans l’image', () => {
    app.project!.devices[0].hostname = '<a b="&">';
    const doc = new DOMParser().parseFromString(draw().svg, 'image/svg+xml');
    expect(doc.querySelector('parsererror, a')).toBeNull();
    expect(doc.documentElement.textContent).toContain('<a b="&">');
  });
  it('nom long : deux lignes, coupées après un tiret', () => {
    app.project!.devices[0].hostname = 'SW-ETAGE-2-SALLE-204';
    const doc = new DOMParser().parseFromString(draw().svg, 'image/svg+xml');
    const lines = [...doc.querySelectorAll('text')].map((t) => t.textContent!);
    const i = lines.findIndex((l) => l.startsWith('SW-ETAGE'));
    expect(lines[i].endsWith('-')).toBe(true);
    expect(lines[i] + lines[i + 1]).toBe('SW-ETAGE-2-SALLE-204');
  });
});

describe('relecture : 500 équipements au plus', () => {
  it('le 501e est refusé, et c’est dit', () => {
    audit.hit = undefined; // 500 machines : tout refaire à chaque lecture prendrait trop de temps.
    const p = app.project!;
    while (p.devices.length < 500) p.devices.push({ ...JSON.parse(JSON.stringify(p.devices[0])), id: `x${p.devices.length}` });
    add('switch');
    expect(p.devices).toHaveLength(500);
    expect(toasts.list[0].text).toContain('500 équipements au plus');
  });
});

describe('relecture : supprimer ce qui est choisi', () => {
  /** Trois switchs de plus, reliés en chaîne au premier : des câbles qui ne touchent pas l'équipement supprimé. */
  function more() {
    const ids = ['switch', 'switch', 'switch'].map((k) => addDevice(k as 'switch')!);
    flushSync();
    sync();
    for (let i = 0; i < 2; i++) {
      link(ids[i], ids[i + 1], { from: 'Gi0/1', to: 'Gi0/2' });
      confirmDraft();
    }
    flushSync();
    sync();
    return ids;
  }
  it('plusieurs câbles : un seul message, une seule étape à annuler', () => {
    more();
    const n = schema.wires.length;
    select([], schema.wires.slice(0, 2).map((w) => w.id));
    removeSelection();
    expect(schema.wires).toHaveLength(n - 2);
    expect(toasts.list[0].text).toBe('2 câbles supprimés');
    undo();
    sync();
    expect(schema.wires).toHaveLength(n);
  });
  it('équipements et câbles choisis ensemble : tous partent, en une étape', async () => {
    const ids = more();
    const lone = schema.wires.find((w) => w.a.id === ids[1] || w.b.id === ids[1])!;
    const keep = app.project!.devices.find((d) => !ids.includes(d.id) && !schema.wires.some((w) => (w.a.id === d.id || w.b.id === d.id)))
      ?? app.project!.devices.find((d) => !ids.includes(d.id))!;
    select([keep.id], [lone.id]);
    const done = removeSelection();
    answerConfirm(true);
    await done;
    await Promise.resolve();
    sync();
    expect(app.project!.devices.some((d) => d.id === keep.id)).toBe(false);
    expect(schema.wireById.has(lone.id)).toBe(false);
    undo();
    sync();
    expect(app.project!.devices.some((d) => d.id === keep.id)).toBe(true);
    expect(schema.wireById.has(lone.id)).toBe(true);
  });
});

describe('relecture : lecteurs d’écran', () => {
  it('la même phrase deux fois de suite est relue', () => {
    schema.said = 'Câble abandonné.';
    const first = schema.said;
    schema.said = 'Câble abandonné.';
    expect(schema.said).not.toBe(first);
    expect(schema.said.replace('\u200b', '')).toBe('Câble abandonné.');
  });
});

describe('relecture : image sans équipement placé', () => {
  it('donne des dimensions finies', () => {
    const p = validProject();
    const out = schemaSvg(p, [], new Map(), (c) => c, (s, size) => s.length * size * 0.55);
    expect(Number.isFinite(out.width) && Number.isFinite(out.height)).toBe(true);
    expect(out.svg).not.toContain('Infinity');
  });
});
