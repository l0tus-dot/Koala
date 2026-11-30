import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios/index';
import { renderConfig } from '../../src/generators/render';
import type { Project } from '../../src/model/types';
import { parseProjectFile } from '../../src/persistence/file';
import { validateProject } from '../../src/validation/index';

// Vite réécrit « new URL(..., import.meta.url) » en adresse http : on passe par une variable.
const SELF = import.meta.url;
const HERE = fileURLToPath(new URL('.', SELF));
const PROJECTS = ['roas', 'switch-seul', 'routeur-routes', 'switch-trunk-defaut', 'nat'];

function load(name: string): Project {
  const text = readFileSync(join(HERE, `${name}.project.json`), 'utf8');
  const result = parseProjectFile(text);
  if (!result.ok) throw new Error(`${name}.project.json : ${result.error}`);
  return result.project;
}

describe.each(PROJECTS)('projet de référence %s', (name) => {
  const project = load(name);

  it('est valide (ni erreur ni avertissement)', () => {
    expect(validateProject(project)).toEqual([]);
  });

  it.each(project.devices.map((d) => [d.hostname, d] as const))('%s correspond à la config de référence', async (hostname, device) => {
    const config = renderConfig(generateDevice(project, device), { comments: true });
    await expect(config).toMatchFileSnapshot(`./${name}.${hostname}.expected.txt`);
  });
});
