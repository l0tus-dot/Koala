import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../src/App.svelte';
import { newHost } from '../../src/model/factories';
import type { Host, Project } from '../../src/model/types';
import { configsMemory } from '../../src/ui/motion/shared.svelte';
import { app, openProject, showConfigs } from '../../src/ui/state.svelte';
import { validProject } from '../validation/helpers';

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const host = (id: string, iface?: string, x: Partial<Host> = {}): Host =>
  ({ ...newHost('pc'), id, name: id.toUpperCase(), ...(iface && { link: { deviceId: 'sw1', iface } }), ...x });
const lab = (): Project => ({ ...validProject(), hosts: [host('h1', 'Fa0/1', { ip: '1.2.3.4', dns: '4.4.4.4' }), host('h2', 'Fa0/11', { dhcp: false, ip: '192.168.20.9', dns: '1.1.1.1' }), host('h3')] });
async function open(p: Project) {
  openProject(p);
  render(App);
  showConfigs();
  await tick();
}
const rows = (name: RegExp) => within(screen.getByRole('table', { name })).getAllByRole('row').slice(1).map((r) => [...r.querySelectorAll('td, th')].map((c) => c.textContent!.trim()));

describe('adresses des machines', () => {
  it('une ligne par machine : DHCP, adresse fixe, débranchée ; copiable', async () => {
    const writeText = vi.fn(async (_: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await open(lab());
    configsMemory.hosts = true;
    await tick();
    expect(rows(/Adresses à donner/)).toEqual([
      ['H1', 'SW1 Fa0/1', '10 Admin', 'DHCP : 192.168.10.11 à 192.168.10.254', '255.255.255.0', '192.168.10.1', '8.8.8.8'],
      ['H2', 'SW1 Fa0/11', '20 Profs', '192.168.20.9', '255.255.255.0', '192.168.20.1', '1.1.1.1'],
      ['H3', 'débranchée', '', 'DHCP', '', '', ''],
    ]);
    await fireEvent.click(screen.getByRole('button', { name: /les adresses/ }));
    const [text] = writeText.mock.calls[0];
    // Tabulations : le tableau se colle tel quel dans un tableur.
    expect(text.split('\n')[2]).toBe('H2\tSW1 Fa0/11\t20 Profs\t192.168.20.9\t255.255.255.0\t192.168.20.1\t1.1.1.1');
  });

  it('machine sur un port de routeur hors du plan : liaison routée, pas « aucun VLAN »', async () => {
    const p = lab();
    p.hosts![0].link = { deviceId: 'r1', iface: 'Gi0/1' };
    await open(p);
    expect(rows(/Câbles à brancher/).map((r) => r.slice(1))).toContainEqual(['R1 Gi0/1', 'H1', 'Routé, 10.0.0.0/30']);
  });

  it('aucune machine : pas de tableau', async () => {
    await open(validProject());
    expect(screen.queryByText(/Adresses des machines/)).toBeNull();
  });

  it('plan de câblage : les câbles des machines à cocher ; changée de port, elle n’est plus cochée', async () => {
    await open(lab());
    expect(rows(/Câbles à brancher/).map((r) => r.slice(1))).toContainEqual(['SW1 Fa0/1', 'H1', 'Accès, VLAN 10']);
    const box = () => screen.getByRole('checkbox', { name: /vers H1 branché/ }) as HTMLInputElement;
    await fireEvent.click(box());
    expect(box().checked).toBe(true);
    app.project!.hosts![0].link!.iface = 'Fa0/2';
    await tick();
    expect(box().checked).toBe(false);
  });
});
