import { readFileSync } from 'node:fs';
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
const PROJECTS = ['roas', 'switch-seul', 'routeur-routes', 'switch-trunk-defaut', 'nat', 'acl', 'l3', 'rip'];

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
