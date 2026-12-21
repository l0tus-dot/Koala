import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { renderedSections, type SectionKey } from '../../src/ui/devices';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { DRAFT_KEY } from '../../src/persistence/draft';
import { newAcl } from '../../src/model/factories';
import type { Project, RouterDevice, SwitchDevice } from '../../src/model/types';
import { openTab, panel } from './tab';
import { labProject } from './fixtures/lab-project';
import { changedPaths } from './fixtures/diff';

/**
 * Effets de bord des formulaires : chaque bouton « + … » de chaque catégorie de chaque équipement ne modifie que
 * l'équipement affiché (le plan seulement pour un bouton de VLAN), ne touche ni aux autres équipements ni aux
 * données gardées par le navigateur (réglages, volets, préconfiguration…), et le « Retirer » qu'il fait apparaître
 * ramène le projet exactement à son état d'avant.
 */

/** Projet riche : 2960, routeur ROAS avec ACL et NAT, second routeur, 3560 routé ; RIP sur les trois L3. */
function richProject(): Project {
  const p = labProject();
  const r1 = p.devices[1] as RouterDevice;
  const acl = { ...newAcl('standard', []), id: 'acl1', number: 10 };
  acl.rules = [{ action: 'permit', protocol: 'ip', src: { kind: 'net', cidr: '192.168.10.0/24' }, dst: { kind: 'any' }, port: null, remark: '' }];
  r1.acls = [acl];
  r1.vtyAcl = 'acl1';
  r1.nat = { pat: true, aclNumber: 1, sources: ['192.168.10.0/24'], statics: [] };
  r1.interfaces[0].nat = 'outside';
  r1.roas!.natInside = true;
  (p.devices[0] as SwitchDevice).parkUnused = { vlanId: 99, name: 'Parking' };
  p.vlans.push({ id: 99, name: 'Parking', network: '' });
  return p;
}

const storageBut = (skip: string) => Object.fromEntries(Object.keys(localStorage).filter((k) => k !== skip).sort().map((k) => [k, localStorage.getItem(k)]));
const snapshot = () => JSON.parse(JSON.stringify(app.project));
const removeLabels = () => new Set([...panel().querySelectorAll('button')].map((b) => b.getAttribute('aria-label') ?? '').filter((l) => /^(Retirer|Supprimer)/.test(l)));

/** Confirme la fenêtre de l'application si elle s'ouvre (« Supprimer l'ACL … »). */
async function confirmIfAsked() {
  await tick();
  const dialog = document.querySelector<HTMLElement>('dialog[open], [role="dialog"]');
  if (!dialog) return;
  const yes = within(dialog).getAllByRole('button').find((b) => !/Garder|Annuler/.test(b.textContent ?? ''));
  await fireEvent.click(yes!);
  await tick();
}

beforeEach(() => {
  closeProject();
  localStorage.clear();
  localStorage.setItem('koala:preconfiguration', '1');
  localStorage.setItem('koala:reglages', JSON.stringify({ comments: false }));
  localStorage.setItem('koala:volets', JSON.stringify({ side: 240 }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const project = richProject();
const cases = project.devices.flatMap((d, i) => renderedSections(d, project).map((key) => [d.hostname, key, i] as [string, SectionKey, number]));

describe('chaque bouton « + » ne touche que son équipement, et « Retirer » ramène l’état d’avant', () => {
  it.each(cases)('%s, catégorie %s', async (_name, key, index) => {
    openProject(richProject());
    app.selectedDeviceId = app.project!.devices[index].id;
    render(App);
    await tick();
    await openTab(key);
    const adds = () => [...panel().querySelectorAll('button')].filter((b) => /^\+ /.test(b.textContent?.trim() ?? '') && !b.disabled);
    const labels = adds().map((b) => b.textContent!.trim());
    for (const label of labels) {
      const before = snapshot();
      const kept = storageBut(DRAFT_KEY);
      const removes = removeLabels();
      const button = adds().find((b) => b.textContent!.trim() === label);
      if (!button) continue; // bouton disparu après un ajout précédent (limite atteinte)
      await fireEvent.click(button);
      await tick();
      const changed = changedPaths(before, snapshot());
      const allowed = (path: string) => path.startsWith(`devices[${index}]`) || (/VLAN/.test(label) && path.startsWith('vlans'));
      expect(changed.filter((path) => !allowed(path)), `${label} : changements hors de l'équipement`).toEqual([]);
      expect(storageBut(DRAFT_KEY), `${label} : données du navigateur`).toEqual(kept);
      const fresh = [...removeLabels()].filter((l) => !removes.has(l));
      if (changed.length === 0 || fresh.length === 0) continue; // ajout sans ligne retirable (ex. réglage, liste déroulante)
      // Le bouton qui retire l'élément entier : « Supprimer l'ACL 11 » plutôt que « Retirer la règle 1 », le pool plutôt que son exclusion.
      const whole = fresh.find((l) => l.startsWith('Supprimer')) ?? fresh.reduce((a, b) => (b.length < a.length ? b : a));
      await fireEvent.click(panel().querySelector(`button[aria-label="${CSS.escape(whole)}"]`)!);
      await confirmIfAsked();
      expect(changedPaths(before, snapshot()), `${label} puis ${whole}`).toEqual([]);
    }
  });
});

describe('outil de comparaison', () => {
  it('donne le chemin exact de ce qui change', () => {
    expect(changedPaths({ a: [1, { b: 2 }], c: 1 }, { a: [1, { b: 3 }], c: 1 })).toEqual(['a[1].b']);
    expect(changedPaths({ a: [1] }, { a: [1, 2] })).toEqual(['a']);
    expect(changedPaths({ a: 1 }, { a: 1, z: 0 })).toEqual(['z']);
    expect(changedPaths({ a: 1 }, { a: 1 })).toEqual([]);
  });
});

/** Toutes les commandes de la catégorie, dans l'ordre de la page (relu à chaque fois : la page change). */
const controls = () => [...panel().querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')].filter((c) => !c.disabled);
const describeControl = (c: Element) => `${c.tagName.toLowerCase()} « ${c.getAttribute('aria-label') ?? c.id} »`;

/** Change une commande comme l'utilisateur ; valeurs de texte vides puis absurdes (cas limites). */
async function poke(c: HTMLInputElement | HTMLSelectElement, round: number) {
  if (c instanceof HTMLSelectElement) {
    const other = [...c.options].find((o) => o.value !== c.value);
    if (other) await fireEvent.change(c, { target: { value: other.value } });
  } else if (c.type === 'checkbox' || c.type === 'radio') {
    if (c.type === 'radio' && c.checked) return;
    await fireEvent.click(c);
  } else if (c.type !== 'file' && c.type !== 'range') {
    await fireEvent.input(c, { target: { value: ['', '999.300.1.1/40', '   ', '-5', 'é"<b>x</b>'][round % 5] } });
    await fireEvent.change(c);
  }
  await tick();
}

describe('chaque commande d’un formulaire ne modifie que son équipement (et ses liens), sans planter', () => {
  it.each(cases)('%s, catégorie %s', async (_name, key, index) => {
    openProject(richProject());
    app.selectedDeviceId = app.project!.devices[index].id;
    render(App);
    await tick();
    await openTab(key);
    const kept = storageBut(DRAFT_KEY);
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < controls().length; i++) {
        const c = controls()[i];
        const before = snapshot();
        await poke(c, round + i);
        await confirmIfAsked();
        if (!document.querySelector('.device-form')) break; // la catégorie a disparu (ex. modèle changé)
        // Un câble est tenu des deux côtés : changer de port fait suivre le lien chez l'autre, et relier règle aussi son port. Rien d'autre.
        const link = /^select « (Équipement relié|Interface reliée) /.test(describeControl(c));
        const other = link
          ? /^devices\[\d+\]\.(interfaces|trunks|access|roas|vlanIds|l3\.routedPorts)\b/
          : /^devices\[\d+\]\.((interfaces|trunks|l3\.routedPorts)\[\d+\]|roas)\.link/;
        const outside = changedPaths(before, snapshot()).filter((p) => !p.startsWith(`devices[${index}]`) && !other.test(p));
        expect(outside, `${describeControl(c)} : changements hors de l'équipement`).toEqual([]);
        if (app.selectedDeviceId !== app.project!.devices[index].id) break;
      }
    }
    expect(storageBut(DRAFT_KEY), 'données du navigateur').toEqual(kept);
  });
});
