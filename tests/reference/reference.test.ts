import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios/index';
import { renderConfig } from '../../src/generators/render';
import type { Project } from '../../src/model/types';
import { parseProjectFile } from '../../src/persistence/file';
import { validateProject } from '../../src/validation/index';

const PROJECTS = ['roas', 'switch-seul', 'routeur-routes'];

function load(name: string): Project {
  const text = readFileSync(join(process.cwd(), 'tests', 'reference', `${name}.project.json`), 'utf8');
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
