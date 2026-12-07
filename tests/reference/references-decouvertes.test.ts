import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios/index';
import { renderConfig } from '../../src/generators/render';
import type { Project } from '../../src/model/types';
import { parseProjectFile } from '../../src/persistence/file';
import { validateProject } from '../../src/validation/index';

/*
 * reference.test.ts garde une liste fixe de projets : celui-ci découvre tous les *.project.json du dossier,
 * pour qu'un nouveau projet de référence soit toujours contrôlé et comparé à ses *.expected.txt.
 */

// Vite réécrit « new URL(..., import.meta.url) » en adresse http : on passe par une variable.
const SELF = import.meta.url;
const HERE = fileURLToPath(new URL('.', SELF));
const PROJECTS = readdirSync(HERE).filter((f) => f.endsWith('.project.json')).map((f) => f.replace(/\.project\.json$/, '')).sort();

/** Alertes attendues (codes, dans l'ordre) ; un projet absent d'ici doit n'en avoir aucune. */
const EXPECTED_ALERTS: Record<string, string[]> = {
  // SSH sans mot de passe enable : « enable » est refusé à distance, c'est voulu dans cette maquette.
  'sans-mots-de-passe': ['ssh-no-enable'],
};

function load(name: string): Project {
  const result = parseProjectFile(readFileSync(join(HERE, `${name}.project.json`), 'utf8'));
  if (!result.ok) throw new Error(`${name}.project.json : ${result.error}`);
  return result.project;
}

it('découvre les projets de référence, nouveaux compris', () => {
  expect(PROJECTS).toEqual(expect.arrayContaining(['options', 'sans-mots-de-passe', 'roas']));
});

describe.each(PROJECTS)('projet de référence découvert %s', (name) => {
  const project = load(name);

  it('a exactement les alertes attendues', () => {
    expect(validateProject(project).map((a) => a.code)).toEqual(EXPECTED_ALERTS[name] ?? []);
  });

  it.each(project.devices.map((d) => [d.hostname, d] as const))('%s correspond à la config de référence', async (hostname, device) => {
    const config = renderConfig(generateDevice(project, device), { comments: true });
    await expect(config).toMatchFileSnapshot(`./${name}.${hostname}.expected.txt`);
  });
});
