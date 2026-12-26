import { describe, expect, it } from 'vitest';
import { formatIp, parseIp } from '../../src/addressing/ip';
import { newAclRule, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import { settle } from '../../src/model/memo';
import type { Acl, Device, Project, RouterDevice, SwitchDevice } from '../../src/model/types';
import { lookup, tables } from '../../src/simulation/routing';
import type { Cable, Route } from '../../src/simulation/types';
import { EXAMPLES } from '../../src/ui/examples';
import { wiresOf } from '../../src/ui/schema/wires';
import { cuts, routes, type Route as Line } from './expected/transporteur';

const rip = (d: Partial<NonNullable<RouterDevice['rip']>> = {}) => ({ excluded: [], passive: [], defaultOriginate: false, ...d });
/** Routeur : « Gi0/0 10.0.0.1/30 », ports non passifs. */
const router = (id: string, ifaces: string[], d: Partial<RouterDevice> = {}): RouterDevice => ({
  ...newRouter(), id, hostname: id, ...d,
  interfaces: ifaces.map((t) => ({ iface: t.split(' ')[0], ip: t.split(' ')[1], description: '' })),
});
const net = (...devices: Device[]): Project => ({ app: 'koala', schemaVersion: 1, name: 't', mode: 'project', vlans: [], devices });
const cable = (text: string): Cable => {
  const [a, x, b, y] = text.split(' ');
  return { id: text, a: { id: a, port: x }, b: { id: b, port: y } };
};
const show = (r: Route) => `${r.from} ${formatIp(r.ip)}/${r.prefix}${r.via === null ? '' : ` ${formatIp(r.via)}`} ${r.iface.name} ${r.metric}${r.sure ? '' : ' ?'}`;
const table = (p: Project, cables: string[], id: string) => tables(p, cables.map(cable)).get(id)!.map(show);
/** Table regroupée comme celle des attendus. */
const grouped = (rs: Route[]): Line[] => {
  const out = new Map<string, Line>();
  for (const r of rs) {
    const key = `${formatIp(r.ip)}/${r.prefix}`;
    const line = out.get(key) ?? { net: key, origin: r.from, via: [], metric: r.metric };
    if (r.via !== null) line.via.push(formatIp(r.via));
    out.set(key, line);
  }
  return sorted([...out.values()]);
};
const sorted = (ls: Line[]): Line[] => ls.map((l) => ({ ...l, via: [...l.via].sort() })).sort((a, b) => (a.net < b.net ? -1 : 1));

describe('transporteur : tables écrites à la main', () => {
  const p = EXAMPLES.find((e) => e.id === 'transporteur')!.open();
  const all = tables(p, wiresOf(p));

  it.each(Object.keys(routes))('%s', (id) => {
    expect(grouped(all.get(id)!)).toEqual(sorted(routes[id]));
    expect(all.get(id)!.every((r) => r.sure)).toBe(true);
  });

  it("switch d'accès : son réseau d'administration et sa passerelle", () => {
    expect(all.get('SW-LILLE2')!.map(show)).toEqual(['C 10.2.90.0/24 Vlan290 0', 'S 0.0.0.0/0 10.2.90.1 Vlan290 0']);
  });

  /** Adresse et premier équipement qui route de chaque machine. */
  const home: Record<string, [string, string]> = {
    'SRV-DNS': ['10.1.150.10', 'DSW-LYON'], 'SRV-SUIVI': ['10.1.150.20', 'DSW-LYON'], 'PC-DIRECTION': ['10.1.110.30', 'DSW-LYON'],
    'PC-LILLE': ['10.2.10.30', 'R-LILLE'], 'PC-NIMES': ['10.3.10.30', 'R-NIMES'], 'PC-RENNES': ['10.4.10.30', 'R-RENNES'],
  };
  const walk = (t: Map<string, Route[]>, start: string, dst: string): { path: string[]; lost: boolean } => {
    const path = [start];
    for (;;) {
      const [r] = lookup(t.get(path[path.length - 1])!, parseIp(dst)!);
      if (!r) return { path, lost: true };
      const next = r.via === null ? undefined : [...t].find(([, rs]) => rs.some((x) => x.from === 'C' && x.iface.ip === r.via))?.[0];
      if (!next) return { path, lost: false };
      path.push(next);
    }
  };

  it.each(cuts.map((c) => [c.cable.join(' '), c] as const))('câble coupé : %s', (_, c) => {
    const [a, x, b, y] = c.cable;
    const is = (e: { id: string; port: string }, id: string, port: string) => e.id === id && e.port === port;
    const wires = wiresOf(p);
    const left = wires.filter((w) => !((is(w.a, a, x) && is(w.b, b, y)) || (is(w.a, b, y) && is(w.b, a, x))));
    expect(left).toHaveLength(wires.length - 1);
    const t = tables(p, left);
    for (const { pair: [m, n], path } of c.rerouted) {
      expect(walk(t, home[m][1], home[n][0])).toEqual({ path, lost: false });
      expect(walk(t, home[n][1], home[m][0])).toEqual({ path: [...path].reverse(), lost: false });
    }
    for (const [m, n] of c.lost) expect([walk(t, home[m][1], home[n][0]).lost, walk(t, home[n][1], home[m][0]).lost]).toContain(true);
    for (const { from, at } of c.exitLost) expect(walk(t, home[from][1], '8.8.8.8')).toMatchObject({ lost: true, path: expect.arrayContaining([at]) });
    for (const { from, path } of c.exitRerouted) expect(walk(t, home[from][1], '8.8.8.8')).toEqual({ path, lost: false });
  });
});

describe('routes statiques', () => {
  const r = (d: Partial<RouterDevice>) => net(router('R', ['Gi0/0 10.0.0.1/30'], d));
  const s = (network: string, nextHop: string) => ({ network, nextHop });

  it('prochain saut connecté, puis récursif : ramené au premier voisin', () => {
    const p = r({ staticRoutes: [s('10.9.0.0/16', '10.8.0.1'), s('10.8.0.0/16', '10.0.0.2')] });
    expect(table(p, [], 'R')).toEqual(['C 10.0.0.0/30 Gi0/0 0', 'S 10.9.0.0/16 10.0.0.2 Gi0/0 0', 'S 10.8.0.0/16 10.0.0.2 Gi0/0 0']);
  });
  it('injoignable, refusé par l’IOS ou en rond : pas de route', () => {
    const p = r({ staticRoutes: [s('10.9.0.0/16', '172.16.0.1'), s('10.7.0.0/16', '10.0.0.1'), s('10.5.0.0/16', '10.6.0.1'), s('10.6.0.0/16', '10.5.0.1')], defaultRoute: '0.0.0.0' });
    expect(table(p, [], 'R')).toEqual(['C 10.0.0.0/30 Gi0/0 0']);
  });
  it('résolu seulement par la route par défaut : pas sûr', () => {
    const p = r({ staticRoutes: [s('10.9.0.0/16', '172.16.0.1')], defaultRoute: '10.0.0.2' });
    expect(table(p, [], 'R')).toEqual(['C 10.0.0.0/30 Gi0/0 0', 'S 10.9.0.0/16 10.0.0.2 Gi0/0 0 ?', 'S 0.0.0.0/0 10.0.0.2 Gi0/0 0']);
  });
  it('câble coupé : la route connectée et la statique disparaissent', () => {
    const a = router('A', ['Gi0/0 10.0.0.1/30'], { defaultRoute: '10.0.0.2' });
    a.interfaces[0].link = { deviceId: 'B', iface: 'Gi0/0' };
    const p = net(a, router('B', ['Gi0/0 10.0.0.2/30']));
    expect(table(p, ['A Gi0/0 B Gi0/0'], 'A')).toHaveLength(2);
    expect(table(p, [], 'A')).toEqual([]);
  });
});

describe('switchs', () => {
  const l3 = (d: Partial<SwitchDevice>): Project => {
    const p = net({ ...newSwitch('3560-24PS'), id: 'S', hostname: 'S', vlanIds: [10, 20], ...d });
    p.vlans = [10, 20].map((id) => ({ id, name: `V${id}`, network: `10.0.${id}.0/24`, gateway: `10.0.${id}.1` }));
    return p;
  };
  const svis = [10, 20].map((vlanId) => ({ vlanId, helperAddress: '' }));
  it('routage actif : tous ses réseaux ; ip routing oublié : administration et passerelle seulement', () => {
    const mgmt = { vlanId: 10, ip: '10.0.10.2/24', defaultGateway: '10.0.10.254' };
    const access = [{ ports: 'Fa0/1', vlanId: 10 }, { ports: 'Fa0/2', vlanId: 20 }];
    expect(table(l3({ access, mgmt, l3: { ...newSwitchL3(), svis } }), [], 'S')).toEqual(['C 10.0.10.0/24 Vlan10 0', 'C 10.0.20.0/24 Vlan20 0']);
    expect(table(l3({ access, mgmt, l3: { ...newSwitchL3(), svis, ipRouting: false, defaultRoute: '10.0.10.9' } }), [], 'S')).toEqual(['C 10.0.10.0/24 Vlan10 0', 'S 0.0.0.0/0 10.0.10.254 Vlan10 0']);
  });
});

describe('RIP', () => {
  const link = ['A Gi0/0 B Gi0/0'];
  const pair = (a: Partial<RouterDevice> = {}, b: Partial<RouterDevice> = {}) => net(
    router('A', ['Gi0/0 10.0.0.1/30', 'Gi0/1 10.1.0.1/24'], { rip: rip(), ...a }),
    router('B', ['Gi0/0 10.0.0.2/30', 'Gi0/1 10.2.0.1/24'], { rip: rip(), ...b }));
  const learned = (p: Project, id: string, cables = link) => table(p, cables, id).filter((l) => l.startsWith('R'));

  it('réseaux échangés ; sans câble, rien', () => {
    expect(learned(pair(), 'A')).toEqual(['R 10.2.0.0/24 10.0.0.2 Gi0/0 1']);
    expect(learned(pair(), 'A', [])).toEqual([]);
  });
  it('interface passive : reçoit sans émettre ; son réseau reste annoncé', () => {
    const p = pair({ rip: rip({ passive: [{ iface: 'Gi0/0', passive: true }] }) });
    expect(learned(p, 'A')).toHaveLength(1);
    expect(learned(p, 'B')).toEqual([]);
    expect(learned(pair({ rip: rip({ passive: [{ iface: 'Gi0/1', passive: true }] }) }), 'B')).toEqual(['R 10.1.0.0/24 10.0.0.1 Gi0/0 1']);
  });
  it('réseau décoché : ni échange ni annonce', () => {
    expect(learned(pair({ rip: rip({ excluded: ['10.0.0.0'] }) }), 'B')).toEqual([]);
  });
  it('statique : préférée à RIP, jamais redistribuée', () => {
    const p = pair({ staticRoutes: [{ network: '10.2.0.0/24', nextHop: '10.0.0.2' }, { network: '10.3.0.0/24', nextHop: '10.1.0.9' }] });
    expect(learned(p, 'A')).toEqual([]);
    expect(learned(p, 'B')).toEqual(['R 10.1.0.0/24 10.0.0.1 Gi0/0 1']);
  });
  it('route par défaut : émise seulement si elle existe vraiment', () => {
    const a = { rip: rip({ defaultOriginate: true }) };
    expect(learned(pair({ ...a, defaultRoute: '10.1.0.9' }), 'B')).toContain('R 0.0.0.0/0 10.0.0.1 Gi0/0 1');
    expect(learned(pair({ ...a, defaultRoute: '172.16.0.1' }), 'B')).toHaveLength(1);
  });
  it('statique dont le prochain saut est appris en RIP', () => {
    const p = pair({ staticRoutes: [{ network: '10.9.0.0/16', nextHop: '10.2.0.9' }] });
    expect(table(p, link, 'A')).toContain('S 10.9.0.0/16 10.0.0.2 Gi0/0 0');
  });
  it('ACL en entrée : UDP 520 refusé, rien n’est appris ; autorisé, tout l’est', () => {
    const acl = (port: number): Acl => ({ id: 'x', type: 'extended', naming: 'named', number: 100, name: 'X', rules: [{ ...newAclRule(), protocol: 'udp', port }] });
    const on = (port: number) => pair({ acls: [acl(port)], aclBindings: [{ aclId: 'x', iface: 'Gi0/0', direction: 'in' }] });
    expect(learned(on(53), 'A')).toEqual([]);
    expect(learned(on(53), 'B')).toHaveLength(1);
    expect(learned(on(520), 'A')).toHaveLength(1);
  });
  it('15 sauts au plus', () => {
    const p = net(...Array.from({ length: 18 }, (_, i) => router(`R${i}`, [`Gi0/0 10.0.${i}.2/24`, `Gi0/1 10.0.${i + 1}.1/24`], { rip: rip() })));
    const cables = Array.from({ length: 17 }, (_, i) => `R${i} Gi0/1 R${i + 1} Gi0/0`);
    const far = table(p, cables, 'R0').filter((l) => l.startsWith('R'));
    expect(far).toHaveLength(15);
    expect(far.at(-1)).toBe('R 10.0.16.0/24 10.0.1.2 Gi0/1 15');
  });
  it('échange par un VLAN dont le passage n’est pas sûr : routes pas sûres', () => {
    const p = pair();
    const sw = (id: string, vlanId: number): SwitchDevice => ({ ...newSwitch(), id, hostname: id, access: [{ ports: 'Fa0/1-2', vlanId }] });
    p.vlans = [10, 20].map((id) => ({ id, name: '', network: '' }));
    p.devices.push(sw('S', 10), sw('T', 20));
    expect(learned(p, 'A', ['A Gi0/0 S Fa0/1', 'S Fa0/2 T Fa0/2', 'T Fa0/1 B Gi0/0'])).toEqual(['R 10.2.0.0/24 10.0.0.2 Gi0/0 1 ?']);
  });
});

describe('lookup', () => {
  it('préfixe le plus long, tous les chemins à égalité, rien sinon', () => {
    const iface = {} as Route['iface'];
    const r = (ip: string, prefix: number, via: number): Route => ({ ip: parseIp(ip)!, prefix, from: 'S', via, iface, metric: 0, sure: true });
    const rs = [r('10.0.0.0', 8, 1), r('10.1.0.0', 16, 2), r('10.1.0.0', 16, 3)];
    expect(lookup(rs, parseIp('10.1.2.3')!).map((x) => x.via)).toEqual([2, 3]);
    expect(lookup(rs, parseIp('10.2.0.1')!).map((x) => x.via)).toEqual([1]);
    expect(lookup(rs, parseIp('8.8.8.8')!)).toEqual([]);
  });
});

it('500 routeurs en RIP : tables gardées pour le même projet et les mêmes câbles', () => {
  const n = 500;
  const ip = (k: number, host: number) => `10.${k >> 8}.${k & 255}.${host}/30`;
  // Arbre à deux branches : Gi0/0 vers le parent, Gi0/1 et Gi0/2 vers les enfants.
  const p = settle(net(...Array.from({ length: n }, (_, i) => router(`R${i}`,
    [`Gi0/0 ${ip(i, 2)}`, `Gi0/1 ${ip(2 * i + 1, 1)}`, `Gi0/2 ${ip(2 * i + 2, 1)}`], { rip: rip() }))));
  const cables = Array.from({ length: n - 1 }, (_, k) => cable(`R${k >> 1} Gi0/${(k & 1) + 1} R${k + 1} Gi0/0`));
  const start = performance.now();
  const t = tables(p, cables);
  const ms = performance.now() - start;
  expect(t.size).toBe(n);
  expect(tables(p, cables)).toBe(t);
  // Large : seulement pour voir un calcul devenu quadratique.
  expect(ms).toBeLessThan(10_000);
});
