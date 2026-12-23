import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newHost, newProject } from '../../src/model/factories';
import type { Host } from '../../src/model/types';
import { loadDraft } from '../../src/persistence/draft';
import { act, redo, undo, undoLabel } from '../../src/ui/history.svelte';
import { convertModel } from '../../src/ui/ports';
import { app, closeProject, confirmReplace, openProject, removeDevice, saveNow } from '../../src/ui/state.svelte';
import { confirmation } from '../../src/ui/confirm.svelte';
import { validProject } from '../validation/helpers';

const host = (id: string, iface: string): Host => ({ ...newHost('pc'), id, name: id.toUpperCase(), link: { deviceId: 'sw1', iface } });
const hosts = () => JSON.parse(JSON.stringify(app.project!.hosts ?? null));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  openProject({ ...validProject(), hosts: [host('h1', 'Fa0/1'), host('h2', 'Fa0/2')] });
  flushSync();
});
afterEach(() => {
  closeProject();
  vi.useRealTimers();
});

describe('machines : annuler et rétablir', () => {
  it('ajout, modification et suppression reviennent, sans rien mélanger', () => {
    const start = hosts();
    act('Ajout de H3', () => void app.project!.hosts!.push(host('h3', 'Fa0/3')));
    act('Adresse', () => Object.assign(app.project!.hosts![0], { dhcp: false, ip: '192.168.10.50' }));
    act('Tout retirer', () => void delete app.project!.hosts);
    const end = hosts();
    undo(); undo(); undo();
    expect(hosts()).toEqual(start);
    redo(); redo(); redo();
    expect(hosts()).toEqual(end);
    undo();
    expect(hosts()[0].ip).toBe('192.168.10.50');
  });

  it('modification depuis un panneau : l’étape porte le nom de la machine', () => {
    app.project!.hosts![1].name = 'PC-ACCUEIL';
    flushSync();
    expect(undoLabel()).toBe('Modification de PC-ACCUEIL');
  });
});

describe('machines : nom des étapes', () => {
  it('suppression d’un switch juste après la modification de sa seule machine : deux étapes', () => {
    app.project!.hosts!.pop();
    app.project!.devices.pop();
    flushSync();
    app.project!.hosts![0].name = 'PC-ACCUEIL';
    flushSync();
    removeDevice('sw1');
    flushSync();
    expect(undoLabel()).toBe('Suppression de SW1');
    undo();
    expect(hosts()[0].name).toBe('PC-ACCUEIL');
    expect(app.project!.devices).toHaveLength(1);
  });

  it.each([
    ['Modification de 2 machines', () => { for (const h of app.project!.hosts!) h.dns = '1.1.1.1'; }],
    ['Ajout de 2 machines', () => void app.project!.hosts!.push(host('h3', 'Fa0/3'), host('h4', 'Fa0/4'))],
    ['Suppression de 2 machines', () => void (app.project!.hosts = [])],
    ['Modification de 2 éléments', () => { app.project!.hosts![0].dns = '1.1.1.1'; app.project!.devices[0].hostname = 'X'; }],
  ])('%s', (text, change) => {
    change();
    flushSync();
    expect(undoLabel()).toBe(text);
  });
});

describe('machines : équipement supprimé ou changé', () => {
  it('switch supprimé : ses machines restent, débranchées ; annuler les rebranche', () => {
    const start = hosts();
    const back = removeDevice('sw1');
    expect(hosts().map((h: Host) => h.link)).toEqual([undefined, undefined]);
    // Rebranchée ailleurs entre-temps : elle y reste.
    app.project!.hosts![1].link = { deviceId: 'r1', iface: 'Gi0/2' };
    back();
    expect(hosts()[0]).toEqual(start[0]);
    expect(hosts()[1].link).toEqual({ deviceId: 'r1', iface: 'Gi0/2' });
  });

  it('changement de modèle : la machine garde sa position sur la façade', () => {
    const p = app.project!;
    convertModel(p, p.devices[0], '3650-24PS', new Map());
    expect(hosts().map((h: Host) => h.link!.iface)).toEqual(['Gi1/0/1', 'Gi1/0/2']);
  });
});

it('projet fait seulement de machines : gardé en brouillon, et confirmé avant d’être remplacé', () => {
  openProject({ ...newProject('Salle', 'project'), hosts: [host('h1', '')] });
  flushSync();
  saveNow();
  expect(loadDraft()?.hosts).toHaveLength(1);
  void confirmReplace();
  expect(confirmation.current?.title).toContain('Salle');
});
