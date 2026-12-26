import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newHost } from '../../src/model/factories';
import type { NetTest } from '../../src/model/types';
import { act, redo, undo } from '../../src/ui/history.svelte';
import { duplicateHost, removeDevices } from '../../src/ui/schema/schema.svelte';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { validProject } from '../validation/helpers';
import { installBoard, openBoard } from './schema/board';

const TEST: NetTest = { id: 't1', from: { kind: 'host', id: 'h1', name: 'PC1' }, to: { kind: 'internet' }, protocol: 'icmp', port: null, expect: 'pass' };
const tests = () => JSON.parse(JSON.stringify(app.project!.tests ?? null));

beforeEach(() => {
  localStorage.clear();
  installBoard();
});
afterEach(closeProject);

describe('plan de tests : annuler et rétablir', () => {
  it('ajout et retrait : le champ apparaît et disparaît', () => {
    openProject(validProject());
    flushSync();
    act('Ajout d’un test', () => { app.project!.tests = [structuredClone(TEST)]; });
    undo();
    expect('tests' in app.project!).toBe(false);
    redo();
    expect(tests()).toEqual([TEST]);
  });

  it('modification sans nom : dite « plan de tests »', () => {
    openProject({ ...validProject(), tests: [structuredClone(TEST)] });
    flushSync();
    app.project!.tests![0].expect = 'block';
    flushSync();
    expect(undo()).toBe('Modification du plan de tests');
    expect(tests()).toEqual([TEST]);
  });

  it('machine supprimée : le test garde son dernier nom ; annuler remet tout', async () => {
    await openBoard({ ...validProject(), hosts: [{ ...newHost('pc'), id: 'h1', name: 'ACCUEIL' }], tests: [structuredClone(TEST)] });
    await removeDevices(['h1']);
    expect(app.project!.hosts).toBeUndefined();
    expect(tests()).toEqual([{ ...TEST, from: { kind: 'host', id: 'h1', name: 'ACCUEIL' } }]);
    undo();
    expect(app.project!.hosts).toHaveLength(1);
    expect(tests()).toEqual([TEST]);
  });

  it('machine dupliquée : ses tests ne le sont pas', async () => {
    await openBoard({ ...validProject(), hosts: [{ ...newHost('pc'), id: 'h1', name: 'PC1' }], tests: [structuredClone(TEST)] });
    duplicateHost('h1');
    expect(app.project!.hosts).toHaveLength(2);
    expect(tests()).toEqual([TEST]);
  });
});
