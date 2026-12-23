import { describe, expect, it } from 'vitest';
import { newHost, newRouter, newSwitch } from '../../../src/model/factories';
import type { Host, Project } from '../../../src/model/types';
import { cordsOf, hostSheet, hostSpot, plugHost, portWhy } from '../../../src/ui/schema/hosts';
import { portsFor, wiredPorts } from '../../../src/ui/schema/link-edit';
import { HOST, layout, NET, NODE } from '../../../src/ui/schema/layout';
import { validateProject } from '../../../src/validation';
import { r1, sw1, validProject } from '../../validation/helpers';

const host = (id: string, iface?: string, x: Partial<Host> = {}): Host =>
  ({ ...newHost('pc'), id, name: id.toUpperCase(), ...(iface && { link: { deviceId: 'sw1', iface } }), ...x });
const lab = (...hosts: Host[]): Project => ({ ...validProject(), hosts });

describe('brancher une machine', () => {
  it('sans VLAN demandé : premier port libre d’un VLAN ; les ports pris, par une machine ou un câble, sont sautés', () => {
    const p = lab(host('h1', 'Fa0/1'), host('h2'));
    expect(hostSpot(p, sw1(p))).toEqual({ port: 'Fa0/2', vlan: 10, enters: false });
    expect(hostSpot(p, sw1(p), 20)).toEqual({ port: 'Fa0/11', vlan: 20, enters: false });
    expect(wiredPorts(p, sw1(p))).toEqual(new Set(['Fa0/1', 'Gi0/1']));
  });

  it('un port pris par une machine n’est plus proposé pour un câble', () => {
    const p = lab(host('h1', 'Fa0/24'));
    p.devices.push({ ...newSwitch(), id: 'sw2', hostname: 'SW2', vlanIds: [10] });
    expect(portsFor(p, sw1(p), p.devices[2], 'trunk').list).not.toContain('Fa0/24');
  });

  it('VLAN plein : un port sans usage y entre, et la configuration du switch change', () => {
    const p = lab(...Array.from({ length: 10 }, (_, i) => host(`h${i}`, `Fa0/${i + 1}`)), host('neuf'));
    const spot = hostSpot(p, sw1(p), 10);
    expect(spot).toEqual({ port: 'Fa0/21', vlan: 10, enters: true });
    expect(plugHost(p, p.hosts!.at(-1)!, sw1(p), 'Fa0/21', 10, new Map())).toBe(true);
    expect(p.hosts!.at(-1)!.link).toEqual({ deviceId: 'sw1', iface: 'Fa0/21' });
    expect(cordsOf(p).at(-1)!.vlans).toEqual([10]);
    expect(validateProject(p)).toEqual([]);
  });

  it('switch sans VLAN, ou sans port : refusé, avec la raison', () => {
    const p = lab(host('h1'));
    const bare = { ...newSwitch(), id: 'sw2', hostname: 'SW2', vlanIds: [], access: [] };
    p.devices.push(bare);
    expect(hostSpot(p, bare)).toEqual({ refused: expect.stringMatching(/SW2 n’a pas encore de VLAN/) });
    sw1(p).access = [{ ports: 'Fa0/1-24,Gi0/2', vlanId: 10 }];
    p.hosts = Array.from({ length: 24 }, (_, i) => host(`h${i}`, `Fa0/${i + 1}`));
    p.hosts.push(host('g', 'Gi0/2'));
    expect(hostSpot(p, sw1(p))).toEqual({ refused: expect.stringMatching(/SW1 n’a plus de port libre/) });
  });

  it('routeur : seulement une interface libre qui a une adresse', () => {
    const p = lab(host('h1'));
    r1(p).interfaces = [];
    expect(hostSpot(p, r1(p))).toEqual({ refused: expect.stringMatching(/interface libre avec une adresse/) });
    r1(p).interfaces = [{ iface: 'Gi0/2', ip: '172.20.0.1/24', description: '' }];
    expect(hostSpot(p, r1(p))).toEqual({ port: 'Gi0/2', enters: false });
  });

  it('port précis : un trunk, un port occupé ou une interface vide sont refusés', () => {
    const p = lab(host('h1', 'Fa0/1'));
    expect(portWhy(p, sw1(p), 'Fa0/1')).toMatch(/déjà occupé/);
    expect(portWhy(p, sw1(p), 'Fa0/2')).toBeNull();
    expect(portWhy(p, sw1(p), 'Fa0/24')).toBeNull();
    sw1(p).trunks.push({ iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 1 });
    expect(portWhy(p, sw1(p), 'Gi0/2')).toMatch(/trunk/);
    r1(p).interfaces = [];
    expect(portWhy(p, r1(p), 'Gi0/2')).toMatch(/pas d’adresse/);
  });
});

describe('câbles et fiche', () => {
  it('un câble par machine branchée ; aucun vers un équipement disparu', () => {
    const p = lab(host('h1', 'fa0/1'), host('h2'), host('h3', 'Gi0/1'), host('h4', 'Fa0/2', { link: { deviceId: 'x', iface: 'Fa0/2' } }));
    expect(cordsOf(p).map((w) => [w.a.id, w.a.port, w.b.id, w.kind, w.vlans])).toEqual([['sw1', 'Fa0/1', 'h1', 'access', [10]], ['sw1', 'Gi0/1', 'h3', 'partial', []]]);
  });

  it('fiche : ce qu’on écrit dans Packet Tracer', () => {
    const p = lab(host('h1', 'Fa0/1', { dhcp: false, ip: '192.168.10.5' }), host('h2', 'Fa0/2'));
    expect(hostSheet(p, p.hosts![0])).toEqual([['IPv4 Address', '192.168.10.5'], ['Subnet Mask', '255.255.255.0'], ['Default Gateway', '192.168.10.1'], ['DNS Server', '8.8.8.8']]);
    expect(hostSheet(p, p.hosts![1])).toEqual([['IP Configuration', 'DHCP']]);
  });
});

describe('rangement', () => {
  const place = (p: Project) => layout(p, cordsOf(p), { ...NET, size: (id) => (p.hosts?.some((h) => h.id === id) ? HOST : NODE) });
  it('machines rangées sous leur switch, sans se toucher, même à 24', () => {
    for (const n of [1, 4, 5, 24]) {
      const p = lab(...Array.from({ length: n }, (_, i) => host(`h${i}`, `Fa0/${i + 1}`)));
      p.devices = [sw1(p)];
      const at = place(p);
      expect(at.size).toBe(n + 1);
      const list = p.hosts!.map((h) => at.get(h.id)!);
      for (const h of list) expect(h.y - at.get('sw1')!.y).toBeGreaterThanOrEqual(NODE.h / 2 + HOST.h / 2 + 40);
      list.forEach((a, i) => list.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) >= HOST.w + 20 || Math.abs(a.y - b.y) >= HOST.h + 20).toBe(true)));
      const width = Math.max(...list.map((h) => h.x)) - Math.min(...list.map((h) => h.x));
      expect(width).toBeLessThan(1400);
    }
  });

  it('une machine débranchée, un projet fait seulement de machines, une zone : chacune a sa place', () => {
    const p = lab(host('h1'), host('h2', 'Fa0/2', { zone: 'z' }), host('h3', 'Fa0/3', { zone: 'z' }));
    p.zones = [{ id: 'z', name: 'Salle' }];
    p.devices.push({ ...newRouter(), id: 'r2', hostname: 'R2' });
    expect([...place(p).keys()].sort()).toEqual(['h1', 'h2', 'h3', 'r1', 'r2', 'sw1']);
    p.devices = [];
    expect(place(p).size).toBe(3);
  });
});
