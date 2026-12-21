import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios';
import type { RouterDevice, SwitchDevice } from '../../src/model/types';
import { validateProject } from '../../src/validation';
import { newAcl, newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import { parseProjectFile, projectFileName, serializeProject, stripPasswords } from '../../src/persistence/file';
import { APP_VERSION } from '../../src/version';

function sample() {
  const p = newProject('Mon projet', 'project');
  const sw = newSwitch();
  sw.security.enableSecret = 'cisco';
  sw.security.consolePassword = 'cons1';
  sw.security.vtyPassword = 'vty1';
  sw.security.ssh.userSecret = 'ssh1';
  p.devices.push(sw, newRouter());
  p.vlans.push({ id: 10, name: 'Eleves', network: '192.168.10.0/24' });
  return p;
}

describe('fichier projet', () => {
  it('pool DHCP seul (objet au lieu d’une liste) : gardé', () => {
    const p = newProject('Lab', 'project');
    const r = newRouter('2911');
    r.dhcp = [{ vlanId: 10, excluded: [], dns: '', domainName: '' }];
    p.devices = [r];
    const raw = JSON.parse(serializeProject(p, { includePasswords: false }));
    raw.devices[0].dhcp = raw.devices[0].dhcp[0];
    const back = parseProjectFile(JSON.stringify(raw));
    expect(back.ok && (back.project.devices[0] as RouterDevice).dhcp).toEqual(r.dhcp);
  });

  it('aller-retour avec mots de passe', () => {
    const p = sample();
    const r = parseProjectFile(serializeProject(p, { includePasswords: true }));
    expect(r).toEqual({ ok: true, project: p });
  });

  it('sans mots de passe : aucun mot de passe dans le texte', () => {
    const text = serializeProject(sample(), { includePasswords: false });
    for (const s of ['cisco', 'cons1', 'vty1', 'ssh1']) expect(text).not.toContain(s);
  });

  it('stripPasswords ne modifie pas son entrée', () => {
    const p = sample();
    const out = stripPasswords(p);
    expect((p.devices[0] as ReturnType<typeof newSwitch>).security.enableSecret).toBe('cisco');
    expect(out.devices[0].security.enableSecret).toBe('');
    expect(out.devices[0].security.ssh.userSecret).toBe('');
  });

  it('sérialise avec 2 espaces', () => {
    expect(serializeProject(newProject('a', 'single'), { includePasswords: true })).toContain('\n  "app"');
  });

  it('nom de fichier', () => {
    expect(projectFileName(newProject('Salle profs é', 'project'))).toBe('Salle_profs_e.json');
    expect(projectFileName(newProject('', 'project'))).toBe('projet.json');
    expect(projectFileName(newProject('###', 'project'))).toBe('projet.json');
  });

  it('rejette un texte non JSON', () => {
    expect(parseProjectFile('pas du json')).toEqual({ ok: false, error: 'Fichier illisible : ce n\'est pas du JSON.' });
  });

  it('rejette un JSON qui n\'est pas un projet', () => {
    const err = { ok: false, error: 'Ce fichier n\'est pas un projet Koala.' };
    expect(parseProjectFile('{"foo":1}')).toEqual(err);
    expect(parseProjectFile('null')).toEqual(err);
    expect(parseProjectFile('[]')).toEqual(err);
    expect(parseProjectFile('{"app":"koala","schemaVersion":1,"vlans":{},"devices":[]}')).toEqual(err);
    expect(parseProjectFile('{"app":"koala","schemaVersion":"1","vlans":[],"devices":[]}')).toEqual(err);
  });

  it('rejette un schéma plus récent', () => {
    expect(parseProjectFile('{"app":"koala","schemaVersion":2,"vlans":[],"devices":[]}')).toEqual({
      ok: false, error: 'Ce projet vient d\'une version plus récente de l\'outil (schéma 2). Mets l\'outil à jour.',
    });
  });

  it('rejette un équipement de type inconnu ou absent', () => {
    const err = { ok: false, error: 'Ce fichier n\'est pas un projet Koala.' };
    const mk = (d: string) => `{"app":"koala","schemaVersion":1,"vlans":[],"devices":[${d}]}`;
    expect(parseProjectFile(mk('{"kind":"hub"}'))).toEqual(err);
    expect(parseProjectFile(mk('{"id":"x"}'))).toEqual(err);
    expect(parseProjectFile(mk('42'))).toEqual(err);
  });

  it('rejette un schemaVersion invalide', () => {
    const err = { ok: false, error: 'Ce fichier n\'est pas un projet Koala.' };
    for (const v of ['0', '0.5', '-1', '1.5', '"1"', 'null', '1e999']) {
      expect(parseProjectFile(`{"app":"koala","schemaVersion":${v},"vlans":[],"devices":[]}`)).toEqual(err);
    }
  });

  it('le message de version future passe avant les contrôles de tableaux', () => {
    const r = parseProjectFile('{"app":"koala","schemaVersion":3}');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('schéma 3');
  });

  it('normalise les types erronés', () => {
    const text = JSON.stringify({
      app: 'koala', schemaVersion: 1, name: 5, mode: 'x',
      vlans: [null, 7, { id: 'a' }, { id: 10, name: 3, network: null, gateway: 4, hostsWanted: 20 }],
      devices: [
        { kind: 'router', interfaces: null, hostname: 5, security: { enableSecret: 1, ssh: 'x' }, roas: 'x' },
        { kind: 'switch', vlanIds: 'x', mgmt: { vlanId: 1, ip: '1.1.1.1/24', defaultGateway: '' }, parkUnused: 3 },
      ],
    });
    const r = parseProjectFile(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.project.name).toBe('');
    expect(r.project.vlans).toEqual([{ id: NaN, name: '', network: '' }, { id: 10, name: '', network: '', hostsWanted: 20 }]);
    const [rt, sw] = r.project.devices;
    expect(rt).toMatchObject({ interfaces: [], hostname: 'R1' });
    expect(rt).not.toHaveProperty('roas');
    expect(rt.security.enableSecret).toBe('');
    expect(rt.security.ssh.modulus).toBe(2048);
    expect(sw).toMatchObject({ vlanIds: [NaN], mgmt: { vlanId: 1 } });
    expect(sw).not.toHaveProperty('parkUnused');
  });

  it('nom de fichier sans point initial', () => {
    expect(projectFileName(newProject('..', 'project'))).toBe('projet.json');
    expect(projectFileName(newProject('..a', 'project'))).toBe('a.json');
  });

  it('mots de passe désactivés : gardé à la relecture', () => {
    const p = newProject('TP', 'project');
    const sw = newSwitch(); sw.security.passwordsEnabled = false; p.devices.push(sw);
    const r = parseProjectFile(serializeProject(p, { includePasswords: false }));
    expect(r.ok && r.project.devices[0].security.passwordsEnabled).toBe(false);
  });

  it('complète les champs manquants (fichier écrit à la main)', () => {
    const text = JSON.stringify({
      app: 'koala', schemaVersion: 1, vlans: [],
      devices: [
        { kind: 'switch', id: 's', hostname: 'SWX', security: { enableSecret: 'a', ssh: { enabled: true } } },
        { kind: 'router', id: 'r' },
      ],
    });
    const r = parseProjectFile(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.project.name).toBe('');
    expect(r.project.mode).toBe('project');
    const [sw, rt] = r.project.devices;
    expect(sw).toMatchObject({ kind: 'switch', id: 's', hostname: 'SWX', vlanIds: [], access: [], trunks: [], save: true });
    expect(sw.security).toMatchObject({ enableSecret: 'a', consolePassword: '', encryptPasswords: true, passwordsEnabled: true });
    expect(sw.security.ssh).toMatchObject({ enabled: true, domainName: 'lab.local', modulus: 2048 });
    expect(rt).toMatchObject({ kind: 'router', id: 'r', interfaces: [], dhcp: [], defaultRoute: '' });
  });

  it('normalise chaque élément des tableaux (fichier corrompu) sans faire planter la génération', () => {
    const text = JSON.stringify({
      app: 'koala', schemaVersion: 1, vlans: [{ id: 10, name: 'A', network: '192.168.10.0/24', gateway: '192.168.10.1' }],
      devices: [
        {
          kind: 'router', id: 'r',
          interfaces: [null, 3, { iface: 'Gi0/0', ip: 5, description: 7, link: 'x' }, { iface: 'Gi0/1', link: { deviceId: 4 } }],
          staticRoutes: [null, { network: '10.0.0.0/8' }],
          dhcp: [{ vlanId: 10 }, null, { vlanId: 'x', excluded: [null, { from: '192.168.10.1' }] }],
          roas: { iface: 3, vlanIds: [10, 'x', null], nativeVlan: 'y', link: { iface: 'Gi0/1' } },
        },
        {
          kind: 'switch', id: 's',
          vlanIds: [10, '20', null],
          access: [null, { ports: 'Fa0/1' }, { vlanId: 10 }],
          trunks: [{ iface: 'Gi0/1', allowedVlans: [10, 'x'], link: null }, 'x'],
          mgmt: { vlanId: '10', ip: 7 },
          parkUnused: { name: 4 },
        },
      ],
    });
    const r = parseProjectFile(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const rt = r.project.devices[0] as RouterDevice;
    const sw = r.project.devices[1] as SwitchDevice;
    expect(rt.interfaces).toEqual([
      { iface: 'Gi0/0', ip: '', description: '' },
      { iface: 'Gi0/1', ip: '', description: '', link: { deviceId: '', iface: '' } },
    ]);
    expect(rt.staticRoutes).toEqual([{ network: '10.0.0.0/8', nextHop: '' }]);
    expect(rt.dhcp[0]).toEqual({ vlanId: 10, dns: '', domainName: '', excluded: [] });
    expect(rt.dhcp[1].excluded).toEqual([{ from: '', to: '' }, { from: '192.168.10.1', to: '' }]);
    expect(rt.dhcp).toHaveLength(2);
    expect(rt.roas).toEqual({ iface: '', vlanIds: [10, NaN], nativeVlan: NaN, helperAddress: '', link: { deviceId: '', iface: 'Gi0/1' } });
    expect(sw.vlanIds).toEqual([10, NaN]);
    expect(sw.access).toHaveLength(2);
    expect(sw.access[0]).toMatchObject({ ports: 'Fa0/1' });
    expect(sw.trunks).toEqual([{ iface: 'Gi0/1', allowedVlans: [10, NaN], nativeVlan: 1 }]);
    expect(sw.mgmt).toMatchObject({ ip: '', defaultGateway: '' });
    expect(sw.parkUnused).toMatchObject({ name: '' });
    for (const d of r.project.devices) expect(() => generateDevice(r.project, d)).not.toThrow();
    expect(validateProject(r.project).map((a) => a.code)).not.toContain('validation-internal');
  });

  describe('NAT', () => {
    const route = (raw: Record<string, unknown>): RouterDevice => {
      const p = newProject('x', 'project');
      p.devices.push(newRouter());
      const json = JSON.parse(serializeProject(p, { includePasswords: true }));
      Object.assign(json.devices[0], raw);
      const r = parseProjectFile(JSON.stringify(json));
      if (!r.ok) throw new Error(r.error);
      return r.project.devices[0] as RouterDevice;
    };

    it('aller-retour', () => {
      const p = newProject('x', 'project');
      const r = newRouter();
      r.interfaces.push({ iface: 'Gi0/1', ip: '203.0.113.1/30', description: '', nat: 'outside' });
      r.roas = { iface: 'Gi0/0', vlanIds: [10], helperAddress: '', natInside: true };
      r.nat = {
        pat: true, aclNumber: 5, sources: ['172.16.0.0/25'],
        statics: [{ protocol: 'tcp', localIp: '172.16.0.200', localPort: 80, publicIp: '203.0.113.2', publicPort: 8080 }],
      };
      p.devices.push(r);
      expect(parseProjectFile(serializeProject(p, { includePasswords: true }))).toEqual({ ok: true, project: p });
    });

    it('seule la valeur true active le PAT ; illisible ou absente : pas de PAT (R10)', () => {
      for (const [pat, out] of [[true, true], [false, false], ['true', false], [1, false], ['x', false], [null, false], [undefined, false]] as [unknown, boolean][]) {
        expect(route({ nat: { pat, sources: ['10.0.0.0/8'] } }).nat!.pat).toBe(out);
      }
    });

    it('normalise', () => {
      const r = route({
        nat: { pat: 'x', sources: [1, '10.0.0.0/8'], statics: [null, { protocol: 'ftp' }] },
        interfaces: [{ iface: 'Gi0/0', ip: '', description: '', nat: 'dmz' }],
      });
      expect(r.nat!.pat).toBe(false);
      expect(r.nat!.aclNumber).toBe(1);
      expect(r.nat!.sources).toEqual(['10.0.0.0/8']);
      expect(r.nat!.statics).toHaveLength(1);
      expect(r.nat!.statics[0].protocol).toBe('ip');
      expect(r.nat!.statics[0].localIp).toBe('');
      expect(r.nat!.statics[0].localPort).toBeNull();
      expect(r.interfaces[0].nat).toBeUndefined();
      expect(route({ nat: { aclNumber: 2.5 } }).nat!.aclNumber).toBe(2.5);
      for (const n of ['5', null, {}]) expect(route({ nat: { aclNumber: n } }).nat!.aclNumber).toBeNaN();
    });

    it('fichier v1 sans nat', () => {
      const ifaces = [{ iface: 'Gi0/1', ip: '10.0.0.1/24', description: 'lan' }];
      const roas = { iface: 'Gi0/0', vlanIds: [10], helperAddress: '' };
      const r = route({ interfaces: ifaces, roas });
      expect('nat' in r).toBe(false);
      expect('nat' in r.interfaces[0]).toBe(false);
      expect('natInside' in r.roas!).toBe(false);
      expect(r.interfaces).toEqual(ifaces);
      expect(r.roas).toEqual(roas);
    });

    it('natInside non booléen vrai : clé absente', () => {
      const roas = { iface: 'Gi0/0', vlanIds: [], helperAddress: '' };
      expect('natInside' in route({ roas: { ...roas, natInside: 'yes' } }).roas!).toBe(false);
      expect('natInside' in route({ roas: { ...roas, natInside: false } }).roas!).toBe(false);
    });

    it('ports NaN ou Infinity : null', () => {
      const r = route({ nat: { statics: [{ protocol: 'tcp', localPort: 'NaN', publicPort: 1e999 }] } });
      expect(r.nat!.statics[0].localPort).toBeNull();
      expect(r.nat!.statics[0].publicPort).toBeNull();
    });

    it('NAT statique ip avec ports : ports vidés', () => {
      const r = route({ nat: { statics: [{ protocol: 'ip', localIp: '172.16.0.200', localPort: 80, publicIp: '203.0.113.5', publicPort: 8080 }] } });
      expect(r.nat!.statics[0]).toEqual({ protocol: 'ip', localIp: '172.16.0.200', localPort: null, publicIp: '203.0.113.5', publicPort: null });
      const t = route({ nat: { statics: [{ protocol: 'tcp', localPort: 80, publicPort: 8080 }] } });
      expect([t.nat!.statics[0].localPort, t.nat!.statics[0].publicPort]).toEqual([80, 8080]);
    });
  });

  describe('ACL', () => {
    const load = (p: ReturnType<typeof newProject>, patch?: (d: Record<string, unknown>) => void) => {
      const json = JSON.parse(serializeProject(p, { includePasswords: true }));
      patch?.(json.devices[0]);
      const r = parseProjectFile(JSON.stringify(json));
      if (!r.ok) throw new Error(r.error);
      return r.project;
    };
    const routerWithAcls = () => {
      const p = newProject('x', 'project');
      const r = newRouter();
      const std = newAcl('standard', []);
      std.naming = 'named'; std.name = 'ADMIN';
      std.rules = [{ action: 'permit', protocol: 'ip', src: { kind: 'host', ip: '192.168.10.5' }, dst: { kind: 'any' }, port: null, remark: 'admin' }];
      const ext = newAcl('extended', [std]);
      ext.rules = [
        { action: 'permit', protocol: 'tcp', src: { kind: 'host', ip: '192.168.10.5' }, dst: { kind: 'net', cidr: '10.0.0.0/24' }, port: 443, remark: '' },
        { action: 'deny', protocol: 'ip', src: { kind: 'net', cidr: '192.168.20.0/24' }, dst: { kind: 'any' }, port: null, remark: 'bloque' },
        { action: 'permit', protocol: 'ip', src: { kind: 'any' }, dst: { kind: 'any' }, port: null, remark: '' },
      ];
      r.acls = [std, ext];
      r.aclBindings = [{ aclId: ext.id, iface: 'Gi0/1', direction: 'in' }, { aclId: std.id, iface: 'Gi0/0.10', direction: 'out' }];
      r.vtyAcl = std.id;
      p.devices.push(r);
      return p;
    };

    it('aller-retour routeur', () => {
      const p = routerWithAcls();
      expect(load(p)).toEqual(p);
    });

    it('aller-retour switch', () => {
      const p = newProject('x', 'project');
      const s = newSwitch();
      const a = newAcl('standard', []);
      s.acls = [a];
      s.vtyAcl = a.id;
      p.devices.push(s);
      expect(load(p)).toEqual(p);
    });

    it('valeurs inconnues normalisées', () => {
      const p = routerWithAcls();
      const out = load(p, (d) => {
        const acls = d.acls as Record<string, unknown>[];
        acls[0].type = 'zzz';
        acls[0].naming = 'zzz';
        const rules = acls[1].rules as Record<string, unknown>[];
        rules[0].src = { kind: 'net' };
        rules[1].src = { kind: 'zzz' };
        rules[2].protocol = 'zzz';
        rules[0].port = 'http';
        (d.aclBindings as Record<string, unknown>[])[1].direction = 'sideways';
      }).devices[0] as RouterDevice;
      expect(out.acls![0]).toMatchObject({ type: '', naming: 'numbered' });
      expect(out.acls![1].rules[0].src).toEqual({ kind: 'net', cidr: '' });
      expect(out.acls![1].rules[1].src).toEqual({ kind: 'net', cidr: '' });
      expect(out.acls![1].rules[2].protocol).toBe('ip');
      expect(out.acls![1].rules[0].port).toBe(0);
      expect(out.aclBindings![1]).toMatchObject({ iface: 'Gi0/0.10', direction: '' });
    });

    it("port d'ACL : illisible gardé invalide (0), absent ou null = tous les ports", () => {
      for (const [port, expected] of [['http', 0], ['', 0], [1e999, 0], [{}, 0], [true, 0], [70000, 70000], [0, 0], [null, null], [undefined, null]] as const) {
        const p = routerWithAcls();
        const text = serializeProject(p, { includePasswords: true })
          .replace('"port": 443', port === 1e999 ? '"port": 1e999' : port === undefined ? '"x": 1' : `"port": ${JSON.stringify(port)}`);
        const res = parseProjectFile(text);
        if (!res.ok) throw new Error(res.error);
        const r = res.project.devices[0] as RouterDevice;
        expect([port, r.acls![1].rules[0].port]).toEqual([port, expected]);
        const lines = generateDevice(res.project, r).flatMap((b) => b.lines);
        expect(lines.some((l) => l.includes('permit tcp'))).toBe(expected === null);
        expect(validateProject(res.project).some((a) => a.code === 'acl-port-invalid')).toBe(expected !== null);
        expect(load(res.project)).toEqual(res.project);
      }
    });

    it("adresse d'ACL illisible : signalée, jamais « any »", () => {
      for (const src of [undefined, null, 'any', 5, [], {}, { kind: 'zzz' }, { ip: '1.1.1.1' }]) {
        const out = load(routerWithAcls(), (d) => {
          const rules = (d.acls as Record<string, unknown>[])[1].rules as Record<string, unknown>[];
          rules[0].src = src;
          rules[2].dst = src;
        });
        const r = out.devices[0] as RouterDevice;
        expect(r.acls![1].rules[0].src).toEqual({ kind: 'net', cidr: '' });
        expect(r.acls![1].rules[2].dst).toEqual({ kind: 'net', cidr: '' });
        expect(validateProject(out).filter((a) => a.code === 'acl-addr-invalid').map((a) => a.field))
          .toEqual(['acls[1].rules[0].src', 'acls[1].rules[2].dst']);
      }
    });

    it('switch avec ACL étendue : gardée telle quelle', () => {
      const p = newProject('x', 'project');
      const s = newSwitch();
      s.acls = [newAcl('extended', [])];
      p.devices.push(s);
      expect((load(p).devices[0] as SwitchDevice).acls![0].type).toBe('extended');
    });

    it('fichier sans ACL : aucune clé', () => {
      for (const d of [newRouter(), newSwitch()]) {
        const p = newProject('x', 'project');
        p.devices.push(d);
        const out = load(p).devices[0];
        for (const k of ['acls', 'aclBindings', 'vtyAcl']) expect(k in out).toBe(false);
      }
    });
  
    it('identifiant absent : neuf, la liaison orpheline ne résout rien', () => {
      const p = routerWithAcls();
      const out = load(p, (d) => {
        delete (d.acls as Record<string, unknown>[])[0].id;
        (d.aclBindings as Record<string, unknown>[])[1].aclId = '';
        delete d.vtyAcl;
      }).devices[0] as RouterDevice;
      const ids = out.acls!.map((a) => a.id);
      expect(ids[0]).toBeTruthy();
      expect(out.aclBindings![1].aclId).toBe('');
      expect(ids).not.toContain('');
    });

    it('identifiants en double : les suivants renouvelés', () => {
      const p = routerWithAcls();
      const first = p.devices[0] as RouterDevice;
      const out = load(p, (d) => {
        (d.acls as Record<string, unknown>[])[1].id = first.acls![0].id;
      }).devices[0] as RouterDevice;
      expect(out.acls![0].id).toBe(first.acls![0].id);
      expect(out.acls![1].id).not.toBe(first.acls![0].id);
      expect(out.acls![1].id).toBeTruthy();
    });

    it('action inconnue : deny', () => {
      const p = routerWithAcls();
      const out = load(p, (d) => {
        ((d.acls as Record<string, unknown>[])[0].rules as Record<string, unknown>[])[0].action = 'allow';
      }).devices[0] as RouterDevice;
      expect(out.acls![0].rules[0].action).toBe('deny');
    });

    it('protocole inconnu : ip et deny (échec fermé)', () => {
      const p = routerWithAcls();
      const out = load(p, (d) => {
        const rules = (d.acls as Record<string, unknown>[])[1].rules as Record<string, unknown>[];
        rules[0].protocol = 'gre';
        rules[2].protocol = 'zzz';
      }).devices[0] as RouterDevice;
      expect(out.acls![1].rules[0]).toMatchObject({ protocol: 'ip', action: 'deny' });
      expect(out.acls![1].rules[2]).toMatchObject({ protocol: 'ip', action: 'deny' });
      expect(out.acls![1].rules[1]).toMatchObject({ protocol: 'ip', action: 'deny' });
    });

    it('numéro NaN : null dans le JSON, NaN au chargement', () => {
      const p = routerWithAcls();
      (p.devices[0] as RouterDevice).acls![0].number = NaN;
      expect(serializeProject(p, { includePasswords: true })).toContain('"number": null');
      expect((load(p).devices[0] as RouterDevice).acls![0].number).toBeNaN();
    });
  });
});

describe('fichier projet : switch de niveau 3', () => {
  function l3Project() {
    const p = newProject('L3', 'project');
    const sw = newSwitch('3560-24PS');
    const acl = newAcl('standard', []);
    sw.acls = [acl];
    sw.aclBindings = [{ aclId: acl.id, iface: 'Vlan10', direction: 'in' }];
    sw.l3 = {
      ipRouting: true,
      svis: [{ vlanId: 10, helperAddress: '192.168.50.2' }],
      routedPorts: [{ iface: 'Gi0/1', ip: '10.0.0.1/30', description: 'Vers R1', link: { deviceId: 'r1', iface: 'Gi0/0' } }],
      staticRoutes: [{ network: '192.168.20.0/24', nextHop: '10.0.0.2' }],
      defaultRoute: '10.0.0.2',
      dhcp: [{ vlanId: 10, dns: '8.8.8.8', domainName: 'lab.local', excluded: [{ from: '192.168.10.1', to: '192.168.10.9' }] }],
    };
    p.devices.push(sw);
    return p;
  }
  const roundTrip = (p: ReturnType<typeof l3Project>) => parseProjectFile(serializeProject(p, { includePasswords: true }));

  it("aller-retour d'un 3560 complet", () => {
    const p = l3Project();
    expect(roundTrip(p)).toEqual({ ok: true, project: p });
  });

  function load(l3: unknown, extra: Record<string, unknown> = {}) {
    const p = l3Project();
    const raw = JSON.parse(serializeProject(p, { includePasswords: true }));
    raw.devices[0].l3 = l3;
    Object.assign(raw.devices[0], extra);
    const r = parseProjectFile(JSON.stringify(raw));
    if (!r.ok) throw new Error(r.error);
    return r.project.devices[0] as SwitchDevice;
  }

  it('ipRouting non booléen : true', () => {
    expect(load({ ipRouting: 'non' }).l3?.ipRouting).toBe(true);
    expect(load({ ipRouting: false }).l3?.ipRouting).toBe(false);
  });
  it('SVI sans vlanId entier gardée invalide', () => {
    const l3 = load({ svis: [{ vlanId: 10, helperAddress: '1.1.1.1' }, { vlanId: 'x' }, { vlanId: 1.5 }, 'n', { helperAddress: '' }] }).l3;
    expect(l3?.svis).toEqual([
      { vlanId: 10, helperAddress: '1.1.1.1' }, { vlanId: NaN, helperAddress: '' }, { vlanId: 1.5, helperAddress: '' }, { vlanId: NaN, helperAddress: '' }]);
  });
  it('port routé non objet supprimé', () => {
    const l3 = load({ routedPorts: [3, null, { iface: 'Gi0/2', ip: '1.1.1.1/30', description: 'x', link: { deviceId: 'a', iface: 'b' } }] }).l3;
    expect(l3?.routedPorts).toEqual([{ iface: 'Gi0/2', ip: '1.1.1.1/30', description: 'x', link: { deviceId: 'a', iface: 'b' } }]);
  });
  it('pool, routes et route par défaut normalisés comme sur un routeur', () => {
    const l3 = load({ dhcp: [{ vlanId: 20, dns: 5, excluded: [{ from: '1.1.1.1' }, 4] }, 7], staticRoutes: [{ network: 'n' }, 1], defaultRoute: 4 }).l3;
    expect(l3?.dhcp).toEqual([{ vlanId: 20, dns: '', domainName: '', excluded: [{ from: '1.1.1.1', to: '' }, { from: '', to: '' }] }]);
    expect(l3?.staticRoutes).toEqual([{ network: 'n', nextHop: '' }]);
    expect(l3?.defaultRoute).toBe('');
  });
  it('l3 non objet : ignoré', () => {
    expect(load('x').l3).toBeUndefined();
  });
  it('aclBindings normalisés comme sur un routeur', () => {
    const sw = load(undefined, { aclBindings: [{ aclId: 'a', iface: 'Vlan10', direction: 'out' }, { aclId: 'b', direction: 'x' }, { direction: 'in' }] });
    expect(sw.aclBindings).toEqual([{ aclId: 'a', iface: 'Vlan10', direction: 'out' }, { aclId: 'b', iface: '', direction: '' }, { aclId: '', iface: '', direction: 'in' }]);
  });
  it('fichier sans l3 : pas de clé l3', () => {
    const p = newProject('x', 'project');
    p.devices.push(newSwitch());
    const r = roundTrip(p as never);
    expect(r.ok && 'l3' in r.project.devices[0]).toBe(false);
    expect(r.ok && 'aclBindings' in r.project.devices[0]).toBe(false);
    expect(newSwitchL3().svis).toEqual([]);
  });
});

describe('places et zones du schéma', () => {
  const read = (change: (p: any) => void) => {
    const raw = JSON.parse(JSON.stringify(newProject('P', 'project')));
    raw.devices = [JSON.parse(JSON.stringify(newSwitch())), JSON.parse(JSON.stringify(newRouter()))];
    change(raw);
    const r = parseProjectFile(JSON.stringify(raw));
    if (!r.ok) throw new Error(r.error);
    return r.project;
  };

  it('gardées à l’enregistrement et à l’ouverture', () => {
    const p = read((x) => { x.zones = [{ id: 'z', name: 'Bâtiment A' }]; x.devices[0].pos = { x: -120, y: 40 }; x.devices[0].facePos = { x: 300, y: -20 }; x.devices[1].facePos = { x: 'a', y: 1 }; x.devices[0].zone = 'z'; });
    const back = parseProjectFile(serializeProject(p, { includePasswords: true }));
    expect(back).toMatchObject({ ok: true, project: { zones: [{ id: 'z', name: 'Bâtiment A' }], devices: [{ pos: { x: -120, y: 40 }, facePos: { x: 300, y: -20 }, zone: 'z' }, {}] } });
    expect(p.devices[1].facePos).toBeUndefined();
  });

  it('ancien fichier sans place : rien n’est ajouté', () => {
    const p = read(() => {});
    expect('zones' in p || p.devices.some((d) => 'pos' in d || 'zone' in d)).toBe(false);
  });

  it('place illisible ou démesurée, zone inconnue : ignorées, l’équipement reste', () => {
    for (const pos of [null, 'ici', { x: 1 }, { x: '1', y: 2 }, { x: 1e9, y: 0 }]) expect(read((x) => { x.devices[0].pos = pos; }).devices[0].pos).toBeUndefined();
    const p = read((x) => { x.devices[0].zone = '__proto__'; x.devices[1].zone = 'absente'; x.zones = [{ id: 'z', name: 3 }, 'non', { id: 'z', name: 'B' }]; });
    expect(p.devices.every((d) => d.zone === undefined)).toBe(true);
    expect(new Set(p.zones!.map((z) => z.id)).size).toBe(p.zones!.length);
  });
});

describe('rip', () => {
  const rip = { excluded: ['203.0.113.0'], passive: [{ iface: 'Gi0/1', passive: true }], defaultOriginate: true };
  function load(value?: unknown) {
    const p = newProject('RIP', 'project');
    const r = newRouter();
    const sw = newSwitch('3560-24PS');
    sw.l3 = newSwitchL3();
    if (value !== undefined) {
      r.rip = value as RouterDevice['rip'];
      sw.l3.rip = value as RouterDevice['rip'];
    }
    p.devices = [r, sw];
    const res = parseProjectFile(serializeProject(p, { includePasswords: true }));
    if (!res.ok) throw new Error(res.error);
    return [res.project.devices[0] as RouterDevice, (res.project.devices[1] as SwitchDevice).l3!];
  }

  it('aller-retour', () => {
    for (const x of load(rip)) expect(x.rip).toEqual(rip);
  });
  it('normalisation', () => {
    const bad = {
      excluded: ['10.0.0.0', 3, null], defaultOriginate: 'oui',
      passive: [null, 'x', { iface: 3, passive: true }, { iface: 'Gi0/0' }, { iface: 'Gi0/0', passive: false, extra: 1 }],
    };
    // Entrées illisibles gardées (réseau vide, interface vide), signalées par rip-entry-invalid (EL).
    const kept = { iface: '', passive: true };
    // Nom lisible mais valeur passive illisible : nom gardé, valeur null (M7).
    for (const x of load(bad)) expect(x.rip).toEqual({ excluded: ['10.0.0.0', '', ''], passive: [kept, kept, kept, { iface: 'Gi0/0', passive: null }, { iface: 'Gi0/0', passive: false }], defaultOriginate: false });
    for (const x of load({})) expect(x.rip).toEqual({ excluded: [], passive: [], defaultOriginate: false });
  });
  it('entrée illisible : signalée sur son champ, aucun réseau ni interface en plus (EL)', () => {
    const p = parseProjectFile(JSON.stringify({ app: 'koala', schemaVersion: 1, vlans: [], devices: [
      { kind: 'router', id: 'r', hostname: 'R1', interfaces: [{ iface: 'Gi0/0', ip: '10.0.0.1/24' }],
        rip: { excluded: [3, 'zz'], passive: [null], defaultOriginate: false } },
      { kind: 'switch', id: 's', model: '3560-24PS', l3: { rip: { excluded: [], passive: ['x'] } } },
    ] }));
    if (!p.ok) throw new Error(p.error);
    const hits = validateProject(p.project).filter((a) => a.code === 'rip-entry-invalid').map((a) => [a.deviceId, a.field, a.level]);
    expect(hits).toEqual([['r', 'rip.excluded', 'error'], ['r', 'rip.excluded', 'error'], ['r', 'rip.passive', 'error'], ['s', 'l3.rip.passive', 'error']]);
    const lines = generateDevice(p.project, p.project.devices[0]).flatMap((b) => b.lines);
    expect(lines.filter((l) => /^ (network|passive-interface)/.test(l))).toEqual([' network 10.0.0.0']);
  });
  const routerRip = (rip: object) => {
    const p = parseProjectFile(JSON.stringify({ app: 'koala', schemaVersion: 1, vlans: [], devices: [
      { kind: 'router', id: 'r', hostname: 'R1', interfaces: [{ iface: 'Gi0/0', ip: '10.0.0.1/24' }, { iface: 'Gi0/1', ip: '192.168.1.1/24' }], rip }] }));
    if (!p.ok) throw new Error(p.error);
    const lines = generateDevice(p.project, p.project.devices[0]).flatMap((b) => b.lines).filter((l) => /^ (network|passive-interface)/.test(l));
    return { rip: (p.project.devices[0] as RouterDevice).rip!, lines, alerts: validateProject(p.project).filter((a) => a.code === 'rip-entry-invalid') };
  };
  it('valeur seule au lieu d’une liste : gardée comme liste d’un élément (I2)', () => {
    const a = routerRip({ excluded: '192.168.1.0', passive: { iface: 'Gi0/0', passive: true } });
    expect(a.rip.excluded).toEqual(['192.168.1.0']);
    expect(a.rip.passive).toEqual([{ iface: 'Gi0/0', passive: true }]);
    expect(a.lines).toEqual([' network 10.0.0.0', ' passive-interface GigabitEthernet0/0']);
  });
  it('réseau exclu avec espaces : remis en forme à la lecture ; hors forme normale : illisible (M5)', () => {
    const a = routerRip({ excluded: [' 192.168.1.0 '] });
    expect(a.rip.excluded).toEqual(['192.168.1.0']);
    expect(a.alerts).toEqual([]);
    expect(a.lines).toEqual([' network 10.0.0.0']);
    const p = newProject('x', 'project');
    const r = newRouter();
    r.rip = { excluded: [' 192.168.1.0', '192.168.001.0'], passive: [], defaultOriginate: false };
    p.devices.push(r);
    expect(validateProject(p).filter((x) => x.code === 'rip-entry-invalid')).toHaveLength(2);
  });
  it('interface passive à la valeur illisible : nom gardé, cité, interface passive (M7)', () => {
    const a = routerRip({ passive: [{ iface: 'Gi0/1', passive: 'non' }] });
    expect(a.rip.passive).toEqual([{ iface: 'Gi0/1', passive: null }]);
    expect(a.alerts).toHaveLength(1);
    expect(a.alerts[0].message).toContain('Gi0/1');
    expect(a.lines).toContain(' passive-interface GigabitEthernet0/1');
  });
  it('absent ou non objet : pas de clé', () => {
    for (const v of [undefined, 'x', null, []]) for (const x of load(v)) expect('rip' in x).toBe(false);
  });
});

describe('doublons et valeurs illisibles', () => {
  const raw = (devices: unknown[], vlans: unknown[] = []) => JSON.stringify({ app: 'koala', schemaVersion: 1, vlans, devices });
  const parse = (devices: unknown[], vlans: unknown[] = []) => {
    const r = parseProjectFile(raw(devices, vlans));
    if (!r.ok) throw new Error(r.error);
    expect(parseProjectFile(serializeProject(r.project, { includePasswords: true }))).toEqual(r);
    return r.project;
  };
  const found = (p: ReturnType<typeof newProject>, code: string) => validateProject(p).filter((a) => a.code === code).map((a) => a.field);

  it("identifiant d'équipement vide ou en double : neuf", () => {
    const ids = parse([{ kind: 'router', id: 'a' }, { kind: 'switch', id: 'a' }, { kind: 'switch', id: '' }, { kind: 'router' }]).devices.map((d) => d.id);
    expect(ids[0]).toBe('a');
    expect(new Set(ids).size).toBe(4);
    expect(ids).not.toContain('');
  });

  it('listes de VLAN et sources NAT dédoublonnées', () => {
    const p = parse([
      { kind: 'switch', id: 's', vlanIds: [10, 10, 20], trunks: [{ iface: 'Gi0/1', allowedVlans: [10, 20, 10] }] },
      { kind: 'router', id: 'r', roas: { iface: 'Gi0/0', vlanIds: [20, 20] }, nat: { sources: ['10.0.0.0/8', '10.0.0.0/8'] } },
    ]);
    const [s, r] = p.devices as [SwitchDevice, RouterDevice];
    expect([s.vlanIds, s.trunks[0].allowedVlans, r.roas!.vlanIds, r.nat!.sources]).toEqual([[10, 20], [10, 20], [20], ['10.0.0.0/8']]);
  });

  it('VLAN du plan au numéro illisible : gardés, une alerte chacun', () => {
    const p = parse([{ kind: 'router', id: 'r' }], [
      { id: 'x', name: 'A', network: '192.168.1.0/24', gateway: '192.168.1.1' }, { id: null, network: '192.168.2.0/24' }, { network: 'zz' }]);
    expect(p.vlans.map((v) => [v.id, v.network])).toEqual([[NaN, '192.168.1.0/24'], [NaN, '192.168.2.0/24'], [NaN, 'zz']]);
    expect(validateProject(p).filter((a) => !a.deviceId).map((a) => [a.code, a.field])).toEqual([
      ['ip-invalid', 'vlans[2].network'],
      ['vlan-id-invalid', 'vlans[0].id'], ['vlan-id-invalid', 'vlans[1].id'], ['vlan-id-invalid', 'vlans[2].id'],
    ]);
    for (const a of validateProject(p)) expect(a.message).not.toContain('NaN');
  });

  it('VLAN natif illisible (trunk, ROAS) : gardé et signalé, sans alerte de lien en plus ; absent : défaut', () => {
    const p = parse([
      { kind: 'switch', id: 's', trunks: [{ iface: 'Gi0/1', nativeVlan: '99', link: { deviceId: 'r', iface: 'Gi0/0' } }, { iface: 'Gi0/2' }] },
      { kind: 'router', id: 'r', roas: { iface: 'Gi0/0', vlanIds: [], nativeVlan: null, link: { deviceId: 's', iface: 'Gi0/1' } } },
      { kind: 'router', id: 'r2', roas: { iface: 'Gi0/0', vlanIds: [] } },
    ]);
    const [s, r, r2] = p.devices as [SwitchDevice, RouterDevice, RouterDevice];
    expect(s.trunks.map((t) => t.nativeVlan)).toEqual([NaN, 1]);
    expect(r.roas!.nativeVlan).toBeNaN();
    expect('nativeVlan' in r2.roas!).toBe(false);
    expect(found(p, 'vlan-id-invalid')).toEqual(['trunks[0].nativeVlan', 'roas.nativeVlan']);
    expect(found(p, 'link-native-mismatch')).toEqual([]);
  });

  it("numéro d'ACL du NAT et SVI illisibles : signalés", () => {
    const p = parse([
      { kind: 'router', id: 'r', nat: { pat: true, aclNumber: 'x' } },
      { kind: 'switch', id: 's', model: '3560-24PS', l3: { svis: [{ vlanId: 'x' }, { vlanId: 2.5 }] } },
    ]);
    expect(found(p, 'nat-acl-number')).toEqual(['nat.aclNumber']);
    expect(found(p, 'vlan-id-invalid')).toEqual(['l3.svis[0].vlanId', 'l3.svis[1].vlanId']);
  });

  it("application d'ACL au sens inconnu : gardée, signalée, non écrite", () => {
    const acl = { id: 'a', type: 'standard', naming: 'numbered', number: 10, rules: [{ action: 'permit', src: { kind: 'any' } }] };
    const p = parse([{ kind: 'router', id: 'r', interfaces: [{ iface: 'Gi0/0', ip: '10.0.0.1/24' }], acls: [acl], aclBindings: [{ aclId: 'a', iface: 'Gi0/0', direction: 'sideways' }] }]);
    expect(validateProject(p).filter((a) => a.code.startsWith('acl-')).map((a) => [a.level, a.code, a.field]))
      .toEqual([['error', 'acl-binding-direction', 'aclBindings[0].direction']]);
    expect(generateDevice(p, p.devices[0]).flatMap((b) => b.lines).join()).not.toContain('access-group');
  });

  it("application d'ACL illisible (élément ou valeur seule non objet) : gardée invalide et signalée (R9)", () => {
    const acl = { id: 'a', type: 'standard', naming: 'numbered', number: 10, rules: [{ action: 'permit', src: { kind: 'any' } }] };
    const ok = { aclId: 'a', iface: 'Gi0/0', direction: 'in' };
    const router = (aclBindings: unknown) => parse([{ kind: 'router', id: 'r', interfaces: [{ iface: 'Gi0/0', ip: '10.0.0.1/24' }], acls: [acl], aclBindings }]);
    const p = router([5, ok, 'x']);
    expect((p.devices[0] as RouterDevice).aclBindings).toEqual([{ aclId: '', iface: '', direction: '' }, ok, { aclId: '', iface: '', direction: '' }]);
    expect(found(p, 'acl-binding-missing')).toEqual(['aclBindings[0].aclId', 'aclBindings[2].aclId']);
    expect(generateDevice(p, p.devices[0]).flatMap((b) => b.lines).filter((l) => l.includes('access-group'))).toEqual([' ip access-group 10 in']);
    // Application seule (objet, pas une liste) : gardée telle quelle (I2).
    expect((router(ok).devices[0] as RouterDevice).aclBindings).toEqual([ok]);
    for (const bad of ['x', 3, true]) {
      const q = router(bad);
      expect((q.devices[0] as RouterDevice).aclBindings).toEqual([{ aclId: '', iface: '', direction: '' }]);
      expect(found(q, 'acl-binding-missing')).toEqual(['aclBindings[0].aclId']);
    }
    expect('aclBindings' in router(null).devices[0]).toBe(false);
    // Interface vide : nommée dans les messages, pas « sur  » ni «  ».
    const empty = validateProject(router([5])).filter((x) => x.field?.startsWith('aclBindings[0]'));
    expect(empty.map((a) => a.code)).toEqual(['acl-binding-missing', 'acl-iface-unknown', 'acl-binding-direction']);
    for (const a of empty) {
      expect(a.message).not.toMatch(/sur  |«  »/);
      expect(a.message).toContain('interface non indiquée');
    }
  });

  it("exclusion DHCP qui n'est pas un objet : gardée, signalée sur son champ (EL)", () => {
    const p = parse([{ kind: 'router', id: 'r', dhcp: [{ vlanId: 10, excluded: [5, { from: '192.168.10.1', to: '192.168.10.10' }] }] }],
      [{ id: 10, name: 'A', network: '192.168.10.0/24', gateway: '192.168.10.1' }]);
    expect((p.devices[0] as RouterDevice).dhcp[0].excluded).toEqual([{ from: '', to: '' }, { from: '192.168.10.1', to: '192.168.10.10' }]);
    expect(found(p, 'dhcp-exclusion-outside')).toEqual(['dhcp[0].excluded[0]']);
  });

  it('exclusion DHCP, règles et liste d’ACL en valeur seule : gardées (I2)', () => {
    const vlans = [{ id: 10, name: 'A', network: '192.168.10.0/24', gateway: '192.168.10.1' }];
    const ex = { from: '192.168.10.1', to: '192.168.10.10' };
    const p = parse([{ kind: 'router', id: 'r', dhcp: [{ vlanId: 10, excluded: ex }] }], vlans);
    expect((p.devices[0] as RouterDevice).dhcp[0].excluded).toEqual([ex]);
    const deny = { action: 'deny', protocol: 'ip', src: { kind: 'net', cidr: '10.0.0.0/8' } };
    const acl = { id: 'a', type: 'standard', naming: 'numbered', number: 10, rules: deny };
    const q = parse([{ kind: 'router', id: 'r', interfaces: [{ iface: 'Gi0/0', ip: '10.0.0.1/24' }], acls: acl,
      aclBindings: { aclId: 'a', iface: 'Gi0/0', direction: 'in' } }]);
    expect(q.devices[0].acls!.map((x) => x.rules.length)).toEqual([1]);
    expect(generateDevice(q, q.devices[0]).flatMap((b) => b.lines).filter((l) => /access-list 10 |access-group/.test(l)))
      .toEqual([' ip access-group 10 in', 'access-list 10 deny 10.0.0.0 0.255.255.255']);
  });

  it("règle d'ACL qui n'est pas un objet : gardée, signalée sur sa ligne, jamais écrite (I1)", () => {
    const acl = { id: 'a', type: 'extended', naming: 'numbered', number: 110,
      rules: ['deny ip 10.0.0.0 0.0.0.255 any', { action: 'permit', protocol: 'ip', src: { kind: 'any' }, dst: { kind: 'any' } }] };
    const p = parse([{ kind: 'router', id: 'r', interfaces: [{ iface: 'Gi0/0', ip: '10.0.0.1/24' }], acls: [acl],
      aclBindings: [{ aclId: 'a', iface: 'Gi0/0', direction: 'in' }] }]);
    expect(p.devices[0].acls![0].rules).toHaveLength(2);
    const alerts = validateProject(p).filter((a) => a.field?.startsWith('acls[0].rules[0]'));
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts.some((a) => a.message.includes('plus permissif'))).toBe(true);
    expect(generateDevice(p, p.devices[0]).flatMap((b) => b.lines).filter((l) => l.startsWith('access-list 110')))
      .toEqual(['access-list 110 permit ip any any']);
  });

  it("ACL des lignes VTY qui n'est pas du texte : gardée invalide et signalée (R9)", () => {
    const acl = { id: 'a', type: 'standard', naming: 'numbered', number: 10, rules: [{ action: 'permit', src: { kind: 'any' } }] };
    for (const vtyAcl of [5, { id: 'a' }, true, ['a']]) {
      const p = parse([{ kind: 'switch', id: 's', acls: [acl], vtyAcl }]);
      expect(p.devices[0].vtyAcl).toBeTruthy();
      expect(p.devices[0].vtyAcl).not.toBe('a');
      expect(found(p, 'acl-binding-missing')).toEqual(['vtyAcl']);
      expect(generateDevice(p, p.devices[0]).flatMap((b) => b.lines).join()).not.toContain('access-class');
    }
    expect('vtyAcl' in parse([{ kind: 'switch', id: 's', acls: [acl], vtyAcl: null }]).devices[0]).toBe(false);
  });

  it('modulus RSA : 1024 ou 2048, sinon 2048', () => {
    for (const [m, out] of [[1024, 1024], [2048, 2048], [512, 2048], [4096, 2048], [1.5, 2048], ['1024', 2048]]) {
      expect(parse([{ kind: 'router', id: 'r', security: { ssh: { modulus: m } } }]).devices[0].security.ssh.modulus).toBe(out);
    }
  });

  it('modèle inconnu, de mauvais type ou du mauvais genre : model-unknown, seule alerte', () => {
    for (const model of ['9999', 5, null, '', '2960-24TT']) {
      const p = parse([{ kind: 'router', id: 'r', model, interfaces: [{ iface: 'Gi0/0', ip: '10.0.0.1/24' }] }]);
      expect(validateProject(p).filter((a) => !a.code.startsWith('password')).map((a) => [a.level, a.code, a.field]))
        .toEqual([['error', 'model-unknown', 'model']]);
    }
    expect(found(parse([{ kind: 'router', id: 'r' }]), 'model-unknown')).toEqual([]);
  });
  it('numéros de VLAN illisibles des listes : gardés invalides, signalés, jamais élargis', () => {
    const load = (list: unknown, native: unknown) => {
      const r = parseProjectFile(JSON.stringify({
        app: 'koala', schemaVersion: 1, name: 'x', mode: 'project',
        vlans: [{ id: 10, name: 'A', network: '192.168.10.0/24', gateway: '192.168.10.1' }],
        devices: [
          { kind: 'switch', id: 's', vlanIds: list, trunks: [{ iface: 'Gi0/1', allowedVlans: list, nativeVlan: native }] },
          { kind: 'router', id: 'r', roas: { iface: 'Gi0/0', vlanIds: list } },
        ],
      }));
      if (!r.ok) throw new Error(r.error);
      return r.project;
    };
    for (const [list, read] of [[[10, 'x', null, {}], [10, NaN]], [['x'], [NaN]], ['10', [NaN]], [10, [NaN]], [{}, [NaN]]] as const) {
      for (const native of [1, 'x']) {
        const p = load(list, native);
        const [s, r] = p.devices as [SwitchDevice, RouterDevice];
        expect([s.vlanIds, s.trunks[0].allowedVlans, r.roas!.vlanIds]).toEqual([read, read, read]);
        const invalid = validateProject(p).filter((a) => a.code === 'vlan-id-invalid');
        for (const field of ['vlanIds', 'trunks[0].allowedVlans', 'roas.vlanIds']) {
          expect(invalid.filter((a) => a.field === field).map((a) => a.message)).toEqual([expect.stringContaining('vide ou illisible')]);
        }
        expect(validateProject(p).map((a) => a.code)).not.toContain('trunk-no-vlan');
        const lines = generateDevice(p, s).flatMap((b) => b.lines);
        const want = [...(read.length > 1 ? ['10'] : [])];
        if (native === 1) want.unshift('1');
        expect(lines.filter((l) => l.includes('allowed vlan'))).toEqual([` switchport trunk allowed vlan ${want.join(',') || 'none'}`]);
        expect([...lines, ...generateDevice(p, r).flatMap((b) => b.lines)].join('\n')).not.toMatch(/NaN|null/);
        const again = parseProjectFile(serializeProject(p, { includePasswords: true }));
        expect(again.ok && again.project).toEqual(p);
      }
    }
    for (const none of [undefined, null]) {
      const [s, r] = load(none, 1).devices as [SwitchDevice, RouterDevice];
      expect([s.vlanIds, s.trunks[0].allowedVlans, r.roas!.vlanIds]).toEqual([[], [], []]);
    }
  });
});

describe("type d'ACL illisible : signalé, jamais élargi", () => {
  const base = { id: 'a', naming: 'numbered', number: 110, name: 'FILTRE', rules: [
    { action: 'permit', protocol: 'tcp', src: { kind: 'any' }, dst: { kind: 'host', ip: '10.0.0.5' }, port: 80, remark: 'web' },
  ] };
  const load = (acl: object, kind: 'router' | 'switch' = 'router', model?: string) => {
    const r = parseProjectFile(JSON.stringify({
      app: 'koala', schemaVersion: 1, name: 'x', mode: 'project', vlans: [],
      devices: [{ kind, id: 'd', ...(model ? { model } : {}), acls: [{ ...base, ...acl }], vtyAcl: 'a',
        ...(kind === 'router' ? { interfaces: [{ iface: 'Gi0/0', ip: '10.0.0.1/24' }], aclBindings: [{ aclId: 'a', iface: 'Gi0/0', direction: 'in' }] } : {}) }],
    }));
    if (!r.ok) throw new Error(r.error);
    return r.project;
  };
  const acls = (p: ReturnType<typeof load>) => generateDevice(p, p.devices[0]).flatMap((b) => b.lines)
    .filter((l) => /access-list|^ (permit|deny|remark)|access-group|access-class/.test(l));
  const alerts = (p: ReturnType<typeof load>) => validateProject(p).filter((a) => a.code.startsWith('acl-'));

  it('un seul refus est écrit, et l’ACL reste appliquée', () => {
    for (const type of ['zzz', undefined, null, 3, 'Extended']) {
      const p = load({ type });
      expect(acls(p)).toEqual([' ip access-group 110 in', 'no access-list 110', 'access-list 110 deny ip any any', ' access-class 110 in']);
      expect(alerts(p)).toEqual([expect.objectContaining({ code: 'acl-type-invalid', level: 'error', field: 'acls[0].type' })]);
      expect(alerts(p)[0].message).toContain('seulement un refus de tout');
      const again = parseProjectFile(serializeProject(p, { includePasswords: true }));
      expect(again.ok && again.project).toEqual(p);
    }
    expect(acls(load({ type: 'zzz', number: 10 }))).toEqual(
      [' ip access-group 10 in', 'no access-list 10', 'access-list 10 deny any', ' access-class 10 in']);
    expect(acls(load({ type: 'zzz', naming: 'named' }))).toEqual(
      [' ip access-group FILTRE in', 'no ip access-list standard FILTRE', 'ip access-list standard FILTRE', ' deny any', ' access-class FILTRE in']);
  });

  it('2960 : numérotée 100 à 199, traitée comme une étendue, rien n’est écrit (R6)', () => {
    const sw = load({ type: 'zzz' }, 'switch');
    expect(acls(sw)).toEqual([]);
    expect(alerts(sw).map((a) => a.code)).toEqual(['acl-type-invalid']);
    const msg = alerts(sw)[0].message;
    expect(msg).not.toContain('refus de tout');
    expect(msg).toContain("numéro d'ACL étendue");
    expect(msg).toContain('access-class');
    expect(msg).toMatch(/Choisis « standard » et un numéro de 1 à 99 : les lignes VTY ne sont pas filtrées tant que l'ACL n'est pas écrite\.$/);
    // Numéro 200, hors de toute plage : acl-number-range, sans parler de numéro d'ACL étendue (M1).
    const out = load({ type: 'zzz', number: 200 }, 'switch');
    expect(acls(out)).toEqual([]);
    expect(alerts(out).map((a) => a.code)).toEqual(['acl-number-range', 'acl-type-invalid']);
    expect(alerts(out)[1].message).not.toContain("numéro d'ACL étendue");
    // Numéro standard ou ACL nommée : un refus de tout reste écrit sur le 2960.
    expect(acls(load({ type: 'zzz', number: 10 }, 'switch'))).toEqual(['no access-list 10', 'access-list 10 deny any', ' access-class 10 in']);
    expect(alerts(load({ type: 'zzz', number: 10 }, 'switch'))[0].message).toContain('seulement un refus de tout');
    expect(acls(load({ type: 'zzz', naming: 'named' }, 'switch'))).toEqual(
      ['no ip access-list standard FILTRE', 'ip access-list standard FILTRE', ' deny any', ' access-class FILTRE in']);
    // Le 3560 écrit les étendues : le refus de tout reste.
    const l3 = load({ type: 'zzz' }, 'switch', '3560-24PS');
    expect(acls(l3)).toEqual(['no access-list 110', 'access-list 110 deny ip any any', ' access-class 110 in']);
    expect(alerts(l3)[0].message).toContain('seulement un refus de tout');
  });

  it('numéro hors de toute plage : pas écrite, sans promettre un refus', () => {
    const p = load({ type: 'zzz', number: 300 });
    expect(acls(p)).toEqual([]);
    const a = alerts(p);
    expect(a.map((x) => x.code)).toEqual(['acl-number-range', 'acl-type-invalid']);
    expect(a[0].message).toContain('1 à 199');
    expect(a[1].message).not.toContain('refus de tout');
  });

  it('règle illisible ou sans règle : seul le type est signalé', () => {
    for (const rules of [[], [{ action: 'deny', src: 5 }], [{ action: 'permit', src: { kind: 'net', cidr: '10.9.9.1/24' } }]]) {
      expect(alerts(load({ type: 'zzz', rules })).map((a) => a.code)).toEqual(['acl-type-invalid']);
    }
  });
});

describe('fichier démesuré : refusé avant de figer la page', () => {
  const file = (change: (p: any) => void) => {
    const raw = JSON.parse(JSON.stringify(newProject('P', 'project')));
    raw.devices = [JSON.parse(JSON.stringify(newSwitch()))];
    change(raw);
    return parseProjectFile(JSON.stringify(raw));
  };
  it('plus de 500 équipements', () => {
    const r = file((x) => { x.devices = Array.from({ length: 501 }, (_, i) => ({ ...x.devices[0], id: `d${i}` })); });
    expect(r).toEqual({ ok: false, error: expect.stringContaining('500 équipements') });
    expect(file((x) => { x.devices = Array.from({ length: 500 }, (_, i) => ({ ...x.devices[0], id: `d${i}` })); }).ok).toBe(true);
  });
  it('un port de 80 000 espaces : lu sans figer la page', () => {
    const t = performance.now();
    expect(file((x) => { x.devices[0].trunks = [{ iface: 'Gi0/1', allowedVlans: [], nativeVlan: 1, link: { deviceId: 'b', iface: ' '.repeat(80000) } }]; }).ok).toBe(true);
    expect(performance.now() - t).toBeLessThan(300);
  });
});

it('le fichier dit avec quelle version de Koala il a été écrit', () => {
  for (const includePasswords of [true, false]) {
    expect(JSON.parse(serializeProject(newProject('TP', 'project'), { includePasswords })).koalaVersion).toBe(APP_VERSION);
  }
});

describe('listes et fichiers démesurés : refusés, avec la raison', () => {
  const raw = () => JSON.parse(serializeProject({ ...newProject('P', 'project'), devices: [newSwitch()] }, { includePasswords: false }));
  const why = (change: (p: any) => void) => { const p = raw(); change(p); const r = parseProjectFile(JSON.stringify(p)); return r.ok ? null : r.error; };
  const many = (n: number, x: object) => Array.from({ length: n }, () => x);
  it('trop de lignes de ports ou de VLAN', () => {
    expect(why((p) => { p.devices[0].access = many(51, { ports: 'Fa0/1', vlanId: 10 }); })).toContain('51');
    expect(why((p) => { p.devices[0].access = many(50, { ports: 'Fa0/1', vlanId: 10 }); })).toBeNull();
    expect(why((p) => { p.vlans = many(1001, { id: 10, name: 'A', network: '', gateway: '' }); })).toContain('1001');
    expect(why((p) => { p.vlans = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, name: 'A', network: '', gateway: '' })); })).toBeNull();
  });
  it('tous les VLAN possibles sur un trunk : accepté', () => {
    expect(why((p) => { p.devices[0].trunks = [{ iface: 'Gi0/1', allowedVlans: Array.from({ length: 4094 }, (_, i) => i + 1), nativeVlan: 1 }]; })).toBeNull();
  });
  it('fichier de plus de 5 Mo, ou imbriqué à l’excès', () => {
    expect(why((p) => { p.name = 'x'.repeat(5_000_001); })).toContain('5 Mo');
    expect(() => parseProjectFile('{"app":"koala","schemaVersion":1,"vlans":[],"devices":[],"x":' + '['.repeat(100000) + ']'.repeat(100000) + '}')).not.toThrow();
  });
});
