import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { flushSync, tick } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../../src/App.svelte';
import type { RouterDevice } from '../../src/model/types';
import { EXAMPLES } from '../../src/ui/examples';
import { focusSetting } from '../../src/ui/setting-index';
import { alerts, app, closeProject, goToAlert, openProject, selectDevice } from '../../src/ui/state.svelte';
import { openTab } from './tab';

/** Le secondaire reste replié ou absent, mais ce qui demande une action se montre toujours. */
afterEach(() => { cleanup(); closeProject(); });

const lycee = () => { openProject(EXAMPLES.find((e) => e.id === 'lycee')!.open()); render(App); };
const router = () => app.project!.devices.find((d) => d.kind === 'router') as RouterDevice;

describe('adresses exclues d’un pool DHCP', () => {
  const folds = () => [...document.querySelectorAll<HTMLDetailsElement>('details.excl')];
  const dhcp = async () => { lycee(); selectDevice(router().id); await tick(); await openTab('dhcp'); };

  it('repliées, elles se lisent dans leur titre', async () => {
    await dhcp();
    expect(folds().length).toBeGreaterThan(1);
    expect(folds().every((d) => !d.open)).toBe(true);
    expect(folds()[0].querySelector('summary')!.textContent).toContain('172.16.0.193 à 172.16.0.199, 172.16.0.222');
    router().dhcp[0].excluded = [];
    flushSync();
    expect(folds()[0].querySelector('summary')!.textContent).toContain('aucune');
  });

  it('dépliées d’office si l’une pose problème, et jamais refermées pendant la saisie', async () => {
    await dhcp();
    router().dhcp[0].excluded[0].from = 'abc';
    flushSync();
    expect(folds().map((d) => d.open)).toEqual(folds().map((_, i) => i === 0));
    router().dhcp[0].excluded[0].from = '172.16.0.193';
    flushSync();
    expect(folds()[0].open).toBe(true);
  });

  it('dépliées aussi pour une alerte de toute la liste (tout est exclu)', async () => {
    await dhcp();
    router().dhcp[0].excluded = [{ from: '172.16.0.193', to: '172.16.0.222' }];
    flushSync();
    expect(folds()[0].open).toBe(true);
  });

  it('refermées à la main, l’alerte choisie dans la liste les rouvre et mène au champ', async () => {
    await dhcp();
    router().dhcp[0].excluded[0].from = 'abc';
    flushSync();
    folds()[0].open = false;
    goToAlert(alerts().find((a) => a.field?.includes('dhcp[0].excluded'))!);
    await tick();
    await tick();
    expect(folds()[0].open).toBe(true);
    expect(document.activeElement!.getAttribute('aria-label')).toContain('exclusion 1 du pool 1');
  });

  it('refermées à la main, elles le restent quand on modifie autre chose', async () => {
    await dhcp();
    router().dhcp[0].excluded[0].from = 'abc';
    await tick();
    expect(folds()[0].open).toBe(true);
    folds()[0].open = false;
    router().dhcp[0].domainName = 'autre.local';
    app.project!.name = 'Autre nom';
    router().hostname = 'R1 invalide';
    flushSync();
    await tick();
    expect(folds()[0].open).toBe(false);
  });

  it('dépliées quand la recherche y mène : un champ replié ne prend pas le focus', async () => {
    await dhcp();
    focusSetting(document.getElementById('section-panel')!, 'Adresses exclues');
    expect(folds()[0].open).toBe(true);
    expect(document.activeElement!.getAttribute('aria-label')).toContain('exclusion 1 du pool 1');
  });
});

it('assistant VLSM : intitulés cachés seulement sous une ligne de même forme', async () => {
  lycee();
  app.view = 'plan';
  await tick();
  await fireEvent.click(screen.getByRole('button', { name: 'Assistant VLSM' }));
  await fireEvent.change(screen.getByLabelText('Type du besoin 2'), { target: { value: 'link' } });
  expect([...document.querySelectorAll('.need')].slice(0, 4).map((x) => x.classList.contains('same'))).toEqual([false, false, false, true]);
});

describe('page « Configurations »', () => {
  it('l’état d’un équipement ne s’affiche que s’il y a quelque chose à voir', async () => {
    lycee();
    app.view = 'configs';
    await tick();
    const cards = () => [...document.querySelectorAll<HTMLElement>('.device')];
    expect(cards()).toHaveLength(3);
    expect(document.querySelector('.device .badge')).toBeNull();
    router().security.enableSecret = '';
    flushSync();
    expect(document.querySelectorAll('.device .badge.warning')).toHaveLength(1);
    expect(within(cards()[0]).getByRole('button', { name: /^Copier/ })).toBeTruthy();
  });

  it('la sélection est rappelée seulement quand elle est partielle', async () => {
    lycee();
    app.view = 'configs';
    await tick();
    expect(screen.queryByText(/sur 3 équipements/)).toBeNull();
    await fireEvent.click(screen.getAllByRole('checkbox', { name: /^Inclure/ })[0]);
    expect(screen.getByText(/2 sur 3 équipements/)).toBeTruthy();
  });
});
