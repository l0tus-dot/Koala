import { afterEach, beforeEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/svelte';
import { readFileSync } from 'node:fs';
import App from '../../src/App.svelte';
import { openTab, startAt } from './tab';
import { closeProject, openProject } from '../../src/ui/state.svelte';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import type { Device } from '../../src/model/types';

beforeEach(() => { closeProject(); localStorage.clear(); });
afterEach(cleanup);

function open(d: Device) {
  const p = newProject('TP', 'project');
  p.devices.push(d);
  openProject(p);
  render(App);
}

/** Message décrit par le champ : posé directement dans la ligne de cases, il ne pousse que ce qui la suit. */
const messages = (label: string | RegExp) => screen.getByLabelText(label, { selector: 'input' })
  .getAttribute('aria-describedby')!.split(' ').map((id) => document.getElementById(id)!);

it('alertes des mots de passe et de SSH : sous la ligne de cases, pas dans la colonne de leur case', async () => {
  const sw = newSwitch();
  sw.security.passwordsEnabled = true;
  sw.security.ssh.enabled = true;
  open(sw);
  for (const label of ['Mot de passe enable', 'Mot de passe console', "Mot de passe de l'utilisateur SSH"]) {
    await openTab(label.includes('SSH') ? 'ssh' : 'passwords');
    for (const m of messages(label)) expect(m.parentElement!.className).toBe('entry');
  }
});

it('aide du serveur DHCP du ROAS : sous la ligne de cases, et nomme son champ', async () => {
  const r = newRouter();
  r.roas = { iface: 'Gi0/0', vlanIds: [], helperAddress: '' };
  open(r);
  await openTab('roas');
  const [hint] = messages('Serveur DHCP (helper) du ROAS');
  expect(hint.parentElement!.className).toBe('entry');
  expect(hint.textContent).toMatch(/^Serveur DHCP/);
});

it('message au milieu d’une ligne (VLAN natif d’un trunk) : les cases suivantes restent à côté', () => {
  const css = readFileSync('src/ui/theme.css', 'utf8');
  expect(css).toMatch(/\.entry \{[^}]*grid-auto-flow: row dense/);
  // auto-fit resserrerait les cases à l'arrivée d'un message : pleine largeur, il rouvre les colonnes vides.
  expect(css).toMatch(/\.entry \{[^}]*repeat\(auto-fill,/);
});
