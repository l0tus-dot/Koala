import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { RouterDevice, SwitchDevice } from '../../src/model/types';
import { alerts, app, closeProject, goToAlert, openProject, removeDevice, removeVlanUsages, selectDevice, showPlan } from '../../src/ui/state.svelte';
import { openTab, panel } from './tab';

/** Façade cliquable et réglages des ports choisis. */
beforeEach(() => { closeProject(); localStorage.clear(); });
afterEach(() => cleanup());

function open(kind: 'switch' | 'router' = 'switch', model = '3560-24PS') {
  const p = newProject('TP', 'project');
  p.vlans.push({ id: 10, name: 'Admin', network: '192.168.10.0/24' }, { id: 20, name: 'Profs', network: '192.168.20.0/24' });
  const sw = newSwitch(model) as SwitchDevice;
  sw.vlanIds = [10, 20];
  sw.access = [{ ports: 'Fa0/1-4', vlanId: 10 }];
  sw.trunks = [{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1 }];
  if (model.startsWith('3560')) sw.l3 = newSwitchL3();
  const r = newRouter('2911') as RouterDevice;
  r.interfaces = [{ iface: 'Gi0/0', ip: '10.0.0.1/30', description: '' }];
  p.devices.push(sw, r);
  openProject(p);
  if (kind === 'router') selectDevice(r.id);
  render(App);
}
const sw = () => app.project!.devices[0] as SwitchDevice;
const r = () => app.project!.devices[1] as RouterDevice;
const port = (name: string) => document.querySelector<HTMLElement>(`[data-port="${name}"]`)!;
const pressed = () => [...document.querySelectorAll<HTMLElement>('[data-port][aria-pressed="true"]')].map((b) => b.dataset.port);
const usage = (name: RegExp) => within(screen.getByRole('radiogroup', { name: /^Usage/ })).getByRole<HTMLInputElement>('radio', { name });

describe('façade', () => {
  it('un bouton par port, son état écrit en toutes lettres', () => {
    open();
    const face = screen.getByRole('group', { name: 'Façade de SW1' });
    expect(within(face).getAllByRole('button', { name: /^(Fa|Gi)0/ })).toHaveLength(26);
    expect(port('Fa0/1').getAttribute('aria-label')).toBe('Fa0/1 : VLAN 10 Admin');
    expect(port('Gi0/1').getAttribute('aria-label')).toBe('Gi0/1 : trunk');
    expect(port('Fa0/9').getAttribute('aria-label')).toBe('Fa0/9 : non configuré');
  });
  it('un port en erreur le dit', async () => {
    open();
    sw().access[0].vlanId = 77;
    await tick();
    expect(port('Fa0/1').getAttribute('aria-label')).toMatch(/erreur/);
  });
  it('un seul arrêt de tabulation, puis les flèches suivent la façade (impairs en haut, pairs en bas)', async () => {
    open();
    expect(document.querySelectorAll('[data-port][tabindex="0"]')).toHaveLength(1);
    port('Fa0/1').focus();
    const go = async (key: string, expected: string) => {
      await fireEvent.keyDown(document.activeElement!, { key });
      expect((document.activeElement as HTMLElement).dataset.port).toBe(expected);
    };
    await go('ArrowRight', 'Fa0/3');
    await go('ArrowDown', 'Fa0/4');
    await go('ArrowDown', 'Fa0/4');
    await go('ArrowLeft', 'Fa0/2');
    await go('ArrowUp', 'Fa0/1');
    await go('End', 'Gi0/2');
    await go('Home', 'Fa0/1');
  });
  it('modifier un port ne change que ce port dans la façade', async () => {
    open();
    await fireEvent.click(port('Fa0/3'));
    const seen = new Set<string>();
    const watch = new MutationObserver((list) => list.forEach((m) => {
      const el = m.target instanceof Element ? m.target : m.target.parentElement;
      seen.add(el?.closest<HTMLElement>('[data-port]')?.dataset.port ?? '?');
    }));
    watch.observe(screen.getByRole('group', { name: 'Façade de SW1' }), { subtree: true, childList: true, attributes: true, characterData: true });
    await fireEvent.click(within(panel()).getByRole('radio', { name: /20/ }));
    await tick();
    watch.disconnect();
    expect(sw().access.map((a) => `${a.ports}=${a.vlanId}`)).toEqual(['Fa0/1-2=10', 'Fa0/4=10', 'Fa0/3=20']);
    expect([...seen]).toEqual(['Fa0/3']);
  });
});

describe('réglages d’un port', () => {
  it('un clic ouvre ses réglages, un second les referme et rend la catégorie', async () => {
    open();
    await openTab('vlans');
    await fireEvent.click(port('Fa0/2'));
    expect(within(panel()).getByRole('heading').textContent).toContain('Fa0/2');
    expect(usage(/Accès/).checked).toBe(true);
    await fireEvent.click(port('Fa0/2'));
    expect(within(panel()).getByRole('heading').textContent).toContain('VLANs');
  });
  it('accès, trunk, routé, libre : les données suivent', async () => {
    open();
    await fireEvent.click(port('Gi0/2'));
    await fireEvent.click(usage(/Routé/));
    await fireEvent.input(screen.getByLabelText('IP/CIDR de Gi0/2'), { target: { value: '10.0.0.2/30' } });
    expect(sw().l3!.routedPorts).toMatchObject([{ iface: 'Gi0/2', ip: '10.0.0.2/30' }]);
    await fireEvent.click(usage(/Trunk/));
    await fireEvent.click(within(panel()).getByRole('checkbox', { name: /Profs/ }));
    expect(sw().trunks.at(-1)).toMatchObject({ iface: 'Gi0/2', allowedVlans: [10] });
    await fireEvent.click(usage(/Routé/));
    expect(screen.getByLabelText<HTMLInputElement>('IP/CIDR de Gi0/2').value).toBe('10.0.0.2/30');
    await fireEvent.click(usage(/Libre/));
    expect(sw().l3!.routedPorts).toEqual([]);
    expect(sw().trunks).toHaveLength(1);
  });
  it('pas de port routé sur un 2960', async () => {
    open('switch', '2960-24TT');
    await fireEvent.click(port('Gi0/2'));
    expect(within(panel()).queryByRole('radio', { name: /Routé/ })).toBeNull();
  });
  it('l’erreur d’une adresse s’affiche à côté du champ, et sur le port', async () => {
    open('router');
    await fireEvent.click(port('Gi0/0'));
    const ip = screen.getByLabelText('IP/CIDR de Gi0/0');
    await fireEvent.focusIn(ip);
    await fireEvent.input(ip, { target: { value: '10.0.0.999/30' } });
    await fireEvent.focusOut(ip);
    await tick(); await tick();
    const box = document.getElementById(ip.getAttribute('aria-describedby')!)!;
    expect(box.querySelector('.field-err')).toBeTruthy();
    expect(panel().contains(box)).toBe(true);
    expect(port('Gi0/0').getAttribute('aria-label')).toMatch(/erreur/);
  });
  it('routeur : adresse IP, NAT, router-on-a-stick, sans choix d’accès ni sélection multiple', async () => {
    open('router');
    await fireEvent.click(port('Gi0/1'));
    expect(within(panel()).queryByRole('radio', { name: /Accès/ })).toBeNull();
    await fireEvent.click(usage(/Adresse IP/));
    await fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Rôle NAT de Gi0/1' })).getByRole('radio', { name: /inside/ }));
    expect(r().interfaces[1]).toMatchObject({ iface: 'Gi0/1', nat: 'inside' });
    await fireEvent.click(usage(/Router-on-a-stick/));
    expect(r().roas?.iface).toBe('Gi0/1');
    await fireEvent.click(within(panel()).getByRole('button', { name: /sous-interfaces/ }));
    expect(within(panel()).getByRole('heading').textContent).toContain('Router-on-a-stick');
    await fireEvent.click(port('Gi0/0'), { ctrlKey: true });
    await fireEvent.click(port('Gi0/2'), { ctrlKey: true });
    expect(pressed()).toEqual(['Gi0/2']);
  });
});

describe('plusieurs ports à la fois', () => {
  it('Maj + clic prend une plage, Ctrl + clic ajoute ou retire un port, le VLAN vaut pour tous', async () => {
    open();
    await fireEvent.click(port('Fa0/5'));
    await fireEvent.click(port('Fa0/8'), { shiftKey: true });
    await fireEvent.click(port('Fa0/6'), { ctrlKey: true });
    await fireEvent.click(port('Fa0/12'), { ctrlKey: true });
    expect(pressed()).toEqual(['Fa0/5', 'Fa0/7', 'Fa0/8', 'Fa0/12']);
    expect(within(panel()).getByRole('heading').textContent).toContain('4 ports');
    await fireEvent.click(usage(/Accès/));
    await fireEvent.click(within(panel()).getByRole('radio', { name: /20/ }));
    expect(sw().access.map((a) => `${a.ports}=${a.vlanId}`)).toEqual(['Fa0/1-4=10', 'Fa0/5=20', 'Fa0/7-8=20', 'Fa0/12=20']);
  });
  it('sans clavier : « Plusieurs ports » ajoute à chaque toucher', async () => {
    open();
    await fireEvent.click(screen.getByRole('button', { name: 'Plusieurs ports' }));
    for (const name of ['Fa0/10', 'Fa0/11', 'Fa0/13', 'Fa0/11']) await fireEvent.click(port(name));
    expect(pressed()).toEqual(['Fa0/10', 'Fa0/13']);
  });
  it('au clavier : Maj + flèche étend, Échap désélectionne', async () => {
    open();
    await fireEvent.click(port('Fa0/5'));
    port('Fa0/5').focus();
    await fireEvent.keyDown(port('Fa0/5'), { key: 'ArrowRight', shiftKey: true });
    expect(pressed()).toEqual(['Fa0/5', 'Fa0/6', 'Fa0/7']);
    await fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(pressed()).toEqual([]);
  });
  it('« Ports libres » choisit tous ceux qui n’ont pas de réglage', async () => {
    open();
    await fireEvent.click(screen.getByRole('button', { name: /^Ports libres/ }));
    expect(pressed()).toHaveLength(21);
    expect(pressed()).not.toContain('Fa0/4');
    expect(usage(/Libre/).checked).toBe(true);
  });
  it('usages différents : rien n’est coché et c’est dit ; choisir s’applique à tous', async () => {
    open();
    await fireEvent.click(port('Fa0/1'));
    await fireEvent.click(port('Gi0/1'), { ctrlKey: true });
    expect(within(screen.getByRole('radiogroup', { name: /^Usage/ })).getAllByRole<HTMLInputElement>('radio').some((x) => x.checked)).toBe(false);
    expect(panel().textContent).toMatch(/usages différents/);
    await fireEvent.click(usage(/Trunk/));
    expect(sw().trunks.map((t) => t.iface)).toEqual(['Gi0/1', 'Fa0/1']);
    // VLAN natif et VLAN autorisés : un même changement pour les deux trunks.
    await fireEvent.input(within(panel()).getByLabelText(/^VLAN natif/), { target: { value: '99' } });
    await fireEvent.click(within(panel()).getByRole('checkbox', { name: /Admin/ }));
    expect(sw().trunks.map((t) => [t.nativeVlan, [...t.allowedVlans]])).toEqual([[99, []], [99, [20]]]);
  });
  it('plusieurs trunks : un VLAN est coché s’il passe sur tous ; le premier clic l’ajoute partout', async () => {
    open();
    sw().trunks = [{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1 }, { iface: 'Gi0/2', allowedVlans: [20, 77], nativeVlan: 1 }];
    await tick();
    await fireEvent.click(port('Gi0/1'));
    await fireEvent.click(port('Gi0/2'), { ctrlKey: true });
    const box = (name: RegExp) => within(panel()).getByRole<HTMLInputElement>('checkbox', { name });
    expect([box(/Admin/).checked, box(/Profs/).checked]).toEqual([false, false]);
    await fireEvent.click(box(/Admin/));
    expect(sw().trunks.map((t) => [...t.allowedVlans])).toEqual([[10], [10, 20, 77]]);
    expect(box(/Admin/).checked).toBe(true);
    // Un VLAN absent du plan se voit aussi s'il n'est que sur le second trunk.
    await fireEvent.click(box(/^77/));
    expect(sw().trunks.map((t) => [...t.allowedVlans])).toEqual([[10], [10, 20]]);
  });
  it('VLAN différents : aucune pastille cochée', async () => {
    open();
    sw().access.push({ ports: 'Fa0/6', vlanId: 20 });
    await tick();
    await fireEvent.click(port('Fa0/1'));
    await fireEvent.click(port('Fa0/6'), { ctrlKey: true });
    const chips = within(within(panel()).getByRole('radiogroup', { name: /^VLAN/ })).getAllByRole<HTMLInputElement>('radio');
    expect(chips.some((c) => c.checked)).toBe(false);
    await fireEvent.click(chips[1]);
    expect(sw().access.map((a) => `${a.ports}=${a.vlanId}`)).toEqual(['Fa0/2-4=10', 'Fa0/1=20', 'Fa0/6=20']);
  });
});

describe('défauts trouvés en relecture', () => {
  const search = async (text: string) => {
    const box = screen.getByRole('combobox', { name: 'Rechercher un réglage' });
    await fireEvent.input(box, { target: { value: text } });
    await fireEvent.keyDown(box, { key: 'Enter' });
    await tick();
  };

  it('chercher une plage choisit tous ses ports, focus sur le premier ; ce qui dépasse du switch est laissé', async () => {
    open();
    const box = screen.getByRole('combobox', { name: 'Rechercher un réglage' });
    await fireEvent.input(box, { target: { value: 'fa0/5-8' } });
    expect(screen.getAllByRole('option')[0].textContent).toContain('Ports Fa0/5-8');
    await search('fa0/5-8');
    expect(pressed()).toEqual(['Fa0/5', 'Fa0/6', 'Fa0/7', 'Fa0/8']);
    expect(document.activeElement).toBe(port('Fa0/5'));
    await search('Fa0/23-30');
    expect(pressed()).toEqual(['Fa0/23', 'Fa0/24']);
  });

  it('après une recherche, Maj + clic part du port trouvé', async () => {
    open();
    await fireEvent.click(port('Fa0/2'));
    await search('fa0/10');
    expect(pressed()).toEqual(['Fa0/10']);
    await fireEvent.click(port('Fa0/12'), { shiftKey: true });
    expect(pressed()).toEqual(['Fa0/10', 'Fa0/11', 'Fa0/12']);
  });

  it('port en double : le panneau montre le VLAN de la façade et son alerte', async () => {
    open();
    sw().access.push({ ports: 'Fa0/3', vlanId: 20 });
    await tick();
    expect(port('Fa0/3').getAttribute('aria-label')).toContain('VLAN 20');
    await fireEvent.click(port('Fa0/3'));
    expect(within(panel()).getByRole<HTMLInputElement>('radio', { name: /20/ }).checked).toBe(true);
    expect(panel().querySelector('.field-err')).toBeTruthy();
    await fireEvent.click(within(panel()).getByRole('radio', { name: /10/ }));
    expect(sw().access.map((a) => `${a.ports}=${a.vlanId}`)).toEqual(['Fa0/1-4=10']);
  });

  it('les réglages quittés survivent à un passage par le plan, mais pas le lien vers un équipement supprimé', async () => {
    open();
    sw().trunks[0].nativeVlan = 99;
    sw().trunks[0].link = { deviceId: r().id, iface: 'Gi0/0' };
    await tick();
    await fireEvent.click(port('Gi0/1'));
    await fireEvent.click(usage(/Libre/));
    showPlan();
    await tick();
    removeDevice(r().id);
    selectDevice(sw().id);
    await tick();
    await fireEvent.click(port('Gi0/1'));
    await fireEvent.click(usage(/Trunk/));
    expect(sw().trunks).toEqual([{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 99 }]);
  });

  it('un VLAN supprimé du plan ne revient pas avec les réglages quittés', async () => {
    open();
    sw().trunks[0].allowedVlans = [10, 20];
    sw().access = [{ ports: 'Fa0/7', vlanId: 20 }];
    r().roas = { iface: 'Gi0/1', vlanIds: [10, 20], nativeVlan: 20, helperAddress: '' };
    await tick();
    await fireEvent.click(port('Gi0/1'));
    await fireEvent.click(usage(/Libre/));
    await fireEvent.click(port('Fa0/7'));
    await fireEvent.click(usage(/Libre/));
    selectDevice(r().id);
    await tick();
    await fireEvent.click(port('Gi0/1'));
    await fireEvent.click(usage(/Libre/));
    app.project!.vlans.splice(1, 1);
    removeVlanUsages(app.project!, 20);
    await fireEvent.click(usage(/Router/));
    expect(r().roas).toEqual({ iface: 'Gi0/1', vlanIds: [10], helperAddress: '' });
    selectDevice(sw().id);
    await tick();
    await fireEvent.click(port('Gi0/1'));
    await fireEvent.click(usage(/Trunk/));
    expect(sw().trunks[0].allowedVlans).toEqual([10]);
    await fireEvent.click(port('Fa0/7'));
    await fireEvent.click(usage(/Accès/));
    expect(sw().access).toEqual([{ ports: 'Fa0/7', vlanId: 10 }]);
  });

  it('« Régler les sous-interfaces » ne perd pas le focus', async () => {
    open('router');
    await fireEvent.click(port('Gi0/1'));
    await fireEvent.click(usage(/Router/));
    const go = screen.getByRole('button', { name: 'Régler les sous-interfaces' });
    go.focus();
    await fireEvent.click(go);
    await tick();
    expect((document.activeElement as HTMLElement).dataset.cat).toBe('roas');
  });

  it('équipement seul : une alerte du plan ferme les réglages du port et va au VLAN', async () => {
    const p = newProject('Seul', 'single');
    p.vlans.push({ id: 10, name: 'A', network: 'n’importe quoi' });
    const s = newSwitch() as SwitchDevice;
    s.vlanIds = [10];
    p.devices.push(s);
    openProject(p);
    render(App);
    await fireEvent.click(port('Fa0/3'));
    goToAlert(alerts().find((a) => a.field?.startsWith('vlans[0]'))!);
    await tick();
    await tick();
    expect(pressed()).toEqual([]);
    expect(panel().querySelector('h3')!.textContent).toBe('VLANs');
    expect(panel().contains(document.activeElement)).toBe(true);
  });
});
