import { cleanup, fireEvent, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newHost } from '../../../src/model/factories';
import { audit } from '../../../src/model/memo';
import type { Host, Project } from '../../../src/model/types';
import { undo } from '../../../src/ui/history.svelte';
import { toasts } from '../../../src/ui/motion/toasts.svelte';
import { schemaSvg } from '../../../src/ui/schema/export-image';
import { cordsOf } from '../../../src/ui/schema/hosts';
import { arrange, duplicateHost, filterOptions, link, plug, removeDevices, schema, select, setView, setZone, unplug } from '../../../src/ui/schema/schema.svelte';
import { answerConfirm, confirmation } from '../../../src/ui/confirm.svelte';
import { alerts, app, closeProject, goToAlert } from '../../../src/ui/state.svelte';
import { sw1, validProject } from '../../validation/helpers';
import { installBoard, key, node, openBoard, wait } from './board';

const host = (id: string, iface?: string, x: Partial<Host> = {}): Host =>
  ({ ...newHost('pc'), id, name: id.toUpperCase(), ...(iface && { link: { deviceId: 'sw1', iface } }), ...x });
const lab = (...hosts: Host[]): Project => ({ ...validProject(), hosts });
const hosts = () => JSON.parse(JSON.stringify(app.project!.hosts ?? null)) as Host[];
const last = () => toasts.list[0]?.text ?? '';

beforeEach(() => {
  localStorage.clear();
  installBoard();
});
afterEach(() => {
  cleanup();
  closeProject();
});

describe('machines sur le schéma', () => {
  it('ajouter un poste depuis la barre : posé, nommé, choisi, en DHCP', async () => {
    await openBoard(validProject());
    await fireEvent.click(screen.getByRole('button', { name: 'Machine' }));
    flushSync();
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Poste' }));
    await wait();
    expect(hosts()).toEqual([expect.objectContaining({ name: 'PC1', kind: 'pc', dhcp: true, pos: { x: expect.any(Number), y: expect.any(Number) } })]);
    expect(schema.hosts).toEqual([hosts()[0].id]);
    expect(node('PC1').getAttribute('aria-label')).toBe('Poste PC1, débranché, 1 avertissement');
    expect(document.getElementById('schema-panel-title')!.textContent).toBe('PC1');
    undo();
    expect(app.project!.hosts).toBeUndefined();
  });

  it('câble tiré d’un switch vers une machine : branchée sur le premier port du VLAN, sans rien changer au switch', async () => {
    await openBoard(lab(host('h1')));
    const before = JSON.stringify(app.project!.devices[0].kind === 'switch' && app.project!.devices[0].access);
    expect(link('sw1', 'h1')).toBeNull();
    flushSync();
    expect(hosts()[0].link).toEqual({ deviceId: 'sw1', iface: 'Fa0/1' });
    expect(JSON.stringify((app.project!.devices[0] as any).access)).toBe(before);
    expect(schema.edges.map((e) => e.id)).toContain('machine h1');
    expect(schema.cables).toEqual([]);
    (app.project!.devices[1] as any).interfaces = [];
    flushSync();
    expect(link('h1', 'r1')).toMatch(/interface libre avec une adresse/);
    unplug('h1');
    expect(hosts()[0].link).toBeUndefined();
    undo();
    expect(hosts()[0].link?.iface).toBe('Fa0/1');
  });

  it('machine déjà branchée là : la relier ne la déplace pas', async () => {
    await openBoard(lab(host('h1', 'Fa0/11')));
    expect(link('sw1', 'h1')).toMatch(/déjà branché sur SW1/);
    expect(link('h1', 'sw1')).toMatch(/déjà branché sur SW1/);
    expect(hosts()[0].link?.iface).toBe('Fa0/11');
  });

  it('vers un autre équipement, ou un port sans usage : elle garde son VLAN', async () => {
    const p = lab(host('h1', 'Fa0/11'));
    p.devices.push({ ...structuredClone(sw1(p)), id: 'sw2', hostname: 'SW2', trunks: [], mgmt: undefined });
    await openBoard(p);
    expect(link('h1', 'sw2')).toBeNull();
    expect(hosts()[0].link).toEqual({ deviceId: 'sw2', iface: 'Fa0/11' });
    expect(link('sw1', 'h1', { from: 'Fa0/24' })).toBeNull();
    expect(schema.wireById.get('machine h1')!.vlans).toEqual([20]);
  });

  it('switch qui a son VLAN mais aucun port réglé dedans : un port libre y entre, plutôt que de changer de VLAN', async () => {
    const p = lab(host('h1', 'Fa0/11'));
    p.devices.push({ ...structuredClone(sw1(p)), id: 'sw2', hostname: 'SW2', trunks: [], mgmt: undefined, access: [{ ports: 'Fa0/1-10', vlanId: 10 }] });
    await openBoard(p);
    expect(link('h1', 'sw2')).toBeNull();
    expect(hosts()[0].link).toEqual({ deviceId: 'sw2', iface: 'Fa0/11' });
    expect(schema.wireById.get('machine h1')!.vlans).toEqual([20]);
    expect(last()).toBe('Fa0/11 de SW2 entre dans le VLAN 20 : la configuration de SW2 change');
  });

  it('VLAN sans réseau au plan : la machine y reste, au panneau comme à la copie', async () => {
    const p = lab(host('h1', 'Fa0/1'));
    p.vlans[0].network = '';
    await openBoard(p);
    select(['h1']);
    flushSync();
    expect((screen.getByLabelText('VLAN') as HTMLSelectElement).value).toBe('10');
    expect(schema.wireById.get('machine h1')!.vlans).toEqual([10]);
    duplicateHost('h1');
    expect(hosts()[1].link).toEqual({ deviceId: 'sw1', iface: 'Fa0/2' });
  });

  it('listes du panneau : équipement, VLAN, port ; un refus rend l’ancienne valeur et dit pourquoi', async () => {
    await openBoard(lab(host('h1')));
    select(['h1']);
    flushSync();
    const list = (name: string) => screen.getByLabelText(name) as HTMLSelectElement;
    const choose = async (name: string, value: string) => { await fireEvent.change(list(name), { target: { value } }); flushSync(); };
    expect(screen.queryByLabelText('Port')).toBeNull();
    await choose('Équipement', 'sw1');
    expect([list('VLAN').value, list('Port').value]).toEqual(['10', 'Fa0/1']);
    await choose('VLAN', '20');
    expect([list('VLAN').value, list('Port').value]).toEqual(['20', 'Fa0/11']);
    await choose('Port', 'Fa0/13');
    expect(hosts()[0].link?.iface).toBe('Fa0/13');
    // Plus aucun port ne convient au VLAN 10 : refus, la liste ne ment pas.
    (app.project!.devices[0] as any).access = [{ ports: 'Fa0/1-24', vlanId: 20 }, { ports: 'Gi0/2', vlanId: 20 }];
    flushSync();
    await choose('VLAN', '10');
    expect(list('VLAN').value).toBe('20');
    expect(document.querySelector('aside .hint')!.textContent).toMatch(/plus de port libre pour le VLAN 10/);
    await choose('Équipement', '');
    expect(hosts()[0].link).toBeUndefined();
  });

  it('retour par le message : jamais plus de machines qu’un fichier n’en accepte', async () => {
    audit.hit = undefined; // 500 machines : tout refaire à chaque lecture prendrait trop de temps.
    await openBoard(lab(...Array.from({ length: 500 }, (_, i) => host(`h${i}`))));
    await removeDevices(['h3']);
    const back = toasts.list[0].undo!;
    app.project!.hosts!.push(host('de-plus'));
    flushSync();
    back();
    expect(app.project!.hosts).toHaveLength(500);
  }, 20_000); // schéma de 500 machines : lent à dessiner sous jsdom.

  it('vue d’ensemble : les VLAN des machines sont dans la légende ; leur câble n’est pas annoncé comme un bouton', async () => {
    const p = lab(host('h1', 'Fa0/11'));
    p.devices = [p.devices[0]];
    sw1(p).trunks = [];
    await openBoard(p);
    expect(document.querySelector('aside[aria-labelledby="schema-panel-title"]')!.textContent).toContain('20 Profs');
    expect(schema.edges.find((e) => e.id === 'machine h1')!.ariaRole).toBe('img');
  });

  it('port sans usage : il entre dans le VLAN, et c’est dit', async () => {
    await openBoard(lab(host('h1', 'Fa0/1')));
    expect(plug('h1', 'sw1', { port: 'Fa0/24', vlan: 20 })).toBeNull();
    expect(last()).toBe('Fa0/24 de SW1 entre dans le VLAN 20 : la configuration de SW1 change');
    expect(schema.wireById.get('machine h1')!.vlans).toEqual([20]);
    undo();
    expect(hosts()[0].link?.iface).toBe('Fa0/1');
    expect(sw1(app.project! as Project).access).toHaveLength(2);
  });

  it('deux machines ne se relient pas ; un trunk est refusé', async () => {
    await openBoard(lab(host('h1'), host('h2')));
    expect(link('h1', 'h2')).toMatch(/passe par un switch/);
    expect(link('sw1', 'h1', { from: 'Gi0/1' })).toMatch(/déjà occupé/);
    (app.project!.devices[0] as any).trunks.push({ iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 1 });
    flushSync();
    expect(link('sw1', 'h1', { from: 'Gi0/2' })).toMatch(/trunk/);
    expect(hosts()[0].link).toBeUndefined();
  });

  it('au clavier : L sur la machine, Entrée sur le switch, puis Suppr', async () => {
    await openBoard(lab(host('h1')));
    node('H1').focus();
    await key(node('H1'), 'l');
    expect(schema.verdicts!.get('sw1')).toBeNull();
    node('SW1').focus();
    await key(node('SW1'), 'Enter');
    await wait();
    expect(hosts()[0].link?.deviceId).toBe('sw1');
    select(['h1']);
    flushSync();
    node('H1').focus();
    await key(node('H1'), 'Delete');
    await wait();
    expect(app.project!.hosts).toBeUndefined();
    expect(app.project!.devices).toHaveLength(2);
  });

  it('switch supprimé : la question nomme ses machines ; elles restent, débranchées', async () => {
    await openBoard(lab(host('h1', 'Fa0/1')));
    const done = removeDevices(['sw1']);
    expect(confirmation.current!.detail).toContain('H1 sera débranché');
    answerConfirm(true);
    await done;
    expect(hosts()[0].link).toBeUndefined();
    undo();
    expect(hosts()[0].link?.iface).toBe('Fa0/1');
  });

  it('retour d’une suppression par le message : machine et switch, dans les deux ordres', async () => {
    for (const ids of [['sw1', 'h1'], ['h1', 'sw1']]) {
      await openBoard(lab(host('h1', 'Fa0/1'), host('h2')));
      const start = hosts().map(({ pos: _, ...h }) => h);
      const done = removeDevices(ids);
      answerConfirm(true);
      await done;
      expect(hosts()).toHaveLength(1);
      toasts.list[0].undo!();
      expect(hosts().map(({ pos: _, ...h }) => h)).toEqual(start);
      cleanup();
      closeProject();
    }
  });

  it('copier une machine : nom suivant, port suivant du même VLAN, adresse vidée', async () => {
    await openBoard(lab(host('h1', 'Fa0/11', { name: 'PC-09', dhcp: false, ip: '192.168.20.9', dns: '1.1.1.1' })));
    duplicateHost('h1');
    expect(hosts()[1]).toMatchObject({ name: 'PC-10', dhcp: false, ip: '', dns: '1.1.1.1', link: { deviceId: 'sw1', iface: 'Fa0/12' } });
  });

  it('copier quand le VLAN est plein : la copie reste débranchée, le switch ne change pas', async () => {
    const p = lab(host('h1', 'Fa0/1'));
    sw1(p).access = [{ ports: 'Fa0/1', vlanId: 10 }];
    await openBoard(p);
    duplicateHost('h1');
    expect(hosts()[1].link).toBeUndefined();
    expect(last()).toMatch(/plus de port libre dans le VLAN 10/);
    expect(sw1(app.project! as Project).access).toHaveLength(1);
  });

  it('chemin, panne, recherche, filtre et zone comptent les machines', async () => {
    await openBoard(lab(host('h1', 'Fa0/1', { ip: '192.168.10.77' }), host('h2')));
    select(['h1']);
    // Le panneau s'affiche d'abord : c'est lui qui porte « Chemin vers ».
    flushSync();
    schema.pathTo = 'r1';
    flushSync();
    expect(schema.path!.devices).toEqual(['h1', 'sw1', 'r1']);
    expect(schema.path!.vlans).toEqual([10]);
    schema.pathTo = null;
    select(['sw1']);
    flushSync();
    schema.broken = true;
    flushSync();
    expect(schema.impact!.isolated).toEqual(['h1']);
    schema.broken = false;
    schema.query = 'h1';
    expect(schema.found).toEqual(['h1']);
    schema.query = '';
    expect(filterOptions(schema.project!)[0].options.map((o) => o.label)).toContain('Postes (2)');
    schema.filter = 'vlan:10';
    expect(schema.kept!.devices.has('h1')).toBe(true);
    expect(schema.kept!.devices.has('h2')).toBe(false);
    schema.filter = 'kind:pc';
    expect([...schema.kept!.devices]).toEqual(['h1', 'h2']);
    schema.filter = '';
    setZone(['h2'], { name: 'Salle' });
    flushSync();
    expect(app.project!.zones).toHaveLength(1);
    expect(schema.frames[0].ids).toEqual(['h2']);
    setZone(['h2'], null);
    expect(app.project!.zones).toBeUndefined();
  });

  it('ranger, déplacer, changer de vue : les places des machines sont enregistrées', async () => {
    await openBoard(lab(host('h1', 'Fa0/1')));
    arrange();
    expect(hosts()[0].pos).toBeDefined();
    setView('ports');
    flushSync();
    expect(schema.plugged.get('sw1 Fa0/1')!.wire.id).toBe('machine h1');
    expect(schema.patches.has('machine h1')).toBe(true);
    arrange();
    expect(hosts()[0].facePos).toBeDefined();
    setView('net');
  });

  it('clic sur l’alerte d’une machine : le schéma s’ouvre sur elle, au champ à corriger', async () => {
    await openBoard(lab(host('h1', 'Fa0/1', { dhcp: false, ip: '10.0.0.1' })));
    app.view = 'configs';
    flushSync();
    goToAlert(alerts().find((a) => a.code === 'host-ip')!);
    flushSync();
    await wait();
    expect(app.view).toBe('schema');
    expect(schema.hosts).toEqual(['h1']);
    expect((document.activeElement as HTMLInputElement).value).toBe('10.0.0.1');
  });

  it('image exportée : la machine y est, son nom échappé, dans les deux vues', () => {
    const p = lab(host('h1', 'Fa0/1', { name: '<b>&PC' }), host('h2'));
    const at = new Map([['sw1', { x: 0, y: 0 }], ['r1', { x: 0, y: -200 }], ['h1', { x: 0, y: 200 }], ['h2', { x: 300, y: 200 }]]);
    for (const view of ['net', 'ports'] as const) {
      const { svg } = schemaSvg(p, cordsOf(p), at, () => '#000', (s) => s.length * 7, view);
      expect(svg).toContain('&lt;b&gt;&amp;PC');
      expect(svg).not.toContain('<b>');
      expect(new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')).toBeNull();
    }
  });
});
