import { afterEach, beforeEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import type { Acl, AclRule, Device } from '../../src/model/types';
import { act, undo } from '../../src/ui/history.svelte';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { startAt } from './tab';

const rule = (o: Partial<AclRule>): AclRule => ({ action: 'permit', protocol: 'ip', src: { kind: 'any' }, dst: { kind: 'any' }, port: null, remark: '', ...o });
const rules = () => [rule({ src: { kind: 'net', cidr: '192.168.10.0/24' } }), rule({ action: 'deny', protocol: 'tcp', src: { kind: 'host', ip: '192.168.10.5' }, port: 80 })];

function open(type: Acl['type'], list = rules(), device: Device = newRouter('2911')) {
  const p = newProject('Test', 'project');
  const r = device;
  r.acls = [{ id: 'a', type, naming: 'numbered', number: type === 'standard' ? 10 : 110, name: '', rules: list }];
  p.devices.push(r);
  openProject(p);
  startAt('acl');
  render(App);
}
const type = (label: string, value: string) => fireEvent.input(screen.getByLabelText(label), { target: { value } });
const details = async () => {
  const d = screen.getByText('Tester cette ACL').closest('details')!;
  d.open = true;
  await fireEvent(d, new Event('toggle'));
  return d;
};
const verdict = () => document.querySelector('.verdict')?.textContent;
const lit = () => [...document.querySelectorAll('.rule')].map((x) => x.classList.contains('lit'));

beforeEach(() => { closeProject(); localStorage.clear(); });
afterEach(cleanup);

it('nomme ce qui manque, puis dit la règle qui décide et l’allume ; rien n’entre dans le projet', async () => {
  open('extended');
  const before = JSON.stringify(app.project);
  await details();
  expect(verdict()).toContain('il me faut une adresse source');
  await type('Source du paquet', '192.168.10.5');
  expect(verdict()).toContain('une adresse de destination');
  await type('Destination du paquet', '10.0.0.80');
  expect(verdict()).toBe('Autorisé par la règle 1.');
  expect(lit()).toEqual([true, false]);
  await type('Port du paquet', '');
  expect(verdict()).toContain('un port de 1 à 65535');
  expect(lit()).toEqual([false, false]);
  await type('Port du paquet', '80');
  expect(JSON.stringify(app.project)).toBe(before);
  await fireEvent.click(screen.getByLabelText('Monter la règle 2'));
  expect(verdict()).toBe('Refusé par la règle 1.');
});

it('le paquet saisi reste après une annulation qui touche l’équipement', async () => {
  open('standard');
  await details();
  await type('Source du paquet', '10.1.1.1');
  act('Essai', () => (app.project!.devices[0].hostname = 'R9'));
  undo();
  await tick();
  expect((screen.getByLabelText('Source du paquet') as HTMLInputElement).value).toBe('10.1.1.1');
  expect(verdict()).toContain('le refus invisible de la fin');
});

it('ACL que Koala n’écrit pas (étendue sur un 2960) : aucun verdict, elle ne filtre rien', async () => {
  open('extended', rules(), newSwitch());
  const d = await details();
  expect(d.textContent).toContain('ne sera pas gardée');
  expect([verdict(), screen.queryByLabelText('Source du paquet'), document.querySelector('.end')]).toEqual([undefined, null, null]);
});

it('deux ACL de même référence : seule celle qui reste sur l’équipement se teste', async () => {
  const testable = async (acls: Partial<Acl>[]) => {
    cleanup();
    const p = newProject('Test', 'project');
    const r = newRouter('2911');
    r.acls = acls.map((a, i) => ({ id: `x${i}`, type: 'standard', naming: 'numbered', number: 10, name: '', rules: rules(), ...a }) as Acl);
    p.devices.push(r);
    openProject(p);
    startAt('acl');
    render(App);
    return screen.getAllByText('Tester cette ACL').map((s) => !s.closest('details')!.textContent!.includes('ne sera pas gardée'));
  };
  // Même numéro : « no access-list 10 » efface la première.
  expect(await testable([{}, {}, { number: 11 }])).toEqual([false, true, true]);
  // Même nom, types différents : l'IOS refuse la seconde.
  expect(await testable([{ naming: 'named', name: 'F' }, { naming: 'named', name: 'F', type: 'extended' }])).toEqual([true, false]);
  expect(await testable([{ naming: 'named', name: 'F' }, { naming: 'named', name: 'F' }])).toEqual([false, true]);
});

it('standard : la source seule ; rien ne correspond : le refus de la fin', async () => {
  open('standard');
  await details();
  expect(screen.queryByLabelText('Destination du paquet')).toBeNull();
  await type('Source du paquet', '10.1.1.1');
  expect(verdict()).toContain('le refus invisible de la fin');
  expect(document.querySelector('.end.lit')).not.toBeNull();
});

it('aucune règle écrite : tout passe ; type illisible : pas de verdict', async () => {
  open('standard', []);
  await details();
  expect(document.querySelector('.end')).toBeNull();
  await type('Source du paquet', '10.1.1.1');
  expect(verdict()).toContain('tout passe');
  expect(document.querySelector('.end')).toBeNull();
  cleanup();
  open('');
  await details();
  expect(verdict()).toBeUndefined();
});
