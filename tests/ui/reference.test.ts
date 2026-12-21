import { cleanup, fireEvent, render } from '@testing-library/svelte';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App.svelte';
import { expandPortSpec } from '../../src/catalog/ports';
import type { Project } from '../../src/model/types';
import { parseProjectFile, serializeProject } from '../../src/persistence/file';
import { renderedSections } from '../../src/ui/devices';
import { focusSetting, SETTINGS } from '../../src/ui/setting-index';
import { app, closeProject, openProject, projectSnapshot, selectDevice } from '../../src/ui/state.svelte';
import { openTab, panel } from './tab';

/** Fichier au format de Koala 1.1.0, avant la refonte : 3560 plein, routeur complet, 2960. */
const FILE = readFileSync(join(__dirname, 'fixtures', 'projet-1.1.0.json'), 'utf8');
function load(text: string): Project {
  const r = parseProjectFile(text);
  if (!r.ok) throw new Error(r.error);
  return r.project;
}
const save = () => serializeProject(projectSnapshot()!, { includePasswords: true });
/** Un fichier d'avant la 1.10 ne dit pas la version qui l'a écrit. */
const content = (text: string) => ({ ...JSON.parse(text), koalaVersion: undefined });

// Deux tests parcourent tout un gros projet : plus longs quand la machine est chargée.
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  cleanup();
  closeProject();
  localStorage.clear();
});

describe('projet enregistré avant la refonte', () => {
  it('parcourir toutes les catégories et tous les ports ne change rien au fichier', async () => {
    openProject(load(FILE));
    render(App);
    const before = save();
    expect(content(before)).toEqual(content(FILE));
    for (const d of app.project!.devices) {
      selectDevice(d.id);
      await tick();
      for (const key of renderedSections(d, app.project!)) await openTab(key);
      for (const port of document.querySelectorAll('[data-port]')) await fireEvent.click(port);
    }
    expect(save()).toBe(before);
  });

  it('une modification est enregistrée, et elle seule, puis relue à l’identique', async () => {
    openProject(load(FILE));
    selectDevice('sw');
    render(App);
    await fireEvent.click(document.querySelector('[data-port="Fa0/3"]')!);
    await fireEvent.click([...panel().querySelectorAll('[role="radiogroup"] .chip')].find((c) => /^\s*80/.test(c.textContent!))!.querySelector('input')!);
    // Les lignes d'accès sont regroupées par VLAN : comparées port par port.
    const byPort = (text: string) => {
      const p = content(text);
      const ports = p.devices[0].access.flatMap((a: { ports: string; vlanId: number }) => expandPortSpec(a.ports)!.map((x) => [x, a.vlanId]));
      p.devices[0].access = Object.fromEntries(ports);
      return p;
    };
    const expected = byPort(FILE);
    expected.devices[0].access['Fa0/3'] = 80;
    expect(byPort(save())).toEqual(expected);
    expect(serializeProject(load(save()), { includePasswords: true })).toBe(save());
  });
});

it('chaque réglage de la recherche existe bien dans sa catégorie, et y reçoit le focus', async () => {
  openProject(load(FILE));
  render(App);
  const missing = new Set(Object.entries(SETTINGS).flatMap(([key, list]) => list.map(([label]) => `${key} : ${label}`)));
  for (const d of app.project!.devices) {
    d.security.ssh.enabled = !d.security.ssh.enabled; // mot de passe VTY : seulement sans SSH
    for (let pass = 0; pass < 2; pass++) {
      selectDevice(d.id);
      await tick();
      for (const key of renderedSections(d, app.project!)) {
        await openTab(key);
        for (const [label] of SETTINGS[key]) if (focusSetting(panel(), label)) missing.delete(`${key} : ${label}`);
      }
      d.security.ssh.enabled = !d.security.ssh.enabled;
    }
  }
  expect([...missing]).toEqual([]);
});

it('la recherche place le focus sur le champ lui-même, pas sur le premier de la catégorie', async () => {
  openProject(load(FILE));
  render(App);
  for (const [id, key, label, field] of [['sw', 'trunks', 'VLAN natif', /^VLAN natif/], ['sw', 'trunks', 'Équipement relié', /^Équipement relié/],
    ['sw', 'mgmt', 'Passerelle par défaut', /^Passerelle/], ['sw', 'dhcp', 'Adresses exclues', /exclusion 1 du pool 1/], ['r', 'interfaces', 'NAT', /^Rôle NAT/]] as const) {
    selectDevice(id);
    await tick();
    await openTab(key);
    focusSetting(panel(), label);
    const el = document.activeElement as HTMLInputElement;
    if (el.type === 'radio') expect(el.checked, label).toBe(true);
    expect([el.getAttribute('aria-label'), el.closest('[aria-label]')?.getAttribute('aria-label'), el.labels?.[0]?.textContent].join('|'), label).toMatch(new RegExp(field.source.replace('^', '(^|\\|)')));
  }
});

it('la recherche ne place jamais le focus sur un bouton qui supprime', async () => {
  openProject(load(FILE));
  render(App);
  for (const d of app.project!.devices) {
    selectDevice(d.id);
    await tick();
    for (const key of renderedSections(d, app.project!)) {
      await openTab(key);
      for (const [label] of SETTINGS[key]) {
        focusSetting(panel(), label);
        const el = document.activeElement!;
        expect(`${label} → ${el.getAttribute('aria-label') ?? el.textContent}`).not.toMatch(/→ (Supprimer|Retirer)/);
      }
    }
  }
});
