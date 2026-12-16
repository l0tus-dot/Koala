import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import App from '../../src/App.svelte';
import { startAt } from './tab';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { newNatConfig, newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { Project, SwitchDevice } from '../../src/model/types';
import { validateProject } from '../../src/validation';

beforeEach(() => { closeProject(); localStorage.clear(); });
afterEach(cleanup);

/** Plan : 15 et 30 complets (passerelle en fin ou en début de réseau), 7 sans passerelle, 8 sans réseau. */
function open(edit: (sw: SwitchDevice, p: Project) => void = () => {}) {
  const p = newProject('TP', 'project');
  p.vlans.push(
    { id: 15, name: 'Admin', network: '192.168.1.128/27', gateway: '192.168.1.158' },
    { id: 30, name: 'Test', network: '192.168.30.0/24', gateway: '192.168.30.1' },
    { id: 7, name: 'SansGw', network: '10.7.0.0/24' },
    { id: 8, name: 'SansReseau', network: '' },
  );
  const sw = newSwitch() as SwitchDevice;
  sw.vlanIds = [15, 30];
  // Un port par VLAN : l'administration peut monter (sinon mgmt-svi-down, testé ailleurs).
  sw.access = [{ ports: 'Fa0/1', vlanId: 15 }, { ports: 'Fa0/2', vlanId: 30 }];
  p.devices.push(sw);
  edit(sw, p);
  openProject(p);
  startAt('mgmt');
  render(App);
}
const toggle = () => fireEvent.click(screen.getByLabelText(/Donner une adresse IP au switch/));
const pick = async (name: RegExp) => {
  const chip = [...document.querySelectorAll('.vlan-radios .chip')].find((c) => name.test(c.textContent!))!;
  await fireEvent.click(chip.querySelector('input')!);
  await tick();
};
const ip = () => screen.getByLabelText('Adresse IP/CIDR') as HTMLInputElement;
const gateway = () => screen.getByLabelText('Passerelle par défaut') as HTMLInputElement;
const values = () => [ip().value, gateway().value];

describe('administration préremplie selon le VLAN', () => {
  it('activée, puis autre VLAN : première adresse libre, masque et passerelle du plan, sans alerte', async () => {
    open();
    await toggle();
    expect(values()).toEqual(['192.168.1.129/27', '192.168.1.158']);
    await pick(/Test/);
    expect(values()).toEqual(['192.168.30.2/24', '192.168.30.1']);
    expect(validateProject($project()).filter((a) => a.field?.startsWith('mgmt'))).toEqual([]);
  });

  it('adresses déjà prises par un autre équipement : sautées', async () => {
    open((_, p) => {
      const other = newSwitch() as SwitchDevice;
      other.mgmt = { vlanId: 15, ip: '192.168.1.129/27', defaultGateway: '' };
      const r = newRouter();
      r.interfaces.push({ iface: 'Gi0/0', ip: '192.168.1.130/27', description: '' } as (typeof r.interfaces)[number]);
      p.devices.push(other, r);
    });
    await toggle();
    expect(ip().value).toBe('192.168.1.131/27');
  });

  it('saisie valable dans le VLAN choisi : gardée ; saisie d’un VLAN quitté : retrouvée en y revenant', async () => {
    open((sw) => { sw.mgmt = { vlanId: 15, ip: '192.168.30.77/24', defaultGateway: '' }; });
    await pick(/Test/);
    expect(values()).toEqual(['192.168.30.77/24', '192.168.30.1']);
    await pick(/Admin/);
    expect(values()).toEqual(['192.168.30.77/24', '192.168.1.158']);
    await pick(/Test/);
    expect(values()).toEqual(['192.168.30.77/24', '192.168.30.1']);
  });

  it('saisie incomplète ou hors du réseau : retrouvée aussi, pour être finie', async () => {
    open();
    await toggle();
    for (const typed of ['192.168.1.140', '192.168.2.140/27']) {
      await fireEvent.input(ip(), { target: { value: typed } });
      await pick(/Test/);
      expect(ip().value).toBe('192.168.30.2/24');
      await pick(/Admin/);
      expect(values()).toEqual([typed, '192.168.1.158']);
    }
  });

  it('saisie faite avant de choisir son VLAN : retrouvée après un passage par d’autres VLAN', async () => {
    open();
    await toggle();
    await fireEvent.input(ip(), { target: { value: '192.168.30.77/24' } });
    await fireEvent.input(gateway(), { target: { value: '192.168.30.9' } });
    for (const name of [/Test/, /SansGw/, /Test/]) await pick(name);
    expect(values()).toEqual(['192.168.30.77/24', '192.168.30.9']);
  });

  it('réseau du VLAN changé entre-temps : saisie qui n’y est plus remplacée, saisie qui y est gardée', async () => {
    open();
    await toggle();
    await fireEvent.input(ip(), { target: { value: '192.168.1.140/27' } });
    await pick(/Test/);
    Object.assign(app.project!.vlans[0], { network: '10.0.15.0/24', gateway: '10.0.15.254' });
    await pick(/Admin/);
    expect(values()).toEqual(['10.0.15.1/24', '10.0.15.254']);
    await pick(/SansReseau/);
    await fireEvent.input(ip(), { target: { value: '172.16.0.5/16' } });
    await pick(/Admin/);
    app.project!.vlans[3].network = '172.16.0.0/16';
    await pick(/SansReseau/);
    expect(ip().value).toBe('172.16.0.5/16');
  });

  it('proposition gardée d’un VLAN à l’autre (même réseau) : recalculée quand le plan change', async () => {
    open((_, p) => Object.assign(p.vlans[1], { network: '192.168.1.128/27', gateway: '192.168.1.158' }));
    await toggle();
    await pick(/Test/);
    await pick(/SansGw/);
    app.project!.vlans[1].gateway = '192.168.1.129';
    await pick(/Test/);
    expect(values()).toEqual(['192.168.1.130/27', '192.168.1.129']);
  });

  it('réseau du VLAN changé : la saisie en cours, valable dans le nouveau, l’emporte sur la proposition', async () => {
    open();
    await toggle();
    await fireEvent.input(ip(), { target: { value: '192.168.1.140/27' } });
    await pick(/SansGw/);
    Object.assign(app.project!.vlans[0], { network: '10.7.0.0/24', gateway: '10.7.0.254' });
    await fireEvent.input(ip(), { target: { value: '10.7.0.50/24' } });
    await pick(/Admin/);
    expect(values()).toEqual(['10.7.0.50/24', '10.7.0.254']);
  });

  it('réseau du VLAN retouché ou changé : une saisie incomplète est retrouvée, pour être finie', async () => {
    open();
    await toggle();
    await fireEvent.input(ip(), { target: { value: '192.168.1.140' } });
    await fireEvent.input(gateway(), { target: { value: '192.168.1.' } });
    for (const network of ['192.168.1.128/27 ', '192.168.1.0/24']) {
      await pick(/Test/);
      app.project!.vlans[0].network = network;
      await pick(/Admin/);
      expect(values()).toEqual(['192.168.1.140', '192.168.1.']);
    }
  });

  it('saisie incomplète finie après un passage par un VLAN sans réseau : le brouillon n’y reste pas', async () => {
    open();
    await toggle();
    const type = async (a: string, g: string) => {
      await fireEvent.input(ip(), { target: { value: a } });
      await fireEvent.input(gateway(), { target: { value: g } });
    };
    await type('192.168.1.140', '192.168.1.');
    await pick(/SansReseau/);
    await pick(/Admin/);
    await type('192.168.1.140/27', '192.168.1.158');
    await pick(/SansReseau/);
    expect(values()).toEqual(['', '']);
  });

  it('valeur proposée, puis plan modifié : recalculée au retour, pas ressortie périmée', async () => {
    open();
    await toggle();
    await pick(/Test/);
    app.project!.vlans[0].gateway = '192.168.1.129';
    await pick(/Admin/);
    expect(values()).toEqual(['192.168.1.130/27', '192.168.1.129']);
  });

  it('deux VLAN de même numéro : cliquer sur le second ne remplace pas la saisie', async () => {
    open((sw, p) => {
      p.vlans.push({ id: 15, name: 'Doublon', network: '10.9.9.0/24' });
      sw.mgmt = { vlanId: 15, ip: '192.168.1.14', defaultGateway: '' };
    });
    await pick(/Doublon/);
    expect(values()).toEqual(['192.168.1.14', '']);
  });

  it('pool DHCP : adresse prise dans ses exclusions, sinon elle pourrait être distribuée', async () => {
    open((_, p) => {
      const r = newRouter();
      r.dhcp.push({ vlanId: 15, dns: '192.168.1.151', domainName: '', excluded: [{ from: '192.168.1.1', to: '192.168.1.20' }, { from: '192.168.1.150', to: '192.168.1.158' }] });
      p.devices.push(r);
    });
    await toggle();
    expect(ip().value).toBe('192.168.1.150/27');
    expect(validateProject($project()).map((a) => a.code)).not.toContain('dhcp-fixed-not-excluded');
  });

  it('DNS, relais DHCP, serveur du NAT et prochain saut : jamais proposés au switch', async () => {
    open((_, p) => {
      const r = newRouter();
      r.dhcp.push({ vlanId: 30, dns: '192.168.1.129', domainName: '', excluded: [] });
      r.roas = { iface: 'Gi0/0', vlanIds: [], helperAddress: '192.168.1.130' };
      r.nat = { ...newNatConfig(), statics: [{ protocol: 'ip', localIp: '192.168.1.131', localPort: null, publicIp: '', publicPort: null }] };
      r.staticRoutes.push({ network: '10.0.0.0/8', nextHop: '192.168.1.132' });
      r.defaultRoute = '192.168.1.133';
      p.devices.push(r);
    });
    await toggle();
    expect(ip().value).toBe('192.168.1.134/27');
  });

  it('plus de 8 VLAN (liste déroulante) : prérempli aussi', async () => {
    open((_, p) => { for (let i = 0; i < 6; i++) p.vlans.push({ id: 100 + i, name: '', network: '' }); });
    await toggle();
    const select = screen.getByLabelText("VLAN d'administration") as HTMLSelectElement;
    expect(select.tagName).toBe('SELECT');
    await fireEvent.change(select, { target: { value: '30' } });
    expect(values()).toEqual(['192.168.30.2/24', '192.168.30.1']);
  });

  it('VLAN absent du plan remplacé dans la liste : les pastilles qui prennent sa place reçoivent le focus', async () => {
    open((sw) => { sw.mgmt = { vlanId: 999, ip: '', defaultGateway: '' }; });
    const select = screen.getByLabelText("VLAN d'administration") as HTMLSelectElement;
    select.focus();
    select.selectedIndex = 1;
    await fireEvent.change(select);
    await tick();
    await tick();
    expect((document.activeElement as HTMLInputElement).type).toBe('radio');
    expect((document.activeElement as HTMLInputElement).checked).toBe(true);
  });

  it('VLAN sans passerelle ou sans réseau : les valeurs de l’ancien VLAN ne restent pas, les autres oui', async () => {
    open();
    await toggle();
    await pick(/SansGw/);
    expect(values()).toEqual(['10.7.0.1/24', '']);
    await pick(/Admin/);
    await pick(/SansReseau/);
    expect(values()).toEqual(['', '']);
    await fireEvent.input(ip(), { target: { value: '172.16.0.5/16' } });
    await pick(/Admin/);
    await pick(/SansReseau/);
    expect(ip().value).toBe('172.16.0.5/16');
  });

  it('aucune adresse libre : laissée vide', async () => {
    open((_, p) => {
      p.vlans[0].network = '192.168.1.128/30';
      p.vlans[0].gateway = '192.168.1.129';
      const other = newSwitch() as SwitchDevice;
      other.mgmt = { vlanId: 15, ip: '192.168.1.130/30', defaultGateway: '' };
      p.devices.push(other);
    });
    await toggle();
    expect(values()).toEqual(['', '192.168.1.129']);
  });

  it('passerelle du plan hors du réseau : pas recopiée', async () => {
    open((_, p) => { p.vlans[0].gateway = '192.168.1.1'; });
    await toggle();
    expect(values()).toEqual(['192.168.1.129/27', '']);
  });

  it('routage actif sur un 3560 : passerelle laissée vide, elle serait ignorée', async () => {
    open((sw) => Object.assign(sw, { model: '3560-24PS', l3: newSwitchL3() }));
    await toggle();
    expect(values()).toEqual(['192.168.1.129/27', '']);
  });

  it('ouvrir un projet ne change rien tant qu’aucun VLAN n’est choisi', () => {
    open((sw) => { sw.mgmt = { vlanId: 15, ip: '', defaultGateway: '19.168.1.158' }; });
    expect(values()).toEqual(['', '19.168.1.158']);
  });
});

const $project = () => JSON.parse(JSON.stringify(app.project)) as Project;
