import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { broadcastOf, networkOf, parseCidr, parseIp } from '../../src/addressing/ip';
import { computeVlsm, vlsmTableText } from '../../src/addressing/vlsm';
import { generateDevice } from '../../src/generators/cisco-ios/index';
import { renderConfig } from '../../src/generators/render';
import type { Project } from '../../src/model/types';
import { parseProjectFile } from '../../src/persistence/file';
import { validateProject } from '../../src/validation/index';

// Vite réécrit « new URL(..., import.meta.url) » en adresse http : on passe par une variable.
const SELF = import.meta.url;
const HERE = fileURLToPath(new URL('.', SELF));
/** Tous les *.project.json du dossier : un nouveau projet de référence est toujours contrôlé. */
const PROJECTS = readdirSync(HERE).filter((f) => f.endsWith('.project.json')).map((f) => f.slice(0, -'.project.json'.length)).sort();

/** Alertes attendues (codes, dans l'ordre) ; un projet absent d'ici ne doit en avoir aucune. */
const EXPECTED_ALERTS: Record<string, string[]> = {
  // SSH sans mot de passe enable : « enable » est refusé à distance, c'est voulu dans cette maquette.
  'sans-mots-de-passe': ['ssh-no-enable'],
};

it('découvre les projets de référence, nouveaux compris', () => {
  expect(PROJECTS).toEqual(expect.arrayContaining(['acl', 'l3', 'nat', 'options', 'rip', 'roas', 'sans-mots-de-passe']));
});

function load(name: string): Project {
  const text = readFileSync(join(HERE, `${name}.project.json`), 'utf8');
  const result = parseProjectFile(text);
  if (!result.ok) throw new Error(`${name}.project.json : ${result.error}`);
  return result.project;
}

describe.each(PROJECTS)('projet de référence %s', (name) => {
  const project = load(name);

  it('a exactement les alertes attendues', () => {
    expect(validateProject(project).map((a) => a.code)).toEqual(EXPECTED_ALERTS[name] ?? []);
  });

  it.each(project.devices.map((d) => [d.hostname, d] as const))('%s correspond à la config de référence', async (hostname, device) => {
    const config = renderConfig(generateDevice(project, device), { comments: true });
    const fichier = `${name}.${hostname}.expected.txt`;
    // Une référence absente fait échouer le test : sinon elle serait recréée à partir du code, sans vérification.
    if (!existsSync(join(HERE, fichier)) && process.env.KOALA_NOUVELLE_REFERENCE !== '1') {
      throw new Error(`référence absente : ${fichier}. Pour créer une nouvelle référence, relance avec KOALA_NOUVELLE_REFERENCE=1, `
        + 'puis vérifie-la dans Packet Tracer.');
    }
    // Les commentaires nomment la notion (switch de niveau 3), pas un modèle.
    expect(config).not.toMatch(/\b(2960|3560|3650)\b/);
    await expect(config).toMatchFileSnapshot(`./${fichier}`);
  });
});

/**
 * Empreintes des références collées dans Packet Tracer (voir PT-CHECK.md) : une référence qui change
 * doit être revérifiée avant de mettre à jour son empreinte dans pt-checked.json.
 */
describe('références vérifiées dans Packet Tracer (pt-checked.json)', () => {
  const verifiees = JSON.parse(readFileSync(join(HERE, 'pt-checked.json'), 'utf8')) as { note: string; empreintes: Record<string, string> };
  const references = readdirSync(HERE).filter((f) => f.endsWith('.expected.txt')).map((f) => f.slice(0, -'.expected.txt'.length));
  /**
   * sha256 tronqué à 16 caractères des seules lignes de commandes : l'IOS ignore les commentaires « ! »,
   * les reformuler ne demande pas de revérification. Fins de ligne ramenées à LF (le dépôt peut extraire en CRLF).
   */
  const empreinte = (ref: string) => {
    const commandes = readFileSync(join(HERE, `${ref}.expected.txt`), 'utf8').replace(/\r\n/g, '\n')
      .split('\n').filter((l) => !l.trimStart().startsWith('!')).join('\n');
    return createHash('sha256').update(commandes).digest('hex').slice(0, 16);
  };

  for (const ref of references) {
    if (ref in verifiees.empreintes) {
      it(`${ref} n'a pas changé depuis sa vérification`, () => {
        expect(empreinte(ref), 'référence modifiée : à revérifier dans Packet Tracer, puis mettre à jour pt-checked.json').toBe(verifiees.empreintes[ref]);
      });
    } else {
      // Pas d'échec : de nouvelles références peuvent arriver avant leur passage dans Packet Tracer.
      it.todo(`${ref} : pas encore vérifiée dans Packet Tracer (empreinte ${empreinte(ref)} à ajouter dans pt-checked.json après vérification)`);
    }
  }

  it('chaque empreinte correspond à une référence existante', () => {
    expect(Object.keys(verifiees.empreintes).filter((ref) => !references.includes(ref))).toEqual([]);
  });
});

describe('exemple du TP (docs/exemples/lycee-koala.json)', () => {
  const dir = join(HERE, '../../docs/exemples');
  const read = (file: string) => readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n');
  const result = parseProjectFile(read('lycee-koala.json'));
  if (!result.ok) throw new Error(`lycee-koala.json : ${result.error}`);
  const project = result.project;

  it('est valide (ni erreur ni avertissement)', () => {
    expect(validateProject(project)).toEqual([]);
  });

  it('le pool DHCP de l’Admin distribue au moins 20 adresses (C7)', () => {
    const r1 = project.devices.find((d) => d.hostname === 'R1');
    if (r1?.kind !== 'router') throw new Error('R1 absent');
    const pool = r1.dhcp.find((x) => x.vlanId === 10)!;
    const cidr = parseCidr(project.vlans.find((v) => v.id === 10)!.network)!;
    const net = networkOf(cidr.ip, cidr.prefix);
    let free = 0;
    for (let ip = net + 1; ip < broadcastOf(net, cidr.prefix); ip++) {
      if (!pool.excluded.some((e) => ip >= parseIp(e.from)! && ip <= parseIp(e.to)!)) free++;
    }
    expect(free).toBeGreaterThanOrEqual(20);
  });

  it('le ROAS coche le VLAN natif, comme le guide le fait faire (C2)', () => {
    const r1 = project.devices.find((d) => d.hostname === 'R1');
    if (r1?.kind !== 'router') throw new Error('R1 absent');
    expect(r1.roas!.vlanIds).toContain(r1.roas!.nativeVlan);
  });

  it.each(project.devices.map((d) => [d.hostname, d] as const))('docs/exemples/%s.txt est identique à la génération sans commentaires', (hostname, device) => {
    const config = renderConfig(generateDevice(project, device), { comments: false });
    expect(config.replace(/\r\n/g, '\n')).toBe(read(`${hostname}.txt`));
  });
});

it('docs/exemples/vlsm.txt est le tableau VLSM calculé', () => {
  const { rows } = computeVlsm('172.16.0.0/24', [
    { label: 'Eleves', hosts: 100, kind: 'vlan', vlanId: 30 },
    { label: 'Profs', hosts: 50, kind: 'vlan', vlanId: 20 },
    { label: 'Admin', hosts: 20, kind: 'vlan', vlanId: 10 },
  ], 'last');
  const file = readFileSync(join(HERE, '../../docs/exemples/vlsm.txt'), 'utf8').replace(/\r\n/g, '\n');
  expect(vlsmTableText(rows)).toBe(file.trimEnd());
});
