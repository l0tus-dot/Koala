import { cleanup, fireEvent } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newRouter } from '../../../src/model/factories';
import type { Project } from '../../../src/model/types';
import { EXAMPLES } from '../../../src/ui/examples';
import { schema, select, setView } from '../../../src/ui/schema/schema.svelte';
import { openTrace, tracing } from '../../../src/ui/schema/tracing.svelte';
import { wiresOf } from '../../../src/ui/schema/wires';
import { resetSettings } from '../../../src/ui/settings.svelte';
import { app, closeProject, sectionMemory } from '../../../src/ui/state.svelte';
import { button, choose, installBoard, key, list, node, openBoard, panel, press, wait } from './board';

/** « Tester » : ce que l'étudiant demande, le verdict, et ce que le dessin en montre. */
const hotel = (): Project => EXAMPLES.find((e) => e.id === 'hotel')!.open();
const idOf = (name: string): string => [...app.project!.hosts!, ...app.project!.devices].find((x) => ('name' in x ? x.name : x.hostname) === name)!.id;
const host = (name: string) => ({ kind: 'host' as const, id: idOf(name) });
const box = () => document.getElementById('trace-box');
const verdict = () => box()!.querySelector('[role="status"]')!.textContent!.replace(/\s+/g, ' ').trim();
const dot = () => document.querySelector('.svelte-flow__edges .packet');
const ended = (name: string) => button(name).getAttribute('aria-disabled') === 'true';
async function ask(from: string, to: string, service = 'ping'): Promise<void> {
  if (!box()) await press(button('Tester'));
  await choose(list(/^De$/), from);
  await choose(list(/^Vers$/), to);
  await choose(list(/^Service$/), service);
}
async function steps(): Promise<void> {
  const d = box()!.querySelector('details')!;
  d.open = true;
  await fireEvent(d, new Event('toggle'));
  await wait(5);
  flushSync();
}

beforeEach(() => {
  installBoard();
  closeProject();
  resetSettings();
  localStorage.clear();
  setView('net');
  tracing.open = false;
  tracing.flow = null;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('question et verdict', () => {
  it('fermée au départ : rien n’est calculé ; ouverte, elle dit ce qui manque', async () => {
    await openBoard(hotel());
    expect(box()).toBeNull();
    expect(schema.trace).toBeNull();
    await press(button('Tester'));
    expect(verdict()).toContain('Choisis');
    expect(schema.trace).toBeNull();
  });

  it('ça passe : un symbole et des mots', async () => {
    await openBoard(hotel());
    await ask('PC-RECEPTION', 'SRV-SITE');
    expect(verdict()).toBe('✓ Prévu : ça passe');
  });

  it('bloqué à l’aller : la raison, et le réglage s’ouvre', async () => {
    await openBoard(hotel());
    await ask('PC-CLIENT', 'SRV-SITE', 'web sécurisé (443)');
    expect(verdict()).toMatch(/^✕ Prévu : bloqué .*DSW1, en entrée de .*CLIENTS » arrête le paquet/);
    await press(button('Ouvrir le réglage'));
    expect([app.view, app.selectedDeviceId, sectionMemory[idOf('DSW1')]]).toEqual(['device', idOf('DSW1'), 'acl']);
  });

  it('bloqué au retour : la demande arrive', async () => {
    await openBoard(hotel());
    await ask('PC-RECEPTION', 'PC-CLIENT');
    expect(verdict()).toContain('Prévu : la demande arrive, la réponse est bloquée');
  });

  it('vers Internet : le paquet sort du réseau, rien de plus n’est promis', async () => {
    await openBoard(hotel());
    await ask('PC-CLIENT', 'Internet');
    expect(verdict()).toContain('Prévu : le paquet sort du réseau');
    expect(verdict()).not.toContain('ça passe');
  });

  it('impossible à dire : le verdict et pourquoi', async () => {
    await openBoard(hotel());
    openTrace({ from: host('PC-CLIENT'), to: { kind: 'ip', ip: 0x0a142001 }, protocol: 'udp', port: 67 });
    await wait();
    expect(verdict()).toMatch(/^\? Impossible à dire Le paquet arrive à DSW1/);
  });

  it('adresse et port saisis à la main : demandés tant qu’ils ne sont pas lisibles', async () => {
    await openBoard(hotel());
    await ask('PC-CLIENT', 'Adresse IP…', 'autre port TCP');
    const field = (label: string) => [...box()!.querySelectorAll('input')].find((i) => i.labels![0].textContent === label)!;
    expect(verdict()).toContain('adresse complète');
    await fireEvent.input(field('Adresse IP'), { target: { value: '8.8.8.8' } });
    await wait(5);
    expect(verdict()).toContain('port de 1 à 65535');
    await fireEvent.input(field('Port'), { target: { value: '70000' } });
    expect(tracing.flow).toBeNull();
    await fireEvent.input(field('Port'), { target: { value: '8080' } });
    await wait(5);
    expect(tracing.flow).toMatchObject({ to: { kind: 'ip', ip: 0x08080808 }, protocol: 'tcp', port: 8080 });
    expect(verdict()).toContain('sort du réseau');
  });
});

describe('ouvrir et fermer', () => {
  it('deux machines choisies sur le dessin : déjà dans la question', async () => {
    await openBoard(hotel());
    select([idOf('PC-RECEPTION'), idOf('SRV-VIDEO')]);
    flushSync();
    await press(button('Tester'));
    expect([list(/^De$/).value, list(/^Vers$/).value].sort()).toEqual([idOf('PC-RECEPTION'), idOf('SRV-VIDEO')].sort());
    expect(verdict()).toContain('ça passe');
  });

  it('openTrace, depuis l’onglet « Tests » : la boîte s’ouvre avec ce trajet, avant même que le schéma ait été vu', async () => {
    await openBoard(hotel());
    app.view = 'plan';
    await wait();
    openTrace({ from: { kind: 'internet' }, to: { kind: 'ip', ip: 0xcb007103 }, protocol: 'tcp', port: 443 });
    await wait();
    expect([list(/^De$/).selectedOptions[0].text, list(/^Service$/).selectedOptions[0].text]).toEqual(['Internet', 'web sécurisé (443)']);
    expect(verdict()).toBe('✓ Prévu : ça passe');
  });

  it('openTrace avec deux machines choisies sur le dessin : la question du test est gardée', async () => {
    await openBoard(hotel());
    select([idOf('PC-RECEPTION'), idOf('SRV-VIDEO')]);
    flushSync();
    app.view = 'plan';
    await wait();
    const flow = { from: host('PC-CLIENT'), to: { kind: 'internet' as const }, protocol: 'icmp' as const, port: null };
    openTrace(flow);
    await wait();
    expect(tracing.flow).toEqual(flow);
  });

  it('chaque service revient à l’identique après un passage par le formulaire', async () => {
    await openBoard(hotel());
    for (const [protocol, port] of [['icmp', null], ['tcp', 80], ['tcp', 443], ['tcp', 22], ['tcp', 8080], ['udp', 80]] as const) {
      const flow = { from: host('PC-CLIENT'), to: host('SRV-SITE'), protocol, port };
      openTrace(flow);
      await wait();
      await fireEvent.change(list(/^De$/));
      expect(tracing.flow).toEqual(flow);
    }
  });

  it('openTrace sans machine au projet : le trajet demandé reste', async () => {
    const p = hotel();
    delete p.hosts;
    await openBoard(p);
    const flow = { from: { kind: 'internet' as const }, to: { kind: 'ip' as const, ip: 0xcb007102 }, protocol: 'icmp' as const, port: null };
    openTrace(flow);
    await wait();
    expect(tracing.flow).toEqual(flow);
    expect(verdict()).toContain('Prévu');
  });

  it('câble entre deux équipements de même nom : son panneau s’ouvre', async () => {
    const p = hotel();
    const [x, y] = [0, 1].map((i) => ({ ...newRouter(), id: `r${i}`, hostname: 'R', interfaces: [{ iface: 'Gi0/0', ip: '', description: '', link: { deviceId: `r${1 - i}`, iface: 'Gi0/0' } }] }));
    p.devices = [x, y];
    delete p.hosts;
    await openBoard(p);
    select([], [wiresOf(p)[0].id]);
    flushSync();
    await wait();
    expect(panel().textContent!.match(/Gi0\/0 de R n’a pas d’adresse IP/g)).toHaveLength(2);
  });

  it('Échap ferme et rend le clavier au bouton ; le dessin redevient neutre', async () => {
    await openBoard(hotel());
    await ask('PC-RECEPTION', 'SRV-SITE');
    expect(schema.lit).not.toBeNull();
    await key(list(/^De$/), 'Escape');
    await wait();
    expect(box()).toBeNull();
    expect(document.activeElement).toBe(button('Tester'));
    expect(schema.lit).toBeNull();
  });

  it('autre projet ouvert : la question d’avant n’y reste pas', async () => {
    await openBoard(hotel());
    await ask('PC-RECEPTION', 'SRV-SITE');
    cleanup();
    await openBoard(hotel());
    expect(box()).toBeNull();
  });
});

describe('dessin', () => {
  it('le trajet ressort, machines et leurs câbles compris ; l’arrêt est marqué par un mot ; rien ne défile en boucle', async () => {
    await openBoard(hotel());
    await ask('PC-CLIENT', 'SRV-SITE');
    for (const name of ['PC-CLIENT', 'DSW1']) expect(schema.lit!.devices.has(idOf(name))).toBe(true);
    expect(schema.lit!.devices.has(idOf('R1'))).toBe(false);
    expect(schema.lit!.wires.has(`machine ${idOf('PC-CLIENT')}`)).toBe(true);
    expect(node('DSW1').textContent).toContain('✕ Arrêté ici');
    expect(document.querySelector('.flow')).toBeNull();
    expect(dot()).toBeNull();
  });

  it.each(['net', 'ports'] as const)('vue « %s » : un seul point, sur le câble de l’étape, dans son sens', async (view) => {
    await openBoard(hotel());
    setView(view);
    await wait();
    await ask('PC-RECEPTION', 'SRV-SITE');
    await steps();
    expect(box()!.textContent).toMatch(/Aller, étape 1 sur \d/);
    expect(ended('Précédent')).toBe(true);
    const seen: { wire: string; forward: boolean }[] = [];
    while (!ended('Suivant')) {
      await press(button('Suivant'));
      expect(document.querySelectorAll('.packet')).toHaveLength(1);
      if (schema.dot!.moving) seen.push({ wire: schema.dot!.wire, forward: schema.dot!.forward });
    }
    expect(box()!.textContent).toMatch(/Retour, étape/);
    // La réponse reprend les mêmes câbles, dans l'autre sens.
    const half = seen.slice(0, seen.length / 2);
    expect(seen.slice(seen.length / 2)).toEqual(half.reverse().map((x) => ({ ...x, forward: !x.forward })));
    // Le câble d'une machine va de l'équipement vers elle : on en part à rebours.
    expect(seen[0]).toEqual({ wire: `machine ${idOf('PC-RECEPTION')}`, forward: false });
  });
});

describe('panne simulée', () => {
  it('le trajet est calculé sans l’équipement en panne, le dit, et la panne reste', async () => {
    await openBoard(hotel());
    await press(node('DSW1'));
    await press(button('Simuler sa panne', panel()));
    await ask('SRV-SITE', 'SRV-VIDEO');
    expect(schema.broken).toBe(true);
    expect(verdict()).toMatch(/Prévu : bloqué avec cette panne .*branché sur DSW1, en panne/);
    expect(schema.lit).not.toBeNull();
    openTrace({ from: host('PC-RECEPTION'), to: host('SRV-SITE'), protocol: 'icmp', port: null });
    await wait();
    expect(schema.broken).toBe(true);
    await press(button('Simuler sa panne', panel()));
    expect(verdict()).toBe('✓ Prévu : ça passe');
  });

  it('un câble coupé : le moteur ne le voit plus', async () => {
    await openBoard(hotel());
    await ask('PC-CLIENT', 'Internet');
    const up = wiresOf(schema.project!).find((w) => [w.a.id, w.b.id].includes(idOf('R1')))!;
    select([], [up.id]);
    flushSync();
    await wait(5);
    await press(button('Simuler sa coupure', panel()));
    expect(verdict()).toMatch(/bloqué avec cette panne/);
  });

  it('routeur en panne : rien n’y entre depuis Internet', async () => {
    await openBoard(hotel());
    await press(node('R1'));
    await press(button('Simuler sa panne', panel()));
    openTrace({ from: { kind: 'internet' }, to: { kind: 'ip', ip: 0xcb007103 }, protocol: 'tcp', port: 443 });
    await wait();
    expect(verdict()).toMatch(/bloqué avec cette panne/);
  });
});
