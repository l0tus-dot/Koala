import { describe, expect, it } from 'vitest';
import { newRouter, newSwitchL3 } from '../../src/model/factories';
import type { Project } from '../../src/model/types';
import { generateDevice } from '../../src/generators/cisco-ios';
import { r1, sw1, validProject, withDefect } from './helpers';

/** R1 : Gi0/1 en 10.0.0.1/30, sous-interfaces 192.168.10.1/24 et 192.168.20.1/24. */
const check = (mutate: (p: Project) => void) => withDefect(mutate).map((a) => [a.level, a.code, a.field]);
const hop = (nextHop: string, network = '172.30.0.0/16') => check((p) => { r1(p).staticRoutes = [{ network, nextHop }]; });
const def = (ip: string) => check((p) => { r1(p).defaultRoute = ip; });

describe('prochain saut', () => {
  it("adresse de l'équipement : erreur", () => {
    expect(hop('10.0.0.1')).toEqual([['error', 'next-hop-self', 'staticRoutes[0].nextHop']]);
    expect(hop('192.168.20.1')).toEqual([['error', 'next-hop-self', 'staticRoutes[0].nextHop']]);
    expect(def('10.0.0.1')).toEqual([['error', 'next-hop-self', 'defaultRoute']]);
  });

  it("pas une adresse d'hôte : erreur, sans alerte « injoignable » en plus", () => {
    for (const ip of ['0.0.0.0', '127.0.0.1', '224.0.0.5', '255.255.255.255', '10.0.0.0', '10.0.0.3', '192.168.10.255']) {
      expect([ip, hop(ip)]).toEqual([ip, [['error', 'next-hop-invalid', 'staticRoutes[0].nextHop']]]);
      expect([ip, def(ip)]).toEqual([ip, [['error', 'next-hop-invalid', 'defaultRoute']]]);
    }
  });

  it('dans un réseau connecté : rien ; ailleurs : avertissement', () => {
    for (const ip of ['10.0.0.2', '192.168.10.9']) expect([hop(ip), def(ip)]).toEqual([[], []]);
    expect(hop('10.9.9.9')).toEqual([['warning', 'next-hop-unreachable', 'staticRoutes[0].nextHop']]);
    expect(def('10.9.9.9')).toEqual([['warning', 'next-hop-unreachable', 'defaultRoute']]);
  });

  it('joignable par une autre route (récursive) : rien ; par elle-même ou en boucle : avertissement', () => {
    expect(check((p) => { r1(p).staticRoutes = [{ network: '10.9.9.0/24', nextHop: '10.0.0.2' }]; r1(p).defaultRoute = '10.9.9.9'; })).toEqual([]);
    expect(check((p) => {
      r1(p).staticRoutes = [{ network: '10.8.0.0/16', nextHop: '10.9.0.1' }, { network: '10.9.0.0/16', nextHop: '10.0.0.2' }];
    })).toEqual([]);
    expect(hop('10.9.9.9', '10.9.9.0/24')).toEqual([['warning', 'next-hop-unreachable', 'staticRoutes[0].nextHop']]);
    expect(check((p) => {
      r1(p).staticRoutes = [{ network: '10.8.0.0/16', nextHop: '10.9.0.1' }, { network: '10.9.0.0/16', nextHop: '10.8.0.1' }];
    })).toHaveLength(2);
  });

  it('RIP annoncé : il peut apprendre le réseau, rien', () => {
    expect(check((p) => { r1(p).rip = { excluded: [], passive: [], defaultOriginate: false }; r1(p).defaultRoute = '10.9.9.9'; })).toEqual([]);
  });

  it("réseau saisi mais non écrit, ou adresse illisible : l'autre alerte suffit", () => {
    const only = (mutate: (p: Project) => void) => check(mutate).map(([, code]) => code).filter((c) => String(c).startsWith('next-hop'));
    expect(only((p) => { r1(p).interfaces[0].ip = '10.0.0.0/30'; r1(p).defaultRoute = '10.0.0.2'; })).toEqual([]);
    expect(only((p) => { r1(p).interfaces[0].ip = '10.0.0.1'; r1(p).defaultRoute = '10.0.0.2'; })).toEqual([]);
    expect(only((p) => { p.vlans[1].gateway = ''; r1(p).defaultRoute = '192.168.20.9'; })).toEqual([]);
    expect(only((p) => { p.vlans[1].network = ''; r1(p).defaultRoute = '192.168.20.9'; })).toEqual([]);
    expect(only((p) => { r1(p).staticRoutes = [{ network: 'x', nextHop: '9.9.9.9' }, { network: '10.0.0.0/8', nextHop: '' }]; })).toEqual([]);
  });

  it('3560 : champs préfixés par l3 ; rien sans routage IP', () => {
    const l3 = (p: Project) => {
      const s = sw1(p);
      s.model = '3560-24PS';
      s.l3 = { ...newSwitchL3(), defaultRoute: '10.9.9.9', staticRoutes: [{ network: '172.30.0.0/16', nextHop: '192.168.10.2' }] };
      s.mgmt!.defaultGateway = '';
    };
    expect(check(l3)).toEqual([
      ['error', 'next-hop-self', 'l3.staticRoutes[0].nextHop'], ['warning', 'next-hop-unreachable', 'l3.defaultRoute']]);
    expect(check((p) => { l3(p); sw1(p).l3!.ipRouting = false; }).map(([, c]) => c)).toEqual(['l3-routing-off']);
  });

  it('routeur sans interface : un seul avertissement', () => {
    expect(check((p) => {
      const r = newRouter();
      Object.assign(r, { id: 'r9', hostname: 'R9', defaultRoute: '10.0.0.2' });
      // Sans SSH : un routeur sans adresse et avec SSH aurait aussi ssh-unreachable (testé ailleurs).
      r.security = { ...r1(p).security, ssh: { ...r1(p).security.ssh, enabled: false } };
      p.devices.push(r);
    })).toEqual([['warning', 'next-hop-unreachable', 'defaultRoute']]);
  });
});

describe('destination', () => {
  it('multicast ou réservée : avertissement', () => {
    for (const net of ['224.0.0.0/4', '239.1.1.0/24', '240.0.0.0/4']) {
      expect(hop('10.0.0.2', net)).toEqual([['warning', 'route-multicast', 'staticRoutes[0].network']]);
    }
    expect(hop('10.0.0.2', '0.0.0.0/0')).toEqual([]);
  });
});

describe('audit I3 : route refusée par l’IOS, non écrite', () => {
  const lines = (mutate: (p: Project) => void) => {
    const p = validProject();
    mutate(p);
    return generateDevice(p, r1(p)).find((b) => b.id === 'routes')!.lines;
  };

  it('prochain saut sur l’équipement lui-même ou 0.0.0.0 : la route n’est pas écrite', () => {
    expect(lines((p) => { r1(p).staticRoutes = [{ network: '172.30.0.0/16', nextHop: '10.0.0.1' }]; })).toEqual([]);
    expect(lines((p) => { r1(p).staticRoutes = [{ network: '172.30.0.0/16', nextHop: '0.0.0.0' }]; })).toEqual([]);
    expect(lines((p) => { r1(p).defaultRoute = '192.168.20.1'; })).toEqual([]);
    expect(lines((p) => { r1(p).defaultRoute = '0.0.0.0'; })).toEqual([]);
    expect(lines((p) => { r1(p).defaultRoute = '10.0.0.2'; })).toEqual(['ip route 0.0.0.0 0.0.0.0 10.0.0.2']);
  });

  it('3560 : l’adresse d’une SVI de routage compte comme la sienne', () => {
    const p = validProject();
    const sw = sw1(p);
    sw.model = '3560-24PS';
    sw.l3 = { ...newSwitchL3(), svis: [{ vlanId: 20, helperAddress: '' }], defaultRoute: '192.168.20.1' };
    expect(generateDevice(p, sw).find((b) => b.id === 'routes')!.lines).toEqual([]);
  });

  it('le message dit que la route ne sera pas écrite', () => {
    const msg = (mutate: (p: Project) => void) => withDefect(mutate).map((a) => a.message);
    expect(msg((p) => { r1(p).defaultRoute = '10.0.0.1'; })[0]).toContain('ne sera pas écrite');
    expect(msg((p) => { r1(p).staticRoutes = [{ network: '172.30.0.0/16', nextHop: '0.0.0.0' }]; })[0]).toContain('ne sera pas écrite');
  });

  it('une route non écrite ne rend pas une autre route joignable', () => {
    expect(check((p) => {
      r1(p).staticRoutes = [{ network: '172.30.0.0/16', nextHop: '10.0.0.1' }, { network: '172.31.0.0/16', nextHop: '172.30.0.9' }];
    }).map((x) => x[1])).toEqual(['next-hop-self', 'next-hop-unreachable']);
  });
});

describe('audit M1 : réseau de route avec des bits d’hôte', () => {
  it('network-misaligned : avertissement, la route est écrite avec l’adresse du réseau', () => {
    const a = withDefect((p) => { r1(p).staticRoutes = [{ network: '172.30.0.7/16', nextHop: '10.0.0.2' }]; });
    expect(a.map((x) => [x.level, x.code, x.field])).toEqual([['warning', 'network-misaligned', 'staticRoutes[0].network']]);
    expect(a[0].message).toContain('172.30.0.0/16');
    expect(hop('10.0.0.2', '172.30.0.0/16')).toEqual([]);
  });
});
