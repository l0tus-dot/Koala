import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { flushSync, tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App.svelte';
import { newHost, newProject } from '../../src/model/factories';
import type { Host, NetTest, Project } from '../../src/model/types';
import { MAX_NET_TESTS } from '../../src/persistence/file';
import * as engine from '../../src/simulation/trace';
import { EXAMPLES } from '../../src/ui/examples';
import { undo } from '../../src/ui/history.svelte';
import { schema } from '../../src/ui/schema/schema.svelte';
import { tracing } from '../../src/ui/schema/tracing.svelte';
import { resetSettings, settings } from '../../src/ui/settings.svelte';
import { app, closeProject, openProject, showPlan, showTests } from '../../src/ui/state.svelte';
import { reportText } from '../../src/ui/tests/results';
import { validProject } from '../validation/helpers';
import { installBoard } from './schema/board';

beforeEach(() => { localStorage.clear(); resetSettings(); installBoard(); });
afterEach(() => { cleanup(); closeProject(); vi.restoreAllMocks(); vi.unstubAllGlobals(); tracing.open = false; tracing.flow = null; });

const host = (id: string, iface: string, ip: string): Host => ({ ...newHost('pc'), id, name: id.toUpperCase(), dhcp: false, ip, link: { deviceId: 'sw1', iface } });
/** H1 et H3 dans le VLAN 10, H2 dans le VLAN 20 : tout passe, par R1 d'un VLAN à l'autre. */
const lab = (tests?: NetTest[]): Project => ({ ...validProject(), hosts: [host('h1', 'Fa0/1', '192.168.10.50'), host('h2', 'Fa0/11', '192.168.20.50'), host('h3', 'Fa0/2', '192.168.10.51')], ...(tests && { tests }) });
const ping = (id: string, from: string, to: string, expect: NetTest['expect'] = 'pass'): NetTest =>
  ({ id, from: { kind: 'host', id: from, name: from.toUpperCase() }, to: { kind: 'host', id: to, name: to.toUpperCase() }, protocol: 'icmp', port: null, expect });

async function open(p: Project) {
  openProject(p);
  render(App);
  showTests();
  await tick();
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = async (name: string | RegExp) => { await fireEvent.click(button(name)); await tick(); };
const rows = () => within(screen.getByRole('table', { name: 'Plan de tests' })).getAllByRole('row').slice(1);
const cells = () => rows().map((r) => [...r.querySelectorAll('th, td')].slice(0, 6).map((c) => c.textContent!.replace(/\s+/g, ' ').trim()));
const pick = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const submit = async () => { await fireEvent.submit(document.querySelector('form.net-test')!); await tick(); };

describe('onglet « Tests »', () => {
  it('présent dans un projet, absent pour un seul équipement ; page d’ouverture possible', async () => {
    settings.openPage = 'tests';
    await open(lab());
    expect(button('Tests').getAttribute('aria-current')).toBe('true');
    expect(document.activeElement?.textContent).toBe('Tests');
    cleanup();
    const single = { ...validProject(), mode: 'single' as const };
    single.devices = [single.devices[0]];
    openProject(single);
    expect(app.view).toBe('device');
    showTests();
    expect(app.view).toBe('device');
    render(App);
    expect(screen.queryByRole('button', { name: 'Tests' })).toBeNull();
  });

  it('sans machine : une phrase et un bouton vers le schéma', async () => {
    await open(newProject('Vide', 'project'));
    expect(screen.queryByRole('table')).toBeNull();
    await press('Ouvrir le schéma');
    expect(app.view).toBe('schema');
  });

  it('vide : des propositions sans leur résultat ; la réponse ajoute le test et le focus reste', async () => {
    await open(lab());
    expect(screen.queryByRole('table')).toBeNull();
    const pane = document.querySelector('.net-tests')!;
    expect(pane.textContent).toContain('H1 vers H2, ping');
    expect(pane.textContent).not.toMatch(/conforme|bloqué,|prévu/);
    await press(/^Doit être bloqué/);
    expect(cells()).toEqual([['1', 'H1', 'H2', 'ping', 'doit être bloqué', '✗ non conforme, passe']]);
    expect(app.project!.tests).toMatchObject([{ expect: 'block' }]);
    expect(pane.contains(document.activeElement)).toBe(true);
    undo();
    await tick();
    expect(app.project!.tests).toBeUndefined();
  });

  it('bilan, et rappel du calcul une seule fois', async () => {
    await open(lab([ping('a', 'h1', 'h2'), ping('b', 'h1', 'h3', 'block'), ping('c', 'h1', 'gone')]));
    expect(screen.getByText('1 test prévu conforme sur 3')).toBeTruthy();
    expect(screen.getAllByText(/Packet Tracer/)).toHaveLength(1);
    expect(cells()[2]).toEqual(['3', 'H1', 'GONE (supprimée)', 'ping', 'doit passer', '… à compléter']);
  });

  it('ajouter : Koala ne choisit pas la réponse, refuse un test incomplet et dit pourquoi', async () => {
    await open(lab([ping('a', 'h1', 'h2')]));
    await press('Test');
    expect(document.activeElement).toBe(screen.getByLabelText('De'));
    expect((screen.getAllByRole('radio') as HTMLInputElement[]).some((r) => r.checked)).toBe(false);
    await submit();
    expect(app.project!.tests).toHaveLength(1);
    expect(document.activeElement).toBe(screen.getByLabelText('De'));
    await pick('De', 'internet');
    await pick('Vers', 'ip');
    await pick('Service', 'udp');
    await fireEvent.click(screen.getByRole('radio', { name: 'doit être bloqué' }));
    await fireEvent.input(screen.getByLabelText('Adresse IP'), { target: { value: '10.0.0.300' } });
    await fireEvent.input(screen.getByLabelText('Port'), { target: { value: '70000' } });
    await submit();
    expect(screen.getByText(/entre 1 et 65535/)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Adresse IP'));
    await fireEvent.input(screen.getByLabelText('Adresse IP'), { target: { value: ' 10.0.0.1 ' } });
    await fireEvent.input(screen.getByLabelText('Port'), { target: { value: '53' } });
    await submit();
    expect(JSON.parse(JSON.stringify(app.project!.tests![1]))).toEqual({ id: expect.any(String), from: { kind: 'internet' }, to: { kind: 'ip', ip: '10.0.0.1' }, protocol: 'udp', port: 53, expect: 'block' });
    expect(document.activeElement).toBe(button('Test'));
  });

  it('même machine aux deux bouts : refusé', async () => {
    await open(lab([ping('a', 'h1', 'h2')]));
    await press('Modifier le test 1');
    await pick('Vers', 'h h1');
    await submit();
    expect(screen.getByText(/deux machines différentes/)).toBeTruthy();
    expect(app.project!.tests![0].to).toMatchObject({ id: 'h2' });
  });

  it('modifier garde l’identifiant et rend le focus ; annuler ne change rien', async () => {
    await open(lab([ping('a', 'h1', 'h2')]));
    await press('Modifier le test 1');
    await pick('Service', 'web');
    await fireEvent.click(screen.getByRole('radio', { name: 'doit être bloqué' }));
    await submit();
    expect(app.project!.tests![0]).toMatchObject({ id: 'a', protocol: 'tcp', port: 80, expect: 'block' });
    expect(document.activeElement).toBe(button('Modifier le test 1'));
    await press('Modifier le test 1');
    await pick('Service', 'ssh');
    await press('Annuler');
    expect(app.project!.tests![0].port).toBe(80);
  });

  it('supprimer : focus sur la ligne suivante, champ retiré avec le dernier test', async () => {
    await open(lab([ping('a', 'h1', 'h2'), ping('b', 'h1', 'h3')]));
    await press('Supprimer le test 1');
    expect(app.project!.tests!.map((t) => t.id)).toEqual(['b']);
    expect(document.activeElement).toBe(button('Supprimer le test 1'));
    await press('Supprimer le test 1');
    expect('tests' in app.project!).toBe(false);
    expect(document.activeElement?.textContent).toBe('Tests');
  });

  it('voir le trajet : le schéma reçoit ce trajet', async () => {
    await open(lab([ping('a', 'h1', 'h2')]));
    await press('Voir le trajet du test 1');
    expect(app.view).toBe('schema');
    expect(tracing.open).toBe(true);
    expect(JSON.parse(JSON.stringify(tracing.flow))).toMatchObject({ from: { kind: 'host', id: 'h1' }, to: { id: 'h2' }, protocol: 'icmp' });
  });

  it('cent tests : ajout impossible, avec la raison, et plus de propositions', async () => {
    await open(lab(Array.from({ length: MAX_NET_TESTS }, (_, i) => ping(`t${i}`, 'h1', 'h3'))));
    expect((button('Test') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/100 tests au plus/)).toBeTruthy();
    expect(screen.queryByText(/Koala propose/)).toBeNull();
  });

  it('saisie ouverte quand la dernière place est prise : jamais un 101e test, le projet se rouvre', async () => {
    await open(lab(Array.from({ length: MAX_NET_TESTS - 1 }, (_, i) => ping(`t${i}`, 'h1', 'h3'))));
    await press('Test');
    await fireEvent.click(screen.getAllByRole('button', { name: /^Doit passer/, hidden: true })[0]);
    await tick();
    expect(app.project!.tests).toHaveLength(MAX_NET_TESTS);
    expect(screen.queryByRole('button', { name: /^Ajouter/ })).toBeNull();
  });
});

describe('panne supposée', () => {
  it('« Voir le trajet » garde la panne choisie, et n\'en montre aucune sans elle', async () => {
    await open(lab([ping('a', 'h1', 'h2')]));
    schema.broken = true;
    await press('Voir le trajet du test 1');
    expect([schema.broken, tracing.outage]).toEqual([false, null]);
    showTests();
    await tick();
    await choose('SW1 éteint');
    await press('Voir le trajet du test 1');
    expect(tracing.outage?.label).toBe('SW1 éteint');
    expect(schema.trace?.verdict).toBe('blocked');
  });

  const choose = async (label: string) => {
    const select = screen.getByLabelText('Et si…') as HTMLSelectElement;
    await fireEvent.change(select, { target: { value: [...select.options].find((o) => o.text === label)!.value } });
    await tick();
  };

  it('câble coupé : les tests qui changent sont marqués ; rien n’est enregistré', async () => {
    await open(lab([ping('a', 'h1', 'h2'), ping('b', 'h1', 'h3')]));
    const before = JSON.stringify(app.project);
    await choose('câble SW1 Gi0/1 – R1 Gi0/0 coupé');
    expect(cells()[0][5]).toMatch(/^✗ non conforme, .*bloqué.*change$/);
    expect(cells()[1][5]).toBe('✓ conforme, passe');
    expect(screen.getByText('1 test prévu conforme sur 2, 1 change avec cette panne')).toBeTruthy();
    expect(JSON.stringify(app.project)).toBe(before);
    await choose('aucune panne');
    expect(cells()[0][5]).toBe('✓ conforme, passe');
  });

  it('switch éteint : ses propres machines ne se joignent plus', async () => {
    await open(lab([ping('b', 'h1', 'h3')]));
    await choose('SW1 éteint');
    expect(cells()[0][5]).toMatch(/non conforme.*change/);
  });

  it('routeur éteint : un serveur publié n’est plus joignable d’Internet', async () => {
    const found = EXAMPLES.map((e) => e.open()).flatMap((p) => p.devices.flatMap((d) => (d.kind === 'router' && d.nat?.statics.length ? [{ p, d, s: d.nat.statics[0] }] : [])))[0];
    const t: NetTest = { id: 'a', from: { kind: 'internet' }, to: { kind: 'ip', ip: found.s.publicIp }, protocol: found.s.protocol === 'ip' ? 'icmp' : found.s.protocol, port: found.s.protocol === 'ip' ? null : found.s.publicPort, expect: 'pass' };
    await open({ ...found.p, tests: [t] });
    expect(cells()[0][5]).toMatch(/^✓/);
    await choose(`${found.d.hostname} éteint`);
    expect(cells()[0][5]).toMatch(/^✗ non conforme, bloqué change$/);
  });
});

describe('rapport', () => {
  it('copié : tableau, commande, « obtenu » vide, rappels, aucun mot de passe', async () => {
    const writeText = vi.fn(async (_: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await open(lab([ping('a', 'h1', 'h2')]));
    await press('Copier le rapport');
    const text = writeText.mock.calls[0][0];
    expect(text).toContain('Plan de tests : Test');
    expect(text).toContain('1\tH1\tH2\tping\tdoit passer\tconforme, passe\tping 192.168.20.50\t\n');
    for (const word of ['Passerelle', 'Pare-feu Windows', 'Serveurs', 'Premier ping', 'Câbles']) expect(text.split(word)).toHaveLength(2);
    expect(text).not.toMatch(/enable1|console1|vty1|secret1/);
  });

  it('imprimé : le tableau du rapport n’existe que le temps de l’impression', async () => {
    let printed = '';
    vi.stubGlobal('print', () => {
      dispatchEvent(new Event('beforeprint'));
      printed = document.querySelector('.net-report')!.textContent!;
      dispatchEvent(new Event('afterprint'));
    });
    await open(lab([ping('a', 'h1', 'h2')]));
    await press('Imprimer le rapport');
    expect(printed).toContain('ping 192.168.20.50');
    expect(printed).toContain('Pare-feu Windows');
    flushSync();
    expect(document.querySelector('.net-report')).toBeNull();
  });
});

describe('calculs', () => {
  it('aucun trajet hors de l’onglet ; renommer le projet n’en refait aucun, changer un équipement si', async () => {
    const spy = vi.spyOn(engine, 'trace');
    openProject(lab([ping('a', 'h1', 'h2'), ping('b', 'h1', 'h3')]));
    render(App);
    showPlan();
    await tick();
    expect(spy).not.toHaveBeenCalled();
    showTests();
    await tick();
    expect(spy).toHaveBeenCalledTimes(2);
    app.project!.name = 'Autre';
    await tick();
    expect(spy).toHaveBeenCalledTimes(2);
    app.project!.devices[1].hostname = 'R9';
    await tick();
    expect(spy).toHaveBeenCalledTimes(4);
  });
});

it('rapport copié : un nom hostile ne crée ni ligne ni formule dans un tableur', () => {
  const text = reportText('=1+1', 'le 25', 'R1\n=2+2 éteint', [], { devices: [], hosts: [], vlans: [] } as never);
  expect(text).not.toMatch(/^[=+@]/m);
  expect(text).toContain("Plan de tests : '=1+1");
});
