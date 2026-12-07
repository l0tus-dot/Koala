import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/svelte';
import App from '../../src/App.svelte';
import { app, closeProject, openProject } from '../../src/ui/state.svelte';
import { newProject, newRouter } from '../../src/model/factories';
import { HELP } from '../../src/ui/help';
import type { RouterDevice } from '../../src/model/types';

beforeEach(() => {
  closeProject();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Scénario du lycée, sans NAT : ROAS sur 3 VLAN, Gi0/1 vers le FAI. */
function lycee() {
  const p = newProject('Lycée', 'project');
  p.vlans.push(
    { id: 10, name: 'A', network: '172.16.0.192/27', gateway: '172.16.0.193' },
    { id: 20, name: 'B', network: '172.16.0.128/26', gateway: '172.16.0.129' },
    { id: 30, name: 'C', network: '172.16.0.0/25', gateway: '172.16.0.1' },
  );
  const r = newRouter('2911');
  r.interfaces = [{ iface: 'Gi0/1', ip: '203.0.113.2/30', description: '' }];
  r.roas = { iface: 'Gi0/0', vlanIds: [10, 20, 30], nativeVlan: 99, helperAddress: '' };
  r.defaultRoute = '203.0.113.1';
  p.devices.push(r);
  openProject(p);
  render(App);
}

const router = () => app.project!.devices[0] as RouterDevice;
const enable = () => fireEvent.click(screen.getByLabelText('Activer le NAT'));
const natSection = () => screen.getByText('NAT / PAT', { selector: 'summary .title' }).closest('details')!;

describe('formulaire NAT / PAT', () => {
  it('activer le NAT préremplit les 3 réseaux privés, cochés', async () => {
    lycee();
    await enable();
    expect(router().nat).toMatchObject({ pat: true, aclNumber: 1, statics: [] });
    expect([...router().nat!.sources].sort()).toEqual(['172.16.0.0/25', '172.16.0.128/26', '172.16.0.192/27']);
    const group = screen.getByRole('group', { name: 'Réseaux à traduire' });
    const boxes = within(group).getAllByRole('checkbox') as HTMLInputElement[];
    expect(boxes).toHaveLength(3);
    expect(boxes.every((b) => b.checked)).toBe(true);
  });

  it('rôle NAT par interface, « aucun » retire la clé', async () => {
    lycee();
    const select = screen.getByLabelText("Rôle NAT de l'interface 1") as HTMLSelectElement;
    expect([...select.options].map((o) => o.text)).toEqual(['aucun', 'inside (LAN)', 'outside (FAI)']);
    await fireEvent.change(select, { target: { value: 'outside' } });
    expect(router().interfaces[0].nat).toBe('outside');
    await fireEvent.change(select, { target: { value: '' } });
    expect('nat' in router().interfaces[0]).toBe(false);
  });

  it('case ROAS : sous-interfaces inside', async () => {
    lycee();
    const box = screen.getByLabelText('Sous-interfaces côté LAN (NAT inside)');
    await fireEvent.click(box);
    expect(router().roas!.natInside).toBe(true);
    await fireEvent.click(box);
    expect('natInside' in router().roas!).toBe(false);
  });

  it('ajoute un NAT statique TCP, IP publique préremplie avec l’IP outside', async () => {
    lycee();
    await fireEvent.change(screen.getByLabelText("Rôle NAT de l'interface 1"), { target: { value: 'outside' } });
    await enable();
    await fireEvent.click(screen.getByRole('button', { name: '+ NAT statique' }));
    expect((screen.getByLabelText('IP publique du NAT statique 1') as HTMLInputElement).value).toBe('203.0.113.2');
    await fireEvent.change(screen.getByLabelText('Protocole du NAT statique 1'), { target: { value: 'tcp' } });
    await fireEvent.input(screen.getByLabelText('IP locale du NAT statique 1'), { target: { value: '172.16.0.200' } });
    await fireEvent.input(screen.getByLabelText('Port local du NAT statique 1'), { target: { value: '80' } });
    await fireEvent.input(screen.getByLabelText('Port public du NAT statique 1'), { target: { value: '80' } });
    expect(router().nat!.statics).toEqual([
      { protocol: 'tcp', localIp: '172.16.0.200', localPort: 80, publicIp: '203.0.113.2', publicPort: 80 },
    ]);
    await fireEvent.click(screen.getByRole('button', { name: 'Retirer le NAT statique 1' }));
    expect(router().nat!.statics).toEqual([]);
  });

  it('protocole IP : ports masqués et vidés', async () => {
    lycee();
    await enable();
    await fireEvent.click(screen.getByRole('button', { name: '+ NAT statique' }));
    await fireEvent.input(screen.getByLabelText('Port local du NAT statique 1'), { target: { value: '80' } });
    await fireEvent.change(screen.getByLabelText('Protocole du NAT statique 1'), { target: { value: 'ip' } });
    expect(screen.queryByLabelText('Port local du NAT statique 1')).toBeNull();
    expect(screen.queryByLabelText('Port public du NAT statique 1')).toBeNull();
    expect(router().nat!.statics[0]).toMatchObject({ protocol: 'ip', localPort: null, publicPort: null });
  });

  it('décocher une source la retire ; une source libre s’ajoute et se retire', async () => {
    lycee();
    await enable();
    const group = screen.getByRole('group', { name: 'Réseaux à traduire' });
    await fireEvent.click(within(group).getByLabelText('172.16.0.0/25'));
    expect(router().nat!.sources).not.toContain('172.16.0.0/25');
    expect(router().nat!.sources).toHaveLength(2);
    await fireEvent.input(screen.getByLabelText('Réseau à traduire'), { target: { value: '10.9.0.0/16' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Ajouter le réseau' }));
    expect(router().nat!.sources).toContain('10.9.0.0/16');
    await fireEvent.click(screen.getByRole('button', { name: 'Retirer la source 3' }));
    expect(router().nat!.sources).not.toContain('10.9.0.0/16');
  });

  it('PAT et numéro d’ACL', async () => {
    lycee();
    await enable();
    await fireEvent.input(screen.getByLabelText("Numéro de l'ACL de NAT"), { target: { value: '5' } });
    expect(router().nat!.aclNumber).toBe(5);
    await fireEvent.click(screen.getByLabelText("PAT : partager l'adresse de l'interface outside"));
    expect(router().nat!.pat).toBe(false);
  });

  it('PAT décoché : ACL et sources masquées, valeurs gardées', async () => {
    lycee();
    await enable();
    await fireEvent.input(screen.getByLabelText("Numéro de l'ACL de NAT"), { target: { value: '7' } });
    await fireEvent.click(screen.getByLabelText("PAT : partager l'adresse de l'interface outside"));
    expect(screen.queryByLabelText("Numéro de l'ACL de NAT")).toBeNull();
    expect(screen.queryByRole('group', { name: 'Réseaux à traduire' })).toBeNull();
    expect(router().nat!.aclNumber).toBe(7);
    expect(router().nat!.sources).toHaveLength(3);
    await fireEvent.click(screen.getByLabelText("PAT : partager l'adresse de l'interface outside"));
    expect((screen.getByLabelText("Numéro de l'ACL de NAT") as HTMLInputElement).value).toBe('7');
  });

  it('source en double : brouillon gardé et message', async () => {
    lycee();
    await enable();
    const input = screen.getByLabelText('Réseau à traduire') as HTMLInputElement;
    await fireEvent.input(input, { target: { value: '172.16.0.0/25' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Ajouter le réseau' }));
    expect(router().nat!.sources).toHaveLength(3);
    expect(input.value).toBe('172.16.0.0/25');
    expect(screen.getByText('Ce réseau est déjà dans la liste.')).toBeTruthy();
    await fireEvent.input(input, { target: { value: '10.9.0.0/16' } });
    expect(screen.queryByText('Ce réseau est déjà dans la liste.')).toBeNull();
  });

  it('focus : nouvelle ligne de NAT statique, puis bouton d’ajout après le dernier retrait', async () => {
    lycee();
    await enable();
    const addBtn = screen.getByRole('button', { name: '+ NAT statique' });
    await fireEvent.click(addBtn);
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Protocole du NAT statique 1')));
    await fireEvent.click(screen.getByRole('button', { name: 'Retirer le NAT statique 1' }));
    await vi.waitFor(() => expect(document.activeElement).toBe(addBtn));
  });

  it('rôles NAT sans NAT : avertissement dans la section NAT', async () => {
    lycee();
    await fireEvent.change(screen.getByLabelText("Rôle NAT de l'interface 1"), { target: { value: 'outside' } });
    expect(within(natSection()).getByText(/des interfaces ont un rôle NAT, mais le NAT n'est pas activé/i)).toBeTruthy();
    expect(within(natSection()).getByText('1 avertissement', { selector: 'summary .count' })).toBeTruthy();
    await enable();
    expect(within(natSection()).queryByText(/mais le NAT n'est pas activé/)).toBeNull();
  });

  it('décocher « Activer le NAT » supprime nat du projet', async () => {
    lycee();
    await enable();
    expect(router().nat).toBeDefined();
    await enable();
    expect('nat' in router()).toBe(false);
  });

  it('rappel des rôles, puis compteur d’erreur nat-no-outside jusqu’au choix de l’outside', async () => {
    lycee();
    await enable();
    expect(within(natSection()).getByText('Indique le rôle NAT des interfaces (inside côté LAN, outside côté FAI).')).toBeTruthy();
    await fireEvent.click(screen.getByLabelText('Sous-interfaces côté LAN (NAT inside)'));
    expect(within(natSection()).queryByText(/Indique le rôle NAT/)).toBeNull();
    expect(within(natSection()).getByText('1 erreur', { selector: 'summary .count' })).toBeTruthy();
    expect(within(natSection()).getByText(/n'a pas d'interface « outside »/)).toBeTruthy();
    await fireEvent.change(screen.getByLabelText("Rôle NAT de l'interface 1"), { target: { value: 'outside' } });
    expect(within(natSection()).queryByText(/erreur/, { selector: 'summary .count' })).toBeNull();
  });

  it('les 3 aides NAT sont rendues', async () => {
    lycee();
    await enable();
    const texts = [...document.querySelectorAll('.bubble')].map((el) => el.textContent);
    for (const k of ['natRole', 'natPat', 'natStatic'] as const) expect(texts).toContain(HELP[k]);
  });
});
