import { cleanup, fireEvent, screen } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newHost } from '../../src/model/factories';
import type { Host, Project, RouterDevice } from '../../src/model/types';
import { undo } from '../../src/ui/history.svelte';
import { select } from '../../src/ui/schema/schema.svelte';
import { app, closeProject } from '../../src/ui/state.svelte';
import { validProject } from '../validation/helpers';
import { installBoard, openBoard } from './schema/board';

const host = (id: string, x: Partial<Host> = {}): Host => ({ ...newHost('server'), id, name: id.toUpperCase(), ip: '', ...x });
const OLD = '192.168.10.20';
function lab(): Project {
  const p: Project = { ...validProject(), hosts: [host('srv1', { ip: OLD, link: { deviceId: 'sw1', iface: 'Fa0/1' } }), host('pc1', { kind: 'pc', dhcp: true, ip: '192.168.10.9' }), host('srv2')] };
  const r = p.devices[1] as RouterDevice;
  const rule = (src: string, dst: string) => ({ action: 'permit' as const, protocol: 'ip' as const, src: { kind: 'host' as const, ip: src }, dst: { kind: 'host' as const, ip: dst }, port: null });
  r.acls = [
    { id: 'a', name: 'EXT', type: 'extended', rules: [rule(OLD, '1.1.1.1'), rule('1.1.1.1', ` ${OLD} `), rule('2.2.2.2', '3.3.3.3')] },
    // Standard : la destination n'est pas écrite, elle ne compte pas.
    { id: 'b', name: 'STD', type: 'standard', rules: [rule('2.2.2.2', OLD)] },
  ] as unknown as RouterDevice['acls'];
  r.nat = { pat: false, aclNumber: 1, sources: [], statics: [{ protocol: 'ip', localIp: OLD, localPort: null, publicIp: '10.0.0.2', publicPort: null }] };
  return p;
}
const used = () => JSON.stringify((app.project!.devices[1] as RouterDevice).acls).split(OLD).length - 1 + Number((app.project!.devices[1] as RouterDevice).nat!.statics[0].localIp === OLD);

beforeEach(() => { localStorage.clear(); installBoard(); });
afterEach(() => { cleanup(); closeProject(); });

describe('machines par leur nom', () => {
  it('la liste propose les machines à adresse fixe, pas celles en DHCP ni sans adresse', async () => {
    await openBoard(lab());
    const options = [...document.querySelectorAll<HTMLOptionElement>('#machines option')];
    expect(options.map((o) => [o.value, o.textContent])).toEqual([[OLD, 'SRV1']]);
  });

  it('adresse changée : « Mettre à jour les 3 règles », rien avant le clic, une seule annulation', async () => {
    await openBoard(lab());
    select(['srv1']);
    flushSync();
    const field = screen.getByRole('textbox', { name: 'Adresse IP' });
    const button = () => screen.queryByRole('button', { name: /Mettre à jour/ });
    await fireEvent.focus(field);
    await fireEvent.input(field, { target: { value: '192.168.10.2' } });
    expect(button()).toBeNull();
    await fireEvent.input(field, { target: { value: '192.168.10.21' } });
    await fireEvent.blur(field);
    expect(button()!.textContent).toBe('Mettre à jour les 3 règles');
    expect(used()).toBe(4);
    // Corrigée une deuxième fois : les règles ont toujours la première adresse.
    await fireEvent.focus(field);
    await fireEvent.input(field, { target: { value: '192.168.10.22' } });
    await fireEvent.blur(field);
    await fireEvent.click(button()!);
    flushSync();
    expect(used()).toBe(1);
    expect(button()).toBeNull();
    // Le bouton disparaît : le clavier revient au champ.
    expect(document.activeElement).toBe(field);
    const r = app.project!.devices[1] as RouterDevice;
    expect([r.acls![0].rules[0].src, r.acls![0].rules[1].dst, r.nat!.statics[0].localIp]).toEqual([{ kind: 'host', ip: '192.168.10.22' }, { kind: 'host', ip: '192.168.10.22' }, '192.168.10.22']);
    undo();
    expect(used()).toBe(4);
    expect(app.project!.hosts![0].ip).toBe('192.168.10.22');
  });

  it('une autre machine garde l’ancienne adresse : les règles la visent peut-être, rien n’est proposé', async () => {
    const p = lab();
    Object.assign(p.hosts![2], { ip: OLD, dhcp: false });
    await openBoard(p);
    select(['srv1']);
    flushSync();
    const field = screen.getByRole('textbox', { name: 'Adresse IP' });
    await fireEvent.focus(field);
    await fireEvent.input(field, { target: { value: '192.168.10.21' } });
    await fireEvent.blur(field);
    expect(screen.queryByRole('button', { name: /Mettre à jour/ })).toBeNull();
  });

  it('adresse illisible ou inchangée : aucune proposition', async () => {
    await openBoard(lab());
    select(['srv1']);
    flushSync();
    const field = screen.getByRole('textbox', { name: 'Adresse IP' });
    for (const value of ['192.168.10', ` ${OLD}`]) {
      await fireEvent.focus(field);
      await fireEvent.input(field, { target: { value } });
      await fireEvent.blur(field);
      expect(screen.queryByRole('button', { name: /Mettre à jour/ })).toBeNull();
    }
  });
});
