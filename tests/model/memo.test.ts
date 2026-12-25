import { afterEach, describe, expect, it, vi } from 'vitest';
import { campus, mutate } from '../../bench/projects.mjs';
import { MODELS } from '../../src/catalog/models';
import { generateDevice } from '../../src/generators/cisco-ios';
import { audit, deviceOf, during, ofDevice, ofDeviceAndPlan, ofProject, settle } from '../../src/model/memo';
import type { Device, Project } from '../../src/model/types';
import { projectKey, serializeProject } from '../../src/persistence/file';
import { EXAMPLES } from '../../src/ui/examples';
import { facePorts } from '../../src/ui/ports';
import { cordsOf } from '../../src/ui/schema/hosts';
import { wiredPorts } from '../../src/ui/schema/link-edit';
import { wiresOf } from '../../src/ui/schema/wires';
import { RULES, validateProject } from '../../src/validation';
import { hostNet } from '../../src/validation/host-net';
import { recheck, wrong } from './recheck';

const project = () => campus(4, 3);
afterEach(() => { audit.hit = undefined; wrong.length = 0; });

describe('mémoire des calculs', () => {
  it('ne garde rien d’un projet que l’on peut encore modifier', () => {
    const p = project();
    const count = vi.fn((q: Project) => q.devices.length);
    const read = ofProject(count);
    expect(read(p)).toBe(4);
    p.devices.pop();
    expect(read(p)).toBe(3);
    expect(count).toHaveBeenCalledTimes(2);
  });

  it('ne recalcule que l’équipement qui a changé, et tous quand le plan change', () => {
    const p = settle(project());
    const seen: string[] = [];
    const read = ofDeviceAndPlan((_: Project, d) => { seen.push(d.id); return d.id; });
    const all = (q: Project) => { seen.length = 0; for (const d of q.devices) read(q, d); return seen.length; };
    expect(all(p)).toBe(4);
    expect(all(p)).toBe(0);
    const next = settle({ ...p, devices: p.devices.map((d, i) => (i === 2 ? { ...d, hostname: 'AUTRE' } : d)) });
    expect(all(next)).toBe(1);
    expect(all(settle({ ...next, vlans: [...next.vlans] }))).toBe(4);
  });

  it('oublie, à la fin du passage, ce qu’il a gardé d’un projet vivant', () => {
    const p = project();
    const count = vi.fn(() => ({}));
    const read = ofDevice(count);
    during(p, () => { read(p.devices[0]); read(p.devices[0]); });
    expect(count).toHaveBeenCalledTimes(1);
    during(p, () => read(p.devices[0]));
    expect(count).toHaveBeenCalledTimes(2);
  });

  it('un résultat gardé puis modifié par celui qui l’a demandé est signalé, quelle que soit sa forme', () => {
    audit.hit = recheck;
    const p = settle(project());
    const read = ofDevice((d: Device) => ({ ids: new Set([d.id]) }));
    read(p.devices[0]).ids.add('intrus');
    read(p.devices[1]);
    read(p.devices[1]);
    expect(wrong).toEqual([]);
    read(p.devices[0]);
    expect(wrong).toHaveLength(1);
    // Le bon résultat est vide, pas celui gardé.
    const none = ofDevice((_: Device) => new Map<string, object>());
    none(p.devices[0]).set('intrus', {});
    none(p.devices[0]);
    expect(wrong).toHaveLength(2);
  });

  it('trouve un équipement, projet vivant ou gardé', () => {
    const p = project();
    expect(deviceOf(p, 'd1')).toBe(p.devices[1]);
    expect(deviceOf(settle(p), 'd1')).toBe(p.devices[1]);
    expect(deviceOf(p, 'perdu')).toBeUndefined();
    expect(deviceOf(p, undefined)).toBeUndefined();
  });
});

/** Un seul équipement change, sur ce que ses voisins lisent chez lui : usage de ses ports, adresses, routage. */
function touch(p: Project, base: Project, i: number): Project {
  const at = i % p.devices.length;
  const d = structuredClone(p.devices[at]) as unknown as Record<string, unknown>;
  const old = base.devices.find((x) => x.id === d.id) as unknown as Record<string, unknown>;
  const key = ['trunks', 'access', 'l3', 'interfaces', 'rip', 'roas', 'model'][Math.floor(i / p.devices.length) % 7];
  if (key in d && old) d[key] = JSON.stringify(d[key]) !== JSON.stringify(old[key]) ? structuredClone(old[key]) : Array.isArray(d[key]) ? [] : key === 'model' ? (d.kind === 'switch' ? '2960-24TT' : '1941') : undefined;
  return { ...p, devices: p.devices.map((x, k) => (k === at ? d as unknown as typeof x : x)) };
}

/** Tout ce que l'application tire d'un projet. */
function results(p: Project): unknown {
  const attempt = <T>(run: () => T) => { try { return run(); } catch (e) { return String(e); } };
  return {
    alerts: validateProject(p).map(({ fix, ...a }) => ({ ...a, fix: fix && [fix.label, fix.safe] })),
    configs: p.devices.map((d) => attempt(() => generateDevice(p, d))),
    wires: attempt(() => [...wiresOf(p), ...cordsOf(p)]),
    ports: p.devices.map((d) => attempt(() => [facePorts(p, d), [...wiredPorts(p, d)]])),
    hosts: p.hosts?.map((h) => attempt(() => hostNet(p, h))),
    key: projectKey(p),
    files: [serializeProject(p, { includePasswords: true }), serializeProject(p, { includePasswords: false })],
  };
}

describe('modifications à la suite', () => {
  const bases: [string, Project][] = [...EXAMPLES.map((e): [string, Project] => [e.id, e.open()]), ['campus', campus(14, 20)]];
  it.each(bases)('%s : le résultat gardé d’une étape à l’autre est celui d’un calcul complet', (_, base) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    let p = settle(structuredClone(base));
    for (let i = 0; i < 40; i++) {
      // Une étape sur quatre : tout refaire à chaque lecture est long.
      audit.hit = i % 4 ? undefined : recheck;
      // Comme l'application : tout ce qui n'a pas changé reste le même objet.
      const old = new Map<string, object>([p.vlans, ...p.devices, ...(p.hosts ?? [])].map((x) => [JSON.stringify(x), x]));
      const share = <T extends object>(x: T): T => (old.get(JSON.stringify(x)) as T) ?? x;
      const q = i < 20 ? mutate(i % 8 === 7 ? base : p, i * 7919 + base.devices.length, 1 + (i % 3), MODELS.map((m) => m.key)) : touch(i === 20 ? structuredClone(base) : p, base, (i - 20) * 5);
      p = settle({ ...q, vlans: share(q.vlans), devices: q.devices.map(share), ...(q.hosts && { hosts: q.hosts.map(share) }) });
      expect(results(p), `étape ${i}`).toEqual(results(structuredClone(p)));
      expect(wrong, `étape ${i}`).toEqual([]);
    }
  }, 20_000);
});

describe('règles qui regardent chaque équipement à part', () => {
  it.each(EXAMPLES.map((e) => [e.id, e.open()] as const))('%s : elles ne lisent que cet équipement, le plan et le mode', (_, p) => {
    for (const { hostname, id } of p.devices) {
      const alone = new Proxy({ ...p, devices: p.devices.filter((d) => d.id === id) }, {
        get: (o, k) => {
          if (k !== 'vlans' && k !== 'mode' && k !== 'devices') throw new Error(`${hostname} : lecture de « ${String(k)} »`);
          return o[k];
        },
      });
      for (const rule of RULES) if (rule.each) expect(() => rule.run(alone)).not.toThrow();
    }
  });
});

describe('texte du fichier et clé, assemblés par équipement', () => {
  it.each(EXAMPLES.map((e) => [e.id, e.open()] as const))('%s : le même texte que d’un seul tenant', (_, p) => {
    const { app, schemaVersion, ...rest } = p;
    const text = serializeProject(p, { includePasswords: true });
    expect(text).toBe(JSON.stringify({ app, schemaVersion, koalaVersion: JSON.parse(text).koalaVersion, ...rest }, null, 2));
  });

  it('retire les mots de passe, même après un enregistrement qui les garde', () => {
    const p = settle(project());
    expect(serializeProject(p, { includePasswords: true })).toContain('Cisco2026');
    expect(serializeProject(p, { includePasswords: false })).not.toMatch(/Cisco2026|Console2026|Vty2026|Admin2026/);
    expect(p.devices[0].security.enableSecret).toBe('Cisco2026');
  });

  it('aucun champ secret n’échappe au retrait, même ajouté plus tard', () => {
    const p = project();
    const mark = (o: object) => { for (const [k, v] of Object.entries(o)) { if (v && typeof v === 'object') mark(v); else if (typeof v === 'string' && /secret|password/i.test(k)) Object.assign(o, { [k]: 'REPERE' }); } };
    mark(p);
    expect(serializeProject(p, { includePasswords: true })).toContain('REPERE');
    expect(serializeProject(p, { includePasswords: false })).not.toContain('REPERE');
  });
});
