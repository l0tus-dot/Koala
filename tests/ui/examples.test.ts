import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { EXAMPLES, LEVELS } from '../../src/ui/examples';
import { generateDevice } from '../../src/generators/cisco-ios/index';
import { renderConfig } from '../../src/generators/render';
import { parseProjectFile, serializeProject } from '../../src/persistence/file';
import { wiresOf } from '../../src/ui/schema/wires';
import { validateProject } from '../../src/validation/index';

describe.each(EXAMPLES.map((e) => [e.title, e] as const))('exemple « %s »', (_, e) => {
  const p = e.open();

  it('fichier valable : enregistré puis rouvert, il revient à l’identique', () => {
    expect(parseProjectFile(serializeProject(p, { includePasswords: true }))).toEqual({ ok: true, project: p });
  });

  it('aucune alerte, et une configuration pour chaque équipement', () => {
    expect(validateProject(p).map((a) => a.message)).toEqual([]);
    for (const d of p.devices) {
      const text = renderConfig(generateDevice(p, d), { comments: true });
      expect(text).toContain(`hostname ${d.hostname}`);
      // Accès à distance chiffré partout.
      expect(text).toContain('transport input ssh');
      expect(text).not.toMatch(/undefined|NaN/);
    }
  });

  it('un seul réseau d’un seul tenant, chaque câble écrit aux deux bouts', () => {
    const wires = wiresOf(p);
    // Un port mal écrit ferait disparaître son câble : tout lien de niveau 2 ou routé, sauf Internet, doit en avoir un.
    const bare = p.devices.flatMap((d) => (d.kind === 'router' ? d.interfaces.filter((i) => i.nat !== 'outside') : [...d.trunks, ...(d.l3?.routedPorts ?? [])]).filter((x) => !x.link));
    expect(bare).toEqual([]);
    expect(wires.filter((w) => w.kind === 'partial' || w.oneSided)).toEqual([]);
    const reached = new Set([p.devices[0].id]);
    for (const _d of p.devices) for (const w of wires) if (reached.has(w.a.id) || reached.has(w.b.id)) reached.add(w.a.id).add(w.b.id);
    expect(reached.size).toBe(p.devices.length);
  });

  it('chaque ouverture part de l’original', () => {
    e.open().devices[0].hostname = 'MODIFIE';
    expect(e.open()).toEqual(p);
  });
});

it('postes et serveurs ne changent aucune commande : configurations identiques à celles de la 2.3', () => {
  const print = (e: (typeof EXAMPLES)[number]) => {
    const p = e.open();
    return createHash('sha256').update(p.devices.map((d) => renderConfig(generateDevice(p, d), { comments: true })).join('\n')).digest('hex').slice(0, 16);
  };
  // Relevé avant leur ajout. Une commande changée exprès : relever à nouveau.
  expect(Object.fromEntries(EXAMPLES.map((e) => [e.id, print(e)]))).toMatchInlineSnapshot(`
    {
      "agences": "ca8a2faf36dbbd32",
      "boulangerie": "67930c81ebb78676",
      "hotel": "3814ecfbf3ef19c4",
      "lycee": "ebddb762714401ad",
      "mediatheque": "054e5930ed82451b",
      "transporteur": "70ec838656fd2625",
    }
  `);
});

it('chaque exemple a des machines, branchées, aux adresses que citent ses règles', () => {
  for (const e of EXAMPLES) {
    const p = e.open();
    expect(p.hosts!.length).toBeGreaterThan(2);
    expect(p.hosts!.filter((h) => !h.link || (!h.dhcp && !h.ip))).toEqual([]);
    const ips = p.hosts!.map((h) => h.ip);
    // Serveurs publiés sur Internet, et serveurs DNS internes.
    const cited = p.devices.flatMap((d) => [...((d.kind === 'router' && d.nat?.statics) || []).map((s) => s.localIp), ...((d.kind === 'router' ? d.dhcp : d.l3?.dhcp) ?? []).map((x) => x.dns).filter((x) => x.startsWith('10.'))]);
    expect(cited.filter((ip) => !ips.includes(ip))).toEqual([]);
  }
  const ips = (id: string) => EXAMPLES.find((e) => e.id === id)!.open().hosts!.map((h) => h.ip);
  expect(ips('hotel')).toEqual(expect.arrayContaining(['10.20.20.10', '10.20.20.20']));
  expect(ips('transporteur')).toEqual(expect.arrayContaining(['10.1.150.10', '10.1.150.20']));
});

it('du plus simple au plus complexe : par niveau, puis par nombre d’équipements', () => {
  const rank = EXAMPLES.map((e) => LEVELS.indexOf(e.level) * 1000 + e.open().devices.length);
  expect(rank).toEqual([...rank].sort((a, b) => a - b));
  expect(new Set(EXAMPLES.map((e) => e.level))).toEqual(new Set(LEVELS));
});
