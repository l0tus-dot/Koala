import { describe, expect, it } from 'vitest';
import { newAcl, newAclRule, newHost, newNatConfig } from '../../src/model/factories';
import type { AclRule, Host, NetTest, Project, RouterDevice, TestEnd } from '../../src/model/types';
import { command, flowOf, outcome, suggestions } from '../../src/simulation/plan';
import type { Stop, Trace } from '../../src/simulation/types';
import { EXAMPLES } from '../../src/ui/examples';
import { validProject } from '../validation/helpers';

const pc = (id: string, iface: string, x: Partial<Host> = {}): Host => ({ ...newHost('pc'), id, name: id.toUpperCase(), link: { deviceId: 'sw1', iface }, ...x });
const srv = pc('srv', 'Fa0/11', { kind: 'server', dhcp: false, ip: '192.168.20.5' });
const lab = (): Project & { hosts: Host[] } => ({ ...validProject(), hosts: [pc('pc1', 'Fa0/1'), pc('pc2', 'Fa0/2'), srv] });
const router = (p: Project) => p.devices[1] as RouterDevice;
const end = (h: { id: string; name: string }): TestEnd => ({ kind: 'host', id: h.id, name: h.name });
const test = (x: Partial<NetTest> = {}): NetTest => ({ id: 't', from: end({ id: 'pc1', name: 'PC1' }), to: end(srv), protocol: 'icmp', port: null, expect: 'pass', ...x });
/** Applique une ACL étendue, en entrée du VLAN 10. */
function filter(p: Project, ...rules: Partial<AclRule>[]): void {
  const acl = { ...newAcl('extended', []), rules: rules.map((r) => ({ ...newAclRule(), ...r })) };
  Object.assign(router(p), { acls: [acl], aclBindings: [{ aclId: acl.id, iface: 'Gi0/0.10', direction: 'in' }] });
}
const asked = (p: Project) => suggestions(p).map((t) => [t.from, t.to].map((e) => (e.kind === 'host' ? e.name : e.kind === 'ip' ? e.ip : 'internet')).join('>') + ` ${t.protocol} ${t.port ?? ''}`.trimEnd());

const walked = { out: [], back: [], notes: [] };
const pass: Trace = { ...walked, verdict: 'pass', leaves: false };
const unknown: Trace = { ...walked, verdict: 'unknown', why: '<b>' };
const blocked = (kind: Stop['kind'], way: Stop['way'] = 'out'): Trace => ({ ...walked, verdict: 'blocked', stop: { kind, way, at: null, code: 'x', text: '<b>' } });

describe('résultat prévu', () => {
  it.each([
    ['', pass, 'todo'], ['pass', null, 'todo'], ['block', null, 'todo'],
    ['pass', pass, 'ok'], ['pass', blocked('rule'), 'ko'], ['pass', blocked('fault'), 'ko'], ['pass', unknown, 'unknown'],
    ['block', pass, 'ko'], ['block', blocked('rule'), 'ok'], ['block', blocked('isolation'), 'ok'], ['block', blocked('nat'), 'ok'],
    ['block', blocked('rule', 'back'), 'ok'], ['block', blocked('fault'), 'fault'], ['block', blocked('fault', 'back'), 'fault'], ['block', unknown, 'unknown'],
  ] as const)('attendu « %s » : cas %#', (expected, trace, state) => {
    const o = outcome(test({ expect: expected }), trace);
    expect(o.state).toBe(state);
    expect(o.text).not.toMatch(/testé|répond\b|</);
  });

  it('arrêté au retour, ou par une panne : le texte le dit', () => {
    expect(outcome(test({ expect: 'block' }), blocked('rule', 'back')).text).toContain('la demande arrive, la réponse est bloquée');
    expect(outcome(test({ expect: 'block' }), blocked('fault')).text).toContain('bloqué, mais par une panne');
    expect(outcome(test({ expect: 'block' }), blocked('rule')).text).not.toContain('réponse');
  });
});

describe('suggestions', () => {
  it('une par paire de VLAN, entre leurs premières machines, sans réponse donnée', () => {
    expect(asked(lab())).toEqual(['PC1>SRV icmp']);
    expect(suggestions(lab())[0]).toMatchObject({ expect: '', port: null });
  });

  it('serveur et port ouvert par une règle : depuis une machine que cette règle laisse passer', () => {
    const p = lab();
    const web = { protocol: 'tcp', port: 443, dst: { kind: 'host', ip: '192.168.20.5' } } as const;
    filter(p, web, { ...web, port: 0 }, { ...web, port: 80, dst: { kind: 'host', ip: '192.168.20.9' } }, { action: 'deny', protocol: 'tcp', port: 22 }, { protocol: 'tcp', port: 22 });
    // Port vide, autre adresse, règle qu'un refus précède : rien.
    expect(asked(p)).toEqual(['PC1>SRV icmp', 'PC1>SRV tcp 443']);
    router(p).aclBindings = [];
    expect(asked(p)).toEqual(['PC1>SRV icmp']);
  });

  it('NAT statique depuis Internet, et une sortie si une interface outside est écrite', () => {
    const p = lab();
    router(p).interfaces[0].nat = 'outside';
    router(p).nat = { ...newNatConfig(), statics: [
      { protocol: 'tcp', localIp: '192.168.20.5', localPort: 8080, publicIp: '203.0.113.5', publicPort: 80 },
      { protocol: 'ip', localIp: '192.168.20.5', localPort: null, publicIp: '203.0.113.6', publicPort: null },
      { protocol: 'tcp', localIp: '192.168.20.5', localPort: 1, publicIp: 'non', publicPort: 80 },
    ] };
    expect(asked(p)).toEqual(['PC1>SRV icmp', 'internet>203.0.113.5 tcp 80', 'internet>203.0.113.6 icmp', 'PC1>internet icmp']);
  });

  it('déjà au plan : plus proposée, quel que soit le nom enregistré', () => {
    const p = lab();
    p.tests = suggestions(p).map((t) => ({ ...t, to: { ...t.to, name: 'ANCIEN' } as TestEnd, expect: 'pass' }));
    expect(suggestions(p)).toEqual([]);
  });

  it('dix au plus, identifiants tous différents ; projet vide ou un seul équipement : aucune', () => {
    for (const e of EXAMPLES) {
      const list = suggestions(e.open());
      expect(list.length).toBeLessThanOrEqual(10);
      expect(new Set(list.map((t) => t.id)).size).toBe(list.length);
    }
    const p = lab();
    p.vlans = Array.from({ length: 6 }, (_, i) => ({ id: 10 + i, name: '', network: `10.0.${i}.0/24` }));
    Object.assign(p.devices[0], { access: p.vlans.map((v, i) => ({ ports: `Fa0/${i + 1}`, vlanId: v.id })) });
    p.hosts = p.vlans.map((_, i) => pc(`h${i}`, `Fa0/${i + 1}`));
    expect(suggestions(p)).toHaveLength(10);
    expect(suggestions(validProject())).toEqual([]);
    expect(suggestions({ ...lab(), mode: 'single' })).toEqual([]);
  });
});

describe('commande à taper', () => {
  it.each([
    ['icmp', null, 'ping 192.168.20.5'], ['tcp', 80, 'navigateur : http://192.168.20.5'], ['tcp', 443, 'navigateur : https://192.168.20.5'],
    ['tcp', 22, 'ssh -l <utilisateur> 192.168.20.5'], ['tcp', 23, 'telnet 192.168.20.5'], ['tcp', 3389, 'telnet 192.168.20.5 3389'],
  ] as const)('%s %s', (protocol, port, text) => expect(command(lab(), test({ protocol, port }))).toBe(text));

  it('udp : le service lui-même', () => {
    expect(command(lab(), test({ protocol: 'udp', port: 53 }))).toContain('service');
  });

  it('adresse inconnue : dite, sur une seule ligne', () => {
    const p = lab();
    p.hosts[1].name = 'PC\n2';
    expect(command(p, test({ to: end(p.hosts[1]) }))).toBe('ping <adresse de PC 2>');
    p.hosts[2].ip = 'zut';
    expect(command(p, test())).toBe('ping <adresse de SRV>');
    expect(command(p, test({ to: { kind: 'internet' } }))).toBe('ping <adresse sur Internet>');
  });

  it('test incomplet : rien', () => {
    const gone = end({ id: 'parti', name: 'X' });
    for (const x of [{ expect: '' }, { from: gone }, { to: gone }, { to: { kind: 'ip', ip: 'zut' } }, { protocol: 'tcp', port: null }] as Partial<NetTest>[]) {
      expect(command(lab(), test(x))).toBe('');
    }
  });
});

it('trajet demandé au moteur : adresses lues, null si une extrémité manque', () => {
  expect(flowOf(lab(), test({ to: { kind: 'ip', ip: '10.0.0.1' } }))).toEqual({ from: { kind: 'host', id: 'pc1' }, to: { kind: 'ip', ip: 0x0a000001 }, protocol: 'icmp', port: null });
  expect(flowOf(lab(), test({ to: end({ id: 'sw1', name: 'SW1' }) }))).toBeNull();
});

describe('gros projet et noms hostiles', () => {
  it('500 serveurs et 200 règles par ACL : des propositions en moins de deux secondes', () => {
    const p = EXAMPLES.find((x) => x.id === 'hotel')!.open();
    const base = p.hosts!;
    p.hosts = Array.from({ length: 500 }, (_, i) => ({ ...base[i % base.length], id: `h${i}`, name: `H${i}`, kind: 'server' as const, dhcp: false, ip: base[i % base.length].ip || '10.20.32.50' }));
    for (const src of [{ kind: 'any' as const }, { kind: 'host' as const, ip: '9.9.9.9' }]) {
      for (const d of p.devices) for (const a of d.acls ?? []) if (a.type === 'extended') {
        a.rules = Array.from({ length: 200 }, (_, i) => ({ action: 'permit', protocol: 'tcp', src, dst: { kind: 'any' }, port: 1000 + i, remark: '' }));
      }
      const start = performance.now();
      expect(suggestions(structuredClone(p)).length).toBeLessThanOrEqual(10);
      expect(performance.now() - start).toBeLessThan(2000);
    }
  }, 30_000);

  it('cinq VLAN et plus : le ping vers Internet reste proposé', () => {
    const p = EXAMPLES.find((x) => x.id === 'hotel')!.open();
    expect(p.vlans.length).toBeGreaterThan(4); // dix paires : sans la limite, elles prendraient toutes les places
    expect(suggestions(p).some((t) => t.to.kind === 'internet')).toBe(true);
  });

  it('un nom de machine ne glisse pas de commande dans celle à taper', () => {
    const p = EXAMPLES.find((x) => x.id === 'hotel')!.open();
    const [a, b] = p.hosts!;
    Object.assign(b, { dhcp: true, name: 'x; calc & echo > `y` $z' });
    const t = { id: 't', from: { kind: 'host' as const, id: a.id, name: a.name }, to: { kind: 'host' as const, id: b.id, name: b.name }, protocol: 'icmp' as const, port: null, expect: 'pass' as const };
    expect(command(p, t)).toBe('ping <adresse de x calc echo y z>');
  });
});
