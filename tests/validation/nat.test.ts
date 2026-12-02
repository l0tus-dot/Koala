import { describe, expect, it } from 'vitest';
import { newProject, newRouter } from '../../src/model/factories';
import type { NatStatic, Project, RouterDevice } from '../../src/model/types';
import { validateProject } from '../../src/validation';
import type { Alert } from '../../src/validation';

function lycee(): { p: Project; r: RouterDevice } {
  const p = newProject('Lycée', 'project');
  p.vlans = [
    { id: 10, name: 'A', network: '172.16.0.192/27', gateway: '172.16.0.193' },
    { id: 20, name: 'B', network: '172.16.0.128/26', gateway: '172.16.0.129' },
    { id: 30, name: 'C', network: '172.16.0.0/25', gateway: '172.16.0.1' },
  ];
  const r = newRouter('2911');
  r.id = 'r1';
  r.hostname = 'R1';
  r.interfaces = [{ iface: 'Gi0/1', ip: '203.0.113.2/30', description: '', nat: 'outside' }];
  r.roas = { iface: 'Gi0/0', vlanIds: [10, 20, 30], nativeVlan: 99, helperAddress: '', natInside: true };
  r.defaultRoute = '203.0.113.1';
  r.nat = {
    pat: true, aclNumber: 1,
    sources: ['172.16.0.0/25', '172.16.0.128/26', '172.16.0.192/27'],
    statics: [{ protocol: 'tcp', localIp: '172.16.0.200', localPort: 80, publicIp: '203.0.113.2', publicPort: 80 }],
  };
  r.security.enableSecret = 'enable1';
  r.security.consolePassword = 'console1';
  r.security.vtyPassword = 'vty1';
  r.security.ssh = { ...r.security.ssh, enabled: true, userSecret: 'secret1' };
  p.devices = [r];
  return { p, r };
}

const stat = (o: Partial<NatStatic>): NatStatic =>
  ({ protocol: 'ip', localIp: '172.16.0.200', localPort: null, publicIp: '203.0.113.5', publicPort: null, ...o });
const codes = (a: Alert[]) => a.map((x) => x.code);
function defect(mutate: (r: RouterDevice, p: Project) => void): Alert[] {
  const { p, r } = lycee();
  mutate(r, p);
  return validateProject(p);
}

describe('contrôles NAT', () => {
  it('un projet NAT valide ne donne aucune alerte', () => {
    expect(validateProject(lycee().p)).toEqual([]);
  });

  it('un routeur sans nat ne déclenche aucune règle NAT', () => {
    const a = defect((r) => { r.nat = undefined; r.interfaces[0].nat = undefined; delete r.roas!.natInside; });
    expect(codes(a).filter((c) => c.startsWith('nat-'))).toEqual([]);
  });

  it('nat-roles-without-nat : rôles NAT posés, NAT désactivé', () => {
    const a = defect((r) => { r.nat = undefined; });
    expect(codes(a)).toEqual(['nat-roles-without-nat']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'r1', field: 'nat' });
    expect(a[0].message).toBe("R1 : des interfaces ont un rôle NAT, mais le NAT n'est pas activé : les lignes « ip nat inside/outside » seront écrites sans traduction.");
    expect(codes(defect((r) => { r.nat = undefined; r.interfaces[0].nat = undefined; }))).toEqual(['nat-roles-without-nat']);
  });

  it('nat-empty : NAT activé sans PAT ni statique (avec ou sans rôles)', () => {
    const a = defect((r) => { r.nat!.pat = false; r.nat!.statics = []; });
    expect(codes(a)).toEqual(['nat-roles-without-nat', 'nat-empty']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'r1', field: 'nat' });
    expect(a[0].message).toBe("R1 : des interfaces ont un rôle NAT, mais le NAT ne traduit rien : les lignes « ip nat inside/outside » seront écrites sans traduction.");
    expect(a[1]).toMatchObject({ level: 'warning', deviceId: 'r1', field: 'nat' });
    expect(a[1].message).toBe('R1 : NAT activé sans PAT ni NAT statique : rien ne sera traduit.');
    const b = defect((r) => { r.nat!.pat = false; r.nat!.statics = []; r.interfaces[0].nat = undefined; delete r.roas!.natInside; });
    expect(codes(b)).toEqual(['nat-empty']);
  });

  it('nat-no-outside (interface outside retirée), sans validation-internal', () => {
    const a = defect((r) => { r.interfaces[0].nat = undefined; });
    expect(codes(a)).toEqual(['nat-no-outside']);
    expect(a[0]).toMatchObject({ level: 'error', deviceId: 'r1', field: 'nat' });
  });

  it('nat-no-outside (interface supprimée)', () => {
    // La route par défaut passait par cette interface : elle est signalée aussi.
    expect(codes(defect((r) => { r.interfaces = []; }))).toEqual(['nat-no-outside', 'next-hop-unreachable']);
  });

  it('nat-no-outside aussi avec des statiques seules', () => {
    const a = defect((r) => { r.nat!.pat = false; r.interfaces[0].nat = undefined; });
    expect(codes(a)).toEqual(['nat-no-outside']);
  });

  it('nat-many-outside vise la deuxième interface', () => {
    const a = defect((r) => { r.interfaces.push({ iface: 'Gi0/2', ip: '198.51.100.2/30', description: '', nat: 'outside' }); });
    expect(codes(a)).toEqual(['nat-many-outside']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'interfaces[1].nat' });
  });

  it('nat-many-outside : PAT seulement', () => {
    expect(codes(defect((r) => {
      r.nat!.pat = false;
      r.interfaces.push({ iface: 'Gi0/2', ip: '198.51.100.2/30', description: '', nat: 'outside' });
    }))).toEqual([]);
  });

  it('nat-no-inside', () => {
    const a = defect((r) => { r.roas!.natInside = false; });
    expect(codes(a)).toEqual(['nat-no-inside']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'nat' });
  });

  it('nat-no-inside : ROAS inside sans aucune sous-interface adressée', () => {
    const a = defect((r) => { r.roas!.vlanIds = []; });
    expect(codes(a)).toContain('nat-no-inside');
    const b = defect((r, p) => { for (const v of p.vlans) v.gateway = ''; });
    expect(codes(b)).toContain('nat-no-inside');
    expect(codes(defect((r) => { r.roas!.vlanIds = [30]; }))).not.toContain('nat-no-inside');
  });

  it('nat-no-inside satisfait par une interface inside', () => {
    const a = defect((r) => {
      r.roas!.natInside = false;
      r.interfaces.push({ iface: 'Gi0/2', ip: '172.16.5.1/24', description: '', nat: 'inside' });
      r.nat!.sources.push('172.16.5.0/24');
    });
    expect(codes(a)).toEqual([]);
  });

  it('nat-outside-no-ip', () => {
    const a = defect((r) => { r.interfaces[0].ip = ''; });
    expect(codes(a)).toEqual(['nat-outside-no-ip']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'interfaces[0].ip' });
  });

  it('nat-no-sources (PAT seulement)', () => {
    const a = defect((r) => { r.nat!.sources = []; });
    expect(codes(a)).toEqual(['nat-no-sources']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'nat.sources' });
    expect(codes(defect((r) => { r.nat!.sources = []; r.nat!.pat = false; }))).toEqual([]);
  });

  it('sources non contrôlées sans PAT', () => {
    const a = defect((r) => { r.nat!.pat = false; r.nat!.sources = ['abc', '172.16.0.5/25', '8.8.8.0/24']; });
    expect(codes(a)).toEqual([]);
  });

  it('IP outside illisible : seulement ip-invalid', () => {
    expect(codes(defect((r) => { r.interfaces[0].ip = 'abc'; }))).toEqual(['ip-invalid']);
  });

  it('nat-static-ports : protocole inconnu', () => {
    const a = defect((r) => { r.nat!.statics = [stat({ protocol: 'icmp' as never })]; });
    expect(codes(a)).toEqual(['nat-static-ports']);
    expect(a[0].message).toContain('protocole inconnu');
  });

  it('nat-source-invalid', () => {
    const a = defect((r) => { r.nat!.sources[1] = 'abc'; });
    expect(codes(a)).toEqual(['nat-source-invalid']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'nat.sources[1]' });
  });

  it('nat-source-misaligned', () => {
    const a = defect((r) => { r.nat!.sources[0] = '172.16.0.5/25'; });
    expect(codes(a)).toEqual(['nat-source-misaligned']);
    expect(a[0]).toMatchObject({ level: 'warning', field: 'nat.sources[0]' });
  });

  it('nat-source-public, et bornes de la RFC 1918', () => {
    const a = defect((r) => { r.nat!.sources.push('172.32.0.0/16'); });
    expect(codes(a)).toEqual(['nat-source-public']);
    expect(a[0]).toMatchObject({ level: 'warning', field: 'nat.sources[3]' });
    for (const ok of ['10.1.0.0/16', '172.31.0.0/16', '192.168.1.0/24']) {
      expect(codes(defect((r) => { r.nat!.sources.push(ok); }))).toEqual(['nat-source-unknown']);
    }
    expect(codes(defect((r) => { r.nat!.sources.push('172.15.0.0/16'); }))).toEqual(['nat-source-public']);
  });

  it('nat-acl-number (PAT seulement)', () => {
    for (const n of [0, 100, 1.5, Number.NaN]) {
      const a = defect((r) => { r.nat!.aclNumber = n; });
      expect(codes(a)).toEqual(['nat-acl-number']);
      expect(a[0]).toMatchObject({ level: 'error', field: 'nat.aclNumber' });
    }
    expect(codes(defect((r) => { r.nat!.aclNumber = 100; r.nat!.pat = false; }))).toEqual([]);
  });

  it('nat-acl-number : champ vidé, message « vide »', () => {
    const a = defect((r) => { r.nat!.aclNumber = null as never; });
    expect(codes(a)).toEqual(['nat-acl-number']);
    expect(a[0].message).toBe("R1 : le numéro d'ACL du NAT (vide) doit être un entier de 1 à 99 (ACL standard) ; l'ACL ne sera pas écrite.");
    expect(defect((r) => { r.nat!.aclNumber = 100; })[0].message).toContain('(100)');
  });

  it('nat-static-ports : un seul port, hors bornes, non entier', () => {
    const cases: Partial<NatStatic>[] = [
      { protocol: 'tcp', localPort: 80 },
      { protocol: 'udp', publicPort: 53 },
      { protocol: 'tcp', localPort: 0, publicPort: 80 },
      { protocol: 'tcp', localPort: 80, publicPort: 70000 },
      { protocol: 'tcp', localPort: 80.5, publicPort: 80 },
    ];
    for (const c of cases) {
      const a = defect((r) => { r.nat!.statics = [stat(c)]; });
      expect(codes(a)).toEqual(['nat-static-ports']);
      expect(a[0]).toMatchObject({ level: 'error', field: 'nat.statics[0]' });
    }
  });

  it('nat-static-ip : locale et publique', () => {
    const a = defect((r) => { r.nat!.statics = [stat({ localIp: 'x' }), stat({ publicIp: '' })]; });
    expect(a.map((x) => [x.code, x.field])).toEqual([
      ['nat-static-ip', 'nat.statics[0].localIp'],
      ['nat-static-ip', 'nat.statics[1].publicIp'],
    ]);
  });

  it('nat-static-local-unknown', () => {
    const a = defect((r) => { r.nat!.statics = [stat({ localIp: '10.9.9.9' })]; });
    expect(codes(a)).toEqual(['nat-static-local-unknown']);
    expect(a[0]).toMatchObject({ level: 'warning', field: 'nat.statics[0].localIp' });
  });

  it('nat-static-steals-pat', () => {
    const a = defect((r) => { r.nat!.statics = [stat({ publicIp: '203.0.113.2' })]; });
    expect(codes(a)).toEqual(['nat-static-steals-pat']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'nat.statics[0].publicIp' });
    expect(codes(defect((r) => { r.nat!.statics = [stat({ publicIp: '203.0.113.2' })]; r.nat!.pat = false; }))).toEqual([]);
  });

  it('nat-no-default-route (PAT seulement)', () => {
    const a = defect((r) => { r.defaultRoute = ''; });
    expect(codes(a)).toEqual(['nat-no-default-route']);
    expect(a[0]).toMatchObject({ level: 'warning', field: 'defaultRoute' });
    expect(codes(defect((r) => { r.defaultRoute = ''; r.nat!.pat = false; }))).toEqual([]);
    const route = (nextHop: string) => [{ network: '0.0.0.0/0', nextHop }];
    expect(codes(defect((r) => { r.defaultRoute = ''; r.staticRoutes = route('203.0.113.1'); }))).toEqual([]);
    // Saisie illisible : ip-invalid seulement.
    expect(codes(defect((r) => { r.defaultRoute = 'zz'; }))).toEqual(['ip-invalid']);
  });

  it('nat-static-duplicate : même IP, port et protocole', () => {
    const t = { protocol: 'tcp' as const, localPort: 80, publicPort: 80 };
    const a = defect((r) => { r.nat!.statics = [stat(t), stat({ ...t, localIp: '172.16.0.201' })]; });
    expect(codes(a)).toEqual(['nat-static-duplicate']);
    expect(a[0]).toMatchObject({ level: 'error', field: 'nat.statics[1]' });
    const b = defect((r) => { r.nat!.statics = [stat(t), stat({ ...t, protocol: 'udp' }), stat({ ...t, localPort: 81, publicPort: 81 })]; });
    expect(codes(b)).toEqual([]);
    const c = defect((r) => { r.nat!.statics = [stat({}), stat({ localIp: '172.16.0.201' })]; });
    expect(codes(c)).toEqual(['nat-static-duplicate']);
  });

  it('nat-static-local-duplicate : même IP locale (et même port local en tcp/udp)', () => {
    const t = { protocol: 'tcp' as const, localPort: 80, publicPort: 80 };
    const a = defect((r) => { r.nat!.statics = [stat(t), stat({ ...t, publicPort: 8080 })]; });
    expect(codes(a)).toEqual(['nat-static-local-duplicate']);
    expect(a[0]).toMatchObject({ level: 'error', deviceId: 'r1', field: 'nat.statics[1].localIp' });
    expect(a[0].message).toBe("R1 : le NAT statique 2 reprend la même adresse locale (172.16.0.200:80, tcp) que le 1 ; l'IOS le refuserait (« similar static entry already exists »).");
    const ok = defect((r) => {
      r.nat!.statics = [stat(t), stat({ ...t, protocol: 'udp', publicPort: 8080 }), stat({ ...t, localPort: 443, publicPort: 443 })];
    });
    expect(codes(ok)).toEqual([]);
    expect(codes(defect((r) => { r.nat!.statics = [stat({}), stat({ publicIp: '203.0.113.6' })]; }))).toEqual(['nat-static-local-duplicate']);
    expect(codes(defect((r) => { r.nat!.statics = [stat(t), stat({ publicIp: '203.0.113.6' })]; }))).toEqual(['nat-static-local-duplicate']);
    expect(codes(defect((r) => { r.nat!.statics = [stat({ publicIp: '203.0.113.6' }), stat(t)]; }))).toEqual(['nat-static-local-duplicate']);
  });
});

describe('NAT : textes et doublons des statiques, source qui déborde (lot B)', () => {
  it('nat-static-ports : le texte dit quel port manque', () => {
    const text = (o: Partial<NatStatic>) => defect((r) => { r.nat!.statics = [stat({ protocol: 'tcp', ...o })]; })[0].message;
    expect(text({})).toBe('R1 : le NAT statique 1 est incohérent : en TCP, il faut le port local et le port public (aucun n\'est renseigné). La ligne ne sera pas écrite.');
    expect(text({ localPort: 80 })).toContain('(un seul est renseigné)');
  });

  it('un doublon avec une statique non écrite n’est pas signalé', () => {
    const t = { protocol: 'tcp' as const, localPort: 80, publicPort: 80 };
    expect(codes(defect((r) => { r.nat!.statics = [stat({ ...t, localIp: 'x' }), stat(t)]; }))).toEqual(['nat-static-ip']);
    expect(codes(defect((r) => { r.nat!.statics = [stat({ ...t, localPort: null }), stat(t)]; }))).toEqual(['nat-static-ports']);
    expect(codes(defect((r) => { r.nat!.statics = [stat({ ...t, publicIp: 'x' }), stat(t)]; }))).toEqual(['nat-static-ip']);
  });

  it('nat-source-public : réseau qui commence en adresses privées et déborde', () => {
    const a = defect((r) => { r.nat!.sources[2] = '172.16.0.0/11'; });
    const b = defect((r) => { r.nat!.sources[2] = '192.168.0.0/15'; });
    expect(codes(b)).toContain('nat-source-public');
    expect(b.find((x) => x.code === 'nat-source-public')!.message)
      .toBe('R1 : la source NAT 3 (192.168.0.0/15) déborde des adresses privées (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16) ; on ne traduit normalement que des réseaux privés.');
    expect(codes(a)).toContain('nat-source-public');
  });
});

describe('réseaux inconnus ou non traduits (lot B)', () => {
  it('nat-source-unknown : source privée qui ne correspond plus à aucun réseau', () => {
    const a = defect((r) => { r.nat!.sources.push('192.168.77.0/24'); });
    expect(codes(a)).toEqual(['nat-source-unknown']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'r1', field: 'nat.sources[3]' });
    expect(a[0].message).toBe('R1 : la source NAT 4 (192.168.77.0/24) ne correspond à aucun réseau connu du projet (plan, interfaces, routes statiques) ; vérifie qu\'elle est encore juste.');
  });

  it('nat-source-unknown : route statique, réseau d’un autre équipement, résumé, hôte, sans PAT : rien', () => {
    expect(codes(defect((r) => {
      r.nat!.sources.push('192.168.77.0/24');
      r.staticRoutes = [{ network: '192.168.76.0/22', nextHop: '203.0.113.1' }];
    }))).toEqual([]);
    expect(codes(defect((r) => { r.nat!.sources = ['172.16.0.0/16']; }))).toEqual([]);
    expect(codes(defect((r, p) => {
      r.nat!.sources.push('192.168.77.0/24');
      const r2 = newRouter('2911');
      Object.assign(r2, { id: 'r2', hostname: 'R2', security: structuredClone(r.security) });
      r2.interfaces = [{ iface: 'Gi0/0', ip: '192.168.77.1/24', description: '' }];
      p.devices.push(r2);
    }))).toEqual([]);
    expect(codes(defect((r) => { r.nat!.pat = false; r.nat!.sources = ['192.168.77.0/24']; }))).toEqual([]);
  });

  it('équipement seul en RIP : les réseaux appris sont inconnus, rien', () => {
    expect(codes(defect((r, p) => {
      p.mode = 'single';
      r.nat!.sources.push('192.168.77.0/24');
      r.rip = { excluded: ['203.0.113.0'], passive: [], defaultOriginate: false };
    }))).not.toContain('nat-source-unknown');
  });

  it('nat-inside-not-translated : réseaux inside privés absents des sources, une alerte', () => {
    const a = defect((r) => { r.nat!.sources = ['172.16.0.0/25']; });
    expect(codes(a)).toEqual(['nat-inside-not-translated']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'r1', field: 'nat.sources' });
    expect(a[0].message).toBe('R1 : 172.16.0.192/27 (la sous-interface du VLAN 10) et 172.16.0.128/26 (la sous-interface du VLAN 20) sont côté inside mais absents des sources du PAT : leurs postes ne sortiront pas vers Internet. Coche-les dans les réseaux à traduire.');
    expect(defect((r) => { r.nat!.sources.shift(); })[0].message)
      .toBe('R1 : 172.16.0.0/25 (la sous-interface du VLAN 30) est côté inside mais absent des sources du PAT : ses postes ne sortiront pas vers Internet. Coche-le dans les réseaux à traduire.');
  });

  it('lien entre routeurs (/30 ou réseau partagé), réseau public, autre défaut du PAT : rien', () => {
    const lan = (ip: string) => defect((r) => { r.interfaces.push({ iface: 'Gi0/2', ip, description: '', nat: 'inside' }); });
    expect(codes(lan('10.0.0.1/30'))).toEqual([]);
    expect(codes(lan('198.51.100.1/24'))).toEqual([]);
    expect(codes(lan('10.0.0.1/24'))).toEqual(['nat-inside-not-translated']);
    expect(codes(defect((r, p) => {
      r.interfaces.push({ iface: 'Gi0/2', ip: '10.0.0.1/24', description: '', nat: 'inside' });
      const r2 = newRouter('2911');
      Object.assign(r2, { id: 'r2', hostname: 'R2', security: structuredClone(r.security) });
      r2.interfaces = [{ iface: 'Gi0/0', ip: '10.0.0.2/24', description: '' }];
      p.devices.push(r2);
    }))).toEqual([]);
    expect(codes(defect((r) => { r.nat!.sources[0] = 'abc'; }))).toEqual(['nat-source-invalid']);
  });
});
