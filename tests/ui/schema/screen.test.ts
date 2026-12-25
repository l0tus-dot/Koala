import { fireEvent, cleanup, screen } from '@testing-library/svelte';
import { flushSync, tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import example from '../../../docs/exemples/lycee-koala.json';
import { newProject } from '../../../src/model/factories';
import type { Project } from '../../../src/model/types';
import { parseProjectFile } from '../../../src/persistence/file';
import { schema, setView } from '../../../src/ui/schema/schema.svelte';
import { resetSettings } from '../../../src/ui/settings.svelte';
import { app, closeProject } from '../../../src/ui/state.svelte';
import { answerDialog } from '../dialog-helpers';
import { button, choose, drag, installBoard, jack, key, list, node, openBoard, panel, press, under, wait } from './board';

/** L'écran « Schéma » entier, manié comme par un utilisateur : R1 relié à SW1, SW1 relié à SW2. */
const lycee = (): Project => {
  const r = parseProjectFile(JSON.stringify(example));
  if (!r.ok) throw new Error(r.error);
  return r.project;
};
const board = () => document.querySelector<HTMLElement>('.schema')!;
const tools = () => document.querySelector('[aria-label="Outils du schéma"]')!;
const draft = () => document.querySelector<HTMLFormElement>('form.draft');
const title = () => document.getElementById('schema-panel-title')!.textContent;
const bubble = () => document.querySelector('.bubble')?.textContent ?? '';
const names = () => app.project!.devices.map((d) => d.hostname).sort();
const cable = (a: string, b: string) => schema.wires.find((w) => [w.a.id, w.b.id].every((id) => [a, b].includes(schema.byId.get(id)!.hostname)));

beforeEach(() => {
  installBoard();
  closeProject();
  resetSettings();
  localStorage.clear();
  setView('net');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('panneau du réseau', () => {
  it('compte ce qu’il y a, et une remarque mène à son équipement', async () => {
    await openBoard(lycee());
    expect(title()).toBe('Le réseau');
    expect(panel().textContent).toContain('3 équipements, 2 câbles');
    await press(button(/^SW1 : point de passage unique/, panel()));
    expect(schema.devices.map((id) => schema.byId.get(id)!.hostname)).toEqual(['SW1']);
  });

  it('un VLAN de la légende est mis en avant sur le dessin', async () => {
    await openBoard(lycee());
    await press(button(/20 Profs/, panel()));
    expect(list(/Mettre en avant/).selectedOptions[0].text).toContain('Profs');
  });

  it('réseau vide : poser un premier équipement', async () => {
    await openBoard(newProject('Vide', 'project'));
    expect(board().textContent).toContain('Ton réseau commence ici');
    await press(button('Poser un switch'));
    expect(app.project!.devices.map((d) => d.kind)).toEqual(['switch']);
    expect(board().textContent).not.toContain('Ton réseau commence ici');
  });
});

describe('panneau d’un équipement', () => {
  it('nom, câbles et fonctions ; un câble de la liste ouvre le sien', async () => {
    await openBoard(lycee());
    await press(node('SW1'));
    expect(title()).toBe('SW1');
    const name = panel().querySelector<HTMLInputElement>('input.w-name')!;
    await fireEvent.input(name, { target: { value: 'SW-Coeur' } });
    await tick();
    expect(title()).toBe('SW-Coeur');
    await press(button(/^Gi0\/2 vers SW2/, panel()));
    expect(title()).toBe('SW-Coeur – SW2');
  });

  it('une fonction ouvre le formulaire de l’équipement', async () => {
    await openBoard(lycee());
    await press(node('R1'));
    await press(button('NAT / PAT', panel()));
    expect([app.view, app.project!.devices.find((d) => d.id === app.selectedDeviceId)!.hostname]).toEqual(['device', 'R1']);
  });

  it('simuler sa panne : ce qui dépend de lui est coupé', async () => {
    await openBoard(lycee());
    await press(node('SW1'));
    await press(button('Simuler sa panne', panel()));
    expect(node('SW2').textContent).toContain('Coupé');
    expect(panel().textContent).toMatch(/coupé/);
  });

  it('chemin vers un autre équipement : chaque étape dans l’ordre', async () => {
    await openBoard(lycee());
    await press(node('R1'));
    await choose(list(/Chemin vers/, panel()), 'SW2');
    const text = panel().querySelector('.result')!.textContent!;
    expect(text.indexOf('R1')).toBeLessThan(text.indexOf('SW1'));
    expect(text.indexOf('SW1')).toBeLessThan(text.lastIndexOf('SW2'));
  });

  it('supprimer : confirmé, l’équipement et son câble partent', async () => {
    await openBoard(lycee());
    await press(node('SW2'));
    await press(button('Supprimer', panel()));
    if (document.querySelector('dialog[open]')) await answerDialog('Supprimer');
    await wait();
    expect(names()).toEqual(['R1', 'SW1']);
    expect(schema.wires).toHaveLength(1);
  });
});

describe('câble', () => {
  it('« Relier à » : les deux ports se choisissent, rien n’est enregistré avant « Confirmer »', async () => {
    await openBoard(lycee());
    await press(node('R1'));
    await choose(list(/Relier à/, panel()), 'SW2');
    expect(draft()!.textContent).toContain('Nouveau câble');
    expect(schema.wires).toHaveLength(2);
    expect((button('Confirmer', draft()!) as HTMLButtonElement).disabled).toBe(true);
    await choose(list(/Port de R1/, draft()!), /Gi0\/2/);
    await choose(list(/Port de SW2/, draft()!), /Gi0\/2/);
    expect(draft()!.textContent).toContain('Prêt à enregistrer.');
    await fireEvent.submit(draft()!);
    await wait();
    expect(draft()).toBeNull();
    const w = cable('R1', 'SW2')!;
    expect([w.a.port, w.b.port].every((p) => /0\/2$/.test(p))).toBe(true);
  });

  it('« Annuler » : le brouillon part, le réseau n’a pas bougé', async () => {
    await openBoard(lycee());
    const before = JSON.stringify(app.project);
    await press(node('R1'));
    await choose(list(/Relier à/, panel()), 'SW2');
    await choose(list(/Port de R1/, draft()!), /Gi0\/2/);
    await press(button('Annuler', draft()!));
    expect(draft()).toBeNull();
    expect(JSON.stringify(app.project)).toBe(before);
  });

  it('changer le port d’un câble existant, puis le débrancher', async () => {
    await openBoard(lycee());
    await press(document.querySelectorAll('.svelte-flow__edge')[0]);
    const [a, b] = title()!.split(' – ');
    await press(button(/^Changer les ports/, panel()));
    expect(draft()!.textContent).toContain('Modifier le câble');
    await choose(list(/Port de SW1/, draft()!), /Fa0\/2\b/);
    await fireEvent.submit(draft()!);
    await wait();
    expect([cable(a, b)!.a.port, cable(a, b)!.b.port].some((p) => /0\/2$/.test(p))).toBe(true);
    await press(button('Supprimer', panel()));
    if (document.querySelector('dialog[open]')) await answerDialog('Supprimer');
    await wait();
    expect(cable(a, b)).toBeUndefined();
    expect(names()).toEqual(['R1', 'SW1', 'SW2']);
  });

  it('Échap pendant un brouillon : il est abandonné', async () => {
    await openBoard(lycee());
    await press(node('R1'));
    await choose(list(/Relier à/, panel()), 'SW2');
    await key(document.body, 'Escape');
    expect(draft()).toBeNull();
  });
});

describe('zones', () => {
  it('créer, renommer, retrouver depuis le réseau, puis retirer', async () => {
    await openBoard(lycee());
    await press(node('SW2'));
    await choose(list(/^Zone/, panel()), 'Nouvelle zone…');
    await fireEvent.input(screen.getByLabelText('Nom de la zone'), { target: { value: 'Bâtiment A' } });
    await fireEvent.submit(panel().querySelector('form.new')!);
    await wait();
    expect(app.project!.zones!.map((z) => z.name)).toEqual(['Bâtiment A']);
    const name = [...panel().querySelectorAll('input')].find((i) => i.value === 'Bâtiment A')!;
    await fireEvent.change(name, { target: { value: 'Bâtiment B' } });
    expect(app.project!.zones![0].name).toBe('Bâtiment B');
    await press(node('R1'));
    await choose(list(/^Zone/, panel()), 'Bâtiment B');
    await press(board().querySelector('.svelte-flow__pane')!);
    await press(button(/^Bâtiment B/, panel()));
    expect(title()).toBe('Bâtiment B');
    expect(panel().textContent).toContain('2 équipements');
    await choose(list(/^Zone/, panel()), 'Aucune');
    expect(app.project!.devices.every((d) => !d.zone)).toBe(true);
  });

  it('« Renoncer » et Échap ne créent rien', async () => {
    await openBoard(lycee());
    await press(node('SW2'));
    await choose(list(/^Zone/, panel()), 'Nouvelle zone…');
    await press(button('Renoncer', panel()));
    await choose(list(/^Zone/, panel()), 'Nouvelle zone…');
    await key(screen.getByLabelText('Nom de la zone'), 'Escape');
    expect(panel().querySelector('form.new')).toBeNull();
    expect(app.project!.zones ?? []).toEqual([]);
  });
});

describe('outils', () => {
  it('chercher : le nombre de résultats, puis Entrée choisit le suivant', async () => {
    await openBoard(lycee());
    const box = screen.getByLabelText('Chercher un équipement ou une machine');
    await fireEvent.input(box, { target: { value: 'SW' } });
    await tick();
    expect(document.querySelector('.find')!.textContent).toContain('1 sur 2');
    await key(box, 'Enter');
    expect(document.querySelector('.find')!.textContent).toContain('2 sur 2');
    expect(schema.devices).toHaveLength(1);
    await fireEvent.input(box, { target: { value: 'introuvable' } });
    await tick();
    expect(document.querySelector('.find')!.textContent).toContain('Aucun résultat');
  });

  it('ajouter un routeur, puis organiser : chacun à sa place', async () => {
    await openBoard(lycee());
    await press(button(/^\+ ?Routeur/, tools()));
    expect(app.project!.devices.filter((d) => d.kind === 'router')).toHaveLength(2);
    await press(button('Organiser'));
    const at = app.project!.devices.map((d) => JSON.stringify(d.pos));
    expect(new Set(at).size).toBe(4);
  });

  it('image impossible : c’est dit', async () => {
    await openBoard(lycee());
    await press(button('Exporter l’image'));
    await wait(60);
    expect(document.body.textContent).toContain('Le navigateur n’a pas pu créer l’image');
  });
});

describe('clavier et souris', () => {
  it('L puis Entrée : tirer un câble d’un équipement à l’autre', async () => {
    await openBoard(lycee());
    node('R1').focus();
    await key(node('R1'), 'l');
    expect(board().dataset.linking).toBeDefined();
    node('SW2').focus();
    await key(node('SW2'), 'Enter');
    expect(draft()!.textContent).toMatch(/Port de R1.*Port de SW2/s);
  });

  it('Échap abandonne le câble', async () => {
    await openBoard(lycee());
    node('R1').focus();
    await key(node('R1'), 'L');
    await key(node('R1'), 'Escape');
    expect(schema.linkFrom).toBeNull();
    expect(schema.said).toBe('Câble abandonné.');
  });

  it('double-clic dans le vide : poser un équipement ; flèches et Échap dans le menu', async () => {
    await openBoard(lycee());
    const pane = board().querySelector('.svelte-flow__pane')!;
    await fireEvent.dblClick(pane, { clientX: 300, clientY: 200 });
    const menu = () => document.querySelector('[role="menu"]');
    const items = () => [...menu()!.querySelectorAll('button')];
    expect(document.activeElement).toBe(items()[0]);
    await key(menu()!, 'ArrowDown');
    expect(document.activeElement).toBe(items()[1]);
    await key(menu()!, 'Escape');
    expect(menu()).toBeNull();
    await fireEvent.dblClick(pane, { clientX: 300, clientY: 200 });
    await press(items()[1]);
    expect(app.project!.devices).toHaveLength(4);
  });

  it('un équipement glissé depuis la barre se pose sur le schéma', async () => {
    await openBoard(lycee());
    const held: Record<string, string> = {};
    const dataTransfer = { get types() { return Object.keys(held); }, getData: (t: string) => held[t], setData: (t: string, v: string) => { held[t] = v; } };
    const send = (el: Element, type: string) => {
      const e = Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }), { dataTransfer });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    };
    send(button(/^\+ ?Routeur/, tools()), 'dragstart');
    expect(send(board(), 'dragover')).toBe(true);
    send(board(), 'drop');
    expect(app.project!.devices.filter((d) => d.kind === 'router')).toHaveLength(2);
    expect(app.project!.devices).toHaveLength(4);
  });

  it('Suppr : l’équipement choisi part', async () => {
    await openBoard(lycee());
    await press(node('SW2'));
    node('SW2').focus();
    await key(node('SW2'), 'Delete');
    if (document.querySelector('dialog[open]')) await answerDialog('Supprimer');
    await wait();
    expect(names()).toEqual(['R1', 'SW1']);
  });
});

describe('vue « Ports »', () => {
  const ports = async () => {
    await openBoard(lycee());
    setView('ports');
    flushSync();
    await wait();
  };

  it('tirer un câble d’un port libre à un autre', async () => {
    await ports();
    await drag(jack('R1', 'Gi0/2'), jack('SW2', 'Gi0/2'), board());
    expect(draft()!.textContent).toContain('Prêt à enregistrer.');
    await fireEvent.submit(draft()!);
    await wait();
    expect(cable('R1', 'SW2')).toBeTruthy();
  });

  it('port déjà occupé : le câble est refusé et la raison est dite', async () => {
    await ports();
    const used = node('SW1').querySelector<HTMLElement>('[data-used]')!;
    await drag(used, jack('SW2', 'Gi0/2'), board());
    expect(bubble()).toContain('déjà occupé');
    expect(draft()).toBeNull();
  });

  it('clic sur un port occupé : son câble ; survol d’un port libre : il est dit libre', async () => {
    await ports();
    await press(node('SW1').querySelector('[data-used]')!);
    expect(title()).toMatch(/SW1/);
    expect(schema.cables).toHaveLength(1);
    const free = jack('SW2', 'Fa0/5');
    under(free);
    await fireEvent.pointerMove(free, { clientX: 30, clientY: 30 });
    await tick();
    expect(document.querySelector('.tip')!.textContent).toContain('SW2 port Fa0/5 : libre');
  });

  it('câble lâché dans le vide : l’équipement à relier se crée là', async () => {
    await ports();
    await drag(jack('R1', 'Gi0/2'), board().querySelector('.svelte-flow__pane'), board());
    expect(document.querySelector('[role="menu"]')!.getAttribute('aria-label')).toContain('Équipement à relier à R1');
    await press(document.querySelector('[role="menu"] button')!);
    expect(app.project!.devices).toHaveLength(4);
    expect(draft()).toBeTruthy();
  });
});

describe('plan à corriger', () => {
  it('deux VLAN de même numéro : le schéma s’ouvre, ce numéro est une fois dans le filtre', async () => {
    const p = lycee();
    p.vlans.push({ ...p.vlans[0], name: 'DOUBLON' });
    await openBoard(p);
    expect(node('R1')).toBeTruthy();
    expect(tools().querySelectorAll(`option[value="vlan:${p.vlans[0].id}"]`)).toHaveLength(1);
  });
});
