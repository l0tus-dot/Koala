import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { answerDialog } from './dialog-helpers';
import App from '../../src/App.svelte';
import { openTab, panel, startAt, tabOf } from './tab';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { newAcl, newNatConfig, newProject, newRouter, newSwitch } from '../../src/model/factories';
import { HELP } from '../../src/ui/help';
import { sectionOf } from '../../src/ui/devices';
import type { RouterDevice, SwitchDevice } from '../../src/model/types';

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const VLANS = [
  { id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.1' },
  { id: 20, name: 'Profs', network: '192.168.20.0/24', gateway: '192.168.20.1' },
];

/** Routeur ROAS sur Gi0/0 (VLAN 10 et 20), Gi0/1 vers le FAI. */
function lycee(setup?: (r: RouterDevice) => void) {
  const p = newProject('Lycée', 'project');
  p.vlans.push(...VLANS);
  const r = newRouter('2911');
  r.interfaces = [{ iface: 'Gi0/1', ip: '203.0.113.2/30', description: '' }];
  r.roas = { iface: 'Gi0/0', vlanIds: [10, 20], nativeVlan: 99, helperAddress: '' };
  setup?.(r);
  p.devices.push(r);
  openProject(p);
  startAt('acl');
  render(App);
}

function oneSwitch() {
  const p = newProject('Lycée', 'project');
  p.vlans.push(...VLANS);
  p.devices.push(newSwitch());
  openProject(p);
  startAt('acl');
  render(App);
}

const router = () => app.project!.devices[0] as RouterDevice;
const sw = () => app.project!.devices[0] as SwitchDevice;
const acl = (ref: string) => screen.getByRole('group', { name: `ACL ${ref}` });
const click = (name: string, root: HTMLElement = document.body) => fireEvent.click(within(root).getByRole('button', { name }));
const pick = (label: string, value: string, root: HTMLElement = document.body) =>
  fireEvent.change(within(root).getByLabelText(label), { target: { value } });

describe('formulaire ACL (routeur)', () => {
  it('style « Phrase » : les mots remplacent le libellé des listes, jamais celui d’un champ à taper', async () => {
    lycee();
    await click('+ ACL étendue');
    await pick('Protocole de la règle 1', 'tcp');
    await pick('Source de la règle 1', 'host');
    await pick('Destination de la règle 1', 'net');
    await pick('Réseau destination de la règle 1', 'other');
    await pick('Port de destination de la règle 1', 'other');
    const labels = [...document.querySelectorAll<HTMLElement>('.rule label')];
    expect(labels.map((l) => l.dataset.say).filter((say) => say !== undefined)).toEqual(['', 'le trafic', 'qui vient de', 'et qui va vers', '', 'sur le port']);
    for (const l of labels) if (document.getElementById(l.getAttribute('for')!)!.tagName === 'INPUT') expect(l.dataset.say).toBeUndefined();
  });

  it('rappel du deny implicite en tête de section', async () => {
    lycee();
    await openTab('acl');
    expect(within(panel()).getByText("Une ACL se lit de haut en bas ; tout ce qui n'est pas autorisé est refusé à la fin (deny implicite).")).toBeTruthy();
  });

  it('« + ACL étendue » crée l’ACL 100 avec permit ip any any', async () => {
    lycee();
    await click('+ ACL étendue');
    expect(router().acls).toHaveLength(1);
    expect(router().acls![0]).toMatchObject({
      type: 'extended', naming: 'numbered', number: 100,
      rules: [{ action: 'permit', protocol: 'ip', src: { kind: 'any' }, dst: { kind: 'any' }, port: null, remark: '' }],
    });
    await click('+ ACL standard');
    expect(router().acls![1]).toMatchObject({ type: 'standard', number: 10 });
  });

  it('source réseau choisie dans le plan, puis « Autre réseau… » en saisie libre ; hôte', async () => {
    lycee();
    await click('+ ACL standard');
    const g = acl('10');
    await pick('Source de la règle 1', 'net', g);
    const nets = within(g).getByLabelText('Réseau source de la règle 1') as HTMLSelectElement;
    expect([...nets.options].map((o) => o.text)).toEqual(['10 – Admin (192.168.10.0/24)', '20 – Profs (192.168.20.0/24)', 'Autre réseau…']);
    await pick('Réseau source de la règle 1', '192.168.20.0/24', g);
    expect(router().acls![0].rules[0].src).toEqual({ kind: 'net', cidr: '192.168.20.0/24' });
    await pick('Réseau source de la règle 1', 'other', g);
    await fireEvent.input(within(g).getByLabelText('CIDR source de la règle 1'), { target: { value: '10.0.0.0/8' } });
    expect(router().acls![0].rules[0].src).toEqual({ kind: 'net', cidr: '10.0.0.0/8' });
    await pick('Source de la règle 1', 'host', g);
    await fireEvent.input(within(g).getByLabelText('IP source de la règle 1'), { target: { value: '192.168.10.5' } });
    expect(router().acls![0].rules[0].src).toEqual({ kind: 'host', ip: '192.168.10.5' });
    await pick('Source de la règle 1', 'any', g);
    expect(router().acls![0].rules[0].src).toEqual({ kind: 'any' });
  });

  it('port HTTPS, puis « Autre… » 8080 ; port masqué et vidé pour icmp', async () => {
    lycee();
    await click('+ ACL étendue');
    const g = acl('100');
    expect(within(g).queryByLabelText('Port de destination de la règle 1')).toBeNull();
    await pick('Protocole de la règle 1', 'tcp', g);
    const port = within(g).getByLabelText('Port de destination de la règle 1') as HTMLSelectElement;
    expect([...port.options].map((o) => o.text)).toEqual(
      ['tous', 'HTTP (80)', 'HTTPS (443)', 'SSH (22)', 'Telnet (23)', 'DNS (53)', 'FTP (21)', 'SMTP (25)', 'Autre…']);
    await pick('Port de destination de la règle 1', '443', g);
    expect(router().acls![0].rules[0].port).toBe(443);
    await pick('Port de destination de la règle 1', 'other', g);
    await fireEvent.input(within(g).getByLabelText('Numéro de port de la règle 1'), { target: { value: '8080' } });
    expect(router().acls![0].rules[0].port).toBe(8080);
    await pick('Protocole de la règle 1', 'icmp', g);
    expect(within(g).queryByLabelText('Port de destination de la règle 1')).toBeNull();
    expect(within(g).queryByLabelText('Numéro de port de la règle 1')).toBeNull();
    expect(router().acls![0].rules[0]).toMatchObject({ protocol: 'icmp', port: null });
  });

  it('« Autre… » vide : port invalide gardé à 0, jamais « tous les ports »', async () => {
    lycee();
    await click('+ ACL étendue');
    const g = acl('100');
    await pick('Protocole de la règle 1', 'tcp', g);
    await pick('Port de destination de la règle 1', 'other', g);
    expect(router().acls![0].rules[0].port).toBe(0);
    const n = within(g).getByLabelText('Numéro de port de la règle 1') as HTMLInputElement;
    expect(n.value).toBe('');
    await fireEvent.input(n, { target: { value: '8080' } });
    await fireEvent.input(n, { target: { value: '' } });
    expect(router().acls![0].rules[0].port).toBe(0);
    expect(within(g).getByLabelText('Numéro de port de la règle 1')).toBe(n);
    await pick('Port de destination de la règle 1', '', g);
    expect(router().acls![0].rules[0].port).toBeNull();
  });

  it('destination en étendue seulement ; passer en standard garde les règles avec un rappel', async () => {
    lycee();
    await click('+ ACL étendue');
    const g = acl('100');
    await pick('Destination de la règle 1', 'host', g);
    await pick('Type', 'standard', g);
    expect(router().acls![0].type).toBe('standard');
    expect(router().acls![0].rules[0].dst).toEqual({ kind: 'host', ip: '' });
    expect(within(g).queryByLabelText('Destination de la règle 1')).toBeNull();
    expect(within(g).queryByLabelText('Protocole de la règle 1')).toBeNull();
    expect(within(g).getByText('En standard, seule la source compte.')).toBeTruthy();
  });

  it('changer de type renumérote une ACL hors plage, garde un numéro déjà dans la plage', async () => {
    lycee((r) => {
      const a = newAcl('standard', []);
      const b = newAcl('extended', [a]);
      const c = { ...newAcl('extended', [a, b]), naming: 'named' as const, name: 'WEB', number: 0 };
      const d = { ...newAcl('standard', []), number: 150 };
      r.acls = [a, b, c, d];
    });
    await pick('Type', 'standard', acl('100'));
    expect(router().acls![1]).toMatchObject({ type: 'standard', number: 11 }); // 10 est pris
    await pick('Type', 'extended', acl('10'));
    expect(router().acls![0]).toMatchObject({ type: 'extended', number: 100 });
    await pick('Type', 'standard', acl('WEB'));
    expect(router().acls![2]).toMatchObject({ type: 'standard', naming: 'named', number: 0 });
    await pick('Type', 'extended', acl('150'));
    expect(router().acls![3]).toMatchObject({ type: 'extended', number: 150 });
  });

  it('« + ACL standard » saute le numéro de l’ACL du NAT', async () => {
    lycee((r) => { r.nat = { ...newNatConfig(), aclNumber: 10, sources: ['192.168.10.0/24'] }; });
    await click('+ ACL standard');
    expect(router().acls![0].number).toBe(11);
  });

  it('passer en numérotée renumérote un numéro hors plage, garde un numéro dans la plage', async () => {
    lycee((r) => {
      const a = newAcl('standard', []);
      const b = { ...newAcl('extended', []), naming: 'named' as const, name: 'WEB', number: 0 };
      const c = { ...newAcl('standard', []), naming: 'named' as const, name: 'ADM', number: 42 };
      r.acls = [a, b, c];
    });
    await pick('Identification', 'numbered', acl('WEB'));
    expect(router().acls![1]).toMatchObject({ naming: 'numbered', number: 100 });
    await pick('Identification', 'numbered', acl('ADM'));
    expect(router().acls![2]).toMatchObject({ naming: 'numbered', number: 42 });
  });

  it('passer en numérotée saute le numéro de l’ACL du NAT', async () => {
    lycee((r) => {
      r.nat = { ...newNatConfig(), aclNumber: 10, sources: ['192.168.10.0/24'] };
      r.acls = [{ ...newAcl('standard', []), naming: 'named' as const, name: 'ADM', number: 0 }];
    });
    await pick('Identification', 'numbered', acl('ADM'));
    expect(router().acls![0]).toMatchObject({ naming: 'numbered', number: 11 });
  });

  it('une erreur de numéro est reliée au champ par aria-describedby', () => {
    lycee((r) => {
      const a = newAcl('standard', []);
      a.number = 150;
      r.acls = [a];
      r.vtyAcl = a.id;
    });
    const input = within(acl('150')).getByLabelText('Numéro');
    const id = input.getAttribute('aria-describedby')!;
    expect(document.getElementById(id)!.textContent).toMatch(/doit être un entier de 1 à 99/);
  });

  it('focus : nouvelle règle sur son action ; après retrait, règle suivante puis « + Règle »', async () => {
    lycee();
    await click('+ ACL standard');
    const g = acl('10');
    await click('+ Règle', g);
    await vi.waitFor(() => expect(document.activeElement).toBe(within(g).getByLabelText('Action de la règle 2')));
    await click('Retirer la règle 1', g);
    await vi.waitFor(() => expect(document.activeElement).toBe(within(g).getByLabelText('Action de la règle 1')));
    await click('Retirer la règle 1', g);
    await vi.waitFor(() => expect(document.activeElement).toBe(within(g).getByRole('button', { name: '+ Règle' })));
  });

  it('valeurs chargées hors listes : saisie libre affichée, et gardée pendant la frappe', async () => {
    lycee((r) => {
      const a = newAcl('extended', []);
      a.rules[0] = { ...a.rules[0], protocol: 'tcp', src: { kind: 'net', cidr: '10.0.0.0/8' }, port: 8080 };
      r.acls = [a];
    });
    const g = acl('100');
    expect((within(g).getByLabelText('Réseau source de la règle 1') as HTMLSelectElement).value).toBe('other');
    const cidr = within(g).getByLabelText('CIDR source de la règle 1');
    await fireEvent.input(cidr, { target: { value: '192.168.10.0/24' } });
    expect(within(g).getByLabelText('CIDR source de la règle 1')).toBe(cidr);
    const port = within(g).getByLabelText('Numéro de port de la règle 1');
    await fireEvent.input(port, { target: { value: '80' } });
    expect(router().acls![0].rules[0].port).toBe(80);
    expect(within(g).getByLabelText('Numéro de port de la règle 1')).toBe(port);
  });

  it('remarque limitée à 100 caractères ; port libellé « Port de destination »', () => {
    lycee((r) => {
      const a = newAcl('extended', []);
      a.rules[0].protocol = 'tcp';
      r.acls = [a];
    });
    const g = acl('100');
    expect(within(g).getByLabelText('Remarque de la règle 1').getAttribute('maxlength')).toBe('100');
    expect(within(g).getByText('Port de destination')).toBeTruthy();
  });

  it('boutons icônes : nom accessible et title identiques', () => {
    lycee((r) => { r.acls = [newAcl('extended', [])]; });
    for (const name of ['Monter la règle 1', 'Descendre la règle 1', 'Retirer la règle 1', "Supprimer l'ACL 100"]) {
      expect(screen.getByRole('button', { name }).getAttribute('title')).toBe(name);
    }
  });

  it('monter et descendre une règle change l’ordre ; le focus suit le bouton', async () => {
    lycee();
    await click('+ ACL standard');
    const g = acl('10');
    await click('+ Règle', g);
    await pick('Action de la règle 2', 'deny', g);
    expect((within(g).getByRole('button', { name: 'Monter la règle 1' }) as HTMLButtonElement).disabled).toBe(true);
    expect((within(g).getByRole('button', { name: 'Descendre la règle 2' }) as HTMLButtonElement).disabled).toBe(true);
    await click('Monter la règle 2', g);
    expect(router().acls![0].rules.map((x) => x.action)).toEqual(['deny', 'permit']);
    await vi.waitFor(() => expect(document.activeElement).toBe(within(g).getByRole('button', { name: 'Descendre la règle 1' })));
    await click('Descendre la règle 1', g);
    expect(router().acls![0].rules.map((x) => x.action)).toEqual(['permit', 'deny']);
    await vi.waitFor(() => expect(document.activeElement).toBe(within(g).getByRole('button', { name: 'Monter la règle 2' })));
    await click('Retirer la règle 1', g);
    expect(router().acls![0].rules.map((x) => x.action)).toEqual(['deny']);
  });

  it('remarque, ACL nommée', async () => {
    lycee();
    await click('+ ACL étendue');
    const g = acl('100');
    await fireEvent.input(within(g).getByLabelText('Remarque de la règle 1'), { target: { value: 'Web' } });
    await pick('Identification', 'named', g);
    await fireEvent.input(within(acl('sans nom')).getByLabelText('Nom'), { target: { value: 'FILTRE' } });
    expect(router().acls![0]).toMatchObject({ naming: 'named', name: 'FILTRE', rules: [{ remark: 'Web' }] });
    expect(screen.getByRole('button', { name: "Supprimer l'ACL FILTRE" })).toBeTruthy();
  });

  it('appliquer une ACL en entrée sur Gi0/0.20', async () => {
    lycee();
    await click('+ ACL étendue');
    const ifaces = () => screen.getByLabelText("Interface de l'application 1") as HTMLSelectElement;
    await click('+ Appliquer une ACL');
    expect([...ifaces().options].map((o) => o.value)).toEqual(['Gi0/1', 'Gi0/0.10', 'Gi0/0.20', 'Gi0/0.99']);
    await pick("Interface de l'application 1", 'Gi0/0.20');
    await pick("Sens de l'application 1", 'in');
    expect(router().aclBindings).toEqual([{ aclId: router().acls![0].id, iface: 'Gi0/0.20', direction: 'in' }]);
    await click("Retirer l'application 1");
    expect(router().aclBindings ?? []).toEqual([]);
  });

  it('application sans ACL (fichier abîmé) : « (aucune ACL) » ; ACL supprimée ou VTY introuvable : leurs libellés (M3)', () => {
    lycee((r) => {
      r.acls = [newAcl('standard', [])];
      r.aclBindings = [{ aclId: '', iface: 'Gi0/1', direction: 'in' }, { aclId: 'partie', iface: 'Gi0/1', direction: 'out' }];
      r.vtyAcl = 'partie';
    });
    const picked = (label: string) => (screen.getByLabelText(label) as HTMLSelectElement).selectedOptions[0].textContent;
    expect(picked("ACL de l'application 1")).toBe('(aucune ACL)');
    expect(picked("ACL de l'application 2")).toBe('(ACL supprimée)');
    expect(picked('ACL sur les lignes VTY')).toBe('(ACL introuvable)');
  });

  it('ACL des lignes VTY : vtyAcl = id, « aucune » retire la clé', async () => {
    lycee();
    await click('+ ACL standard');
    const select = screen.getByLabelText('ACL sur les lignes VTY') as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual(['aucune', 'ACL 10']);
    await fireEvent.change(select, { target: { value: router().acls![0].id } });
    expect(router().vtyAcl).toBe(router().acls![0].id);
    await fireEvent.change(select, { target: { value: '' } });
    expect('vtyAcl' in router()).toBe(false);
  });

  it('supprimer une ACL retire ses applications et le vtyAcl', () => {
    lycee((r) => {
      const a = newAcl('standard', []);
      const b = newAcl('extended', [a]);
      r.acls = [a, b];
      r.aclBindings = [{ aclId: a.id, iface: 'Gi0/1', direction: 'out' }, { aclId: b.id, iface: 'Gi0/1', direction: 'in' }];
      r.vtyAcl = a.id;
    });
    const keep = router().acls![1].id;
    return click("Supprimer l'ACL 10").then(() => answerDialog("Supprimer l'ACL 10")).then(() => {
      expect(router().acls!.map((x) => x.id)).toEqual([keep]);
      expect(router().aclBindings).toEqual([{ aclId: keep, iface: 'Gi0/1', direction: 'in' }]);
      expect('vtyAcl' in router()).toBe(false);
    });
  });

  it('les 3 aides ACL sont rendues', async () => {
    lycee();
    await click('+ ACL étendue');
    await click('+ Appliquer une ACL');
    const texts = [...document.querySelectorAll('.bubble')].map((el) => el.textContent);
    for (const k of ['aclType', 'aclDirection', 'aclVty'] as const) expect(texts).toContain(HELP[k]);
  });

  it('le compteur de la section reflète acl-empty', async () => {
    lycee();
    await click('+ ACL standard');
    await click('Retirer la règle 1', acl('10'));
    await openTab('acl');
    expect(tabOf('acl').textContent).not.toContain('erreur');
    await fireEvent.change(screen.getByLabelText('ACL sur les lignes VTY'), { target: { value: router().acls![0].id } });
    expect(tabOf('acl').textContent).toContain('1 erreur');
    expect(within(panel()).getByText(/n'a aucune règle écrite/)).toBeTruthy();
  });

  it('les champs ACL sont rangés dans la section acl', () => {
    expect(sectionOf('acls[0].rules[1].src')).toBe('acl');
    expect(sectionOf('aclBindings[0].iface')).toBe('acl');
    expect(sectionOf('vtyAcl')).toBe('acl');
  });
});

describe('formulaire ACL (switch 2960)', () => {
  it('seul le bouton standard, éditeur sans protocole ni destination ni port, pas d’application sur interface', async () => {
    oneSwitch();
    expect(screen.queryByRole('button', { name: '+ ACL étendue' })).toBeNull();
    expect(screen.queryByRole('button', { name: '+ ACL standard' })).toBeNull();
    await click('+ ACL standard (administration)');
    expect(sw().acls![0]).toMatchObject({ type: 'standard', number: 10 });
    const g = acl('10');
    expect(within(g).queryByLabelText('Protocole de la règle 1')).toBeNull();
    expect(within(g).queryByLabelText('Destination de la règle 1')).toBeNull();
    expect(within(g).queryByLabelText('Type')).toBeNull();
    expect(screen.queryByRole('button', { name: '+ Appliquer une ACL' })).toBeNull();
    await fireEvent.change(screen.getByLabelText('ACL sur les lignes VTY'), { target: { value: sw().acls![0].id } });
    expect(sw().vtyAcl).toBe(sw().acls![0].id);
  });

  it('ACL étendue chargée : « Convertir en ACL standard » la renumérote', async () => {
    const p = newProject('Lycée', 'project');
    const s = newSwitch();
    s.acls = [newAcl('extended', [])];
    p.devices.push(s);
    openProject(p);
    startAt('acl');
    render(App);
    expect(within(acl('100')).getByText(/ne gère que les ACL standard/)).toBeTruthy();
    await click('Convertir en ACL standard');
    expect(sw().acls![0]).toMatchObject({ type: 'standard', number: 10 });
    expect(screen.queryByRole('button', { name: 'Convertir en ACL standard' })).toBeNull();
  });
});

it('type illisible : le formulaire fait choisir le type', async () => {
  const p = newProject('Lycée', 'project');
  const r = newRouter();
  r.acls = [{ ...newAcl('standard', []), type: '', number: 110 }];
  p.devices.push(r);
  openProject(p);
  startAt('acl');
  render(App);
  const select = within(acl('110')).getByLabelText('Type') as HTMLSelectElement;
  expect(select.value).toBe('');
  expect(within(acl('110')).getByText(/le type de l'ACL 110 est illisible/i)).toBeTruthy();
  await fireEvent.change(select, { target: { value: 'extended' } });
  expect((app.project!.devices[0] as RouterDevice).acls![0]).toMatchObject({ type: 'extended', number: 110 });
  expect([...select.options].map((o) => o.value)).toEqual(['standard', 'extended']);
});

it('type illisible sur un 2960 : « Convertir en ACL standard »', async () => {
  const p = newProject('Lycée', 'project');
  const s = newSwitch();
  s.acls = [{ ...newAcl('standard', []), type: '', number: 110 }];
  p.devices.push(s);
  openProject(p);
  startAt('acl');
  render(App);
  await click('Convertir en ACL standard');
  expect((app.project!.devices[0] as SwitchDevice).acls![0]).toMatchObject({ type: 'standard', number: 10 });
});
