import { describe, expect, it } from 'vitest';
import { newHost } from '../../src/model/factories';
import type { NetTest, Project } from '../../src/model/types';
import { MAX_NET_TESTS, parseProjectFile, projectKey, serializeProject } from '../../src/persistence/file';
import { validProject } from '../validation/helpers';

const pc = { kind: 'host', id: 'h1', name: 'PC1' } as const;
const TESTS: NetTest[] = [
  { id: 't1', from: pc, to: { kind: 'internet' }, protocol: 'icmp', port: null, expect: 'pass' },
  { id: 't2', from: { kind: 'internet' }, to: { kind: 'ip', ip: '203.0.113.5' }, protocol: 'tcp', port: 443, expect: 'block' },
];
const withTests = (tests = TESTS): Project => ({ ...validProject(), hosts: [{ ...newHost('pc'), id: 'h1', name: 'PC1' }], tests });
/** Fichier dont change a touché le contenu brut. */
function open(change: (raw: any) => void) {
  const raw = JSON.parse(serializeProject(withTests(), { includePasswords: true }));
  change(raw);
  return parseProjectFile(JSON.stringify(raw));
}
function read(change: (raw: any) => void): Project {
  const back = open(change);
  if (!back.ok) throw new Error(back.error);
  return back.project;
}

describe('plan de tests dans le fichier', () => {
  it('aller-retour à l’identique, sans changer la version du schéma', () => {
    expect(read(() => {})).toEqual(withTests());
    expect(read(() => {}).schemaVersion).toBe(1);
  });

  it('liste vide : ni écrite, ni lue, ni vue comme une modification', () => {
    const { tests: _, ...without } = withTests();
    expect(serializeProject(withTests([]), { includePasswords: true })).toBe(serializeProject(without, { includePasswords: true }));
    expect(projectKey(withTests([]))).toBe(projectKey(without));
    expect(projectKey(withTests())).not.toBe(projectKey(without));
    for (const tests of [[], 'non', null, {}, [null, 3]]) expect('tests' in read((x) => { x.tests = tests; })).toBe(false);
  });

  it('valeurs illisibles : le test reste, à compléter', () => {
    const [t] = read((x) => { x.tests = [{ id: 4, from: 'PC1', to: { kind: 'lune' }, protocol: 'ftp', port: '80', expect: 'peut-être' }]; }).tests!;
    const nobody = { kind: 'host', id: '', name: '' };
    expect(t).toEqual({ id: expect.any(String), from: nobody, to: nobody, protocol: 'icmp', port: null, expect: '' });
    // Protocole illisible : devenu un ping, il ne garde pas une réponse donnée pour autre chose.
    expect(read((x) => { x.tests[1].protocol = 'ftp'; }).tests![1]).toMatchObject({ protocol: 'icmp', port: null, expect: '' });
    expect(read((x) => { x.tests[1].to = { kind: 'ip', ip: 12 }; }).tests![1].to).toEqual({ kind: 'ip', ip: '' });
  });

  it.each([0, -1, 65536, 1.5, '443', null, undefined])('port %s : oublié', (port) => {
    expect(read((x) => { x.tests[1].port = port; }).tests![1]).toMatchObject({ protocol: 'tcp', port: null });
  });

  it('un ping n’a pas de port', () => {
    expect(read((x) => { x.tests[0].port = 80; }).tests![0].port).toBeNull();
  });

  it('champs inconnus retirés, textes bornés', () => {
    const p = read((x) => {
      Object.assign(x.tests[0], { resultat: 'ok' });
      Object.assign(x.tests[0].from, { html: '<b>', name: 'x'.repeat(5000) });
      x.tests[1].to.ip = '1'.repeat(5000);
    });
    expect(Object.keys(p.tests![0]).sort()).toEqual(['expect', 'from', 'id', 'port', 'protocol', 'to']);
    expect(p.tests![0].from).toEqual({ ...pc, name: 'x'.repeat(100) });
    expect(p.tests![1].to).toEqual({ kind: 'ip', ip: '1'.repeat(100) });
  });

  it('machine absente : le test reste, avec le nom connu', () => {
    const p = read((x) => { delete x.hosts; });
    expect(p.tests).toEqual(TESTS);
  });

  it('identifiant déjà pris, ou piégé : un neuf', () => {
    const ids = read((x) => { x.tests[0].id = 'h1'; x.tests[1].id = '__proto__'; }).tests!.map((t) => t.id);
    expect(ids).not.toContain('h1');
    expect(ids).not.toContain('__proto__');
  });

  it('trop de tests : fichier refusé, avec la raison ; à la limite, accepté', () => {
    const many = (n: number) => open((x) => { x.tests = Array.from({ length: n }, () => x.tests[0]); });
    expect(many(MAX_NET_TESTS)).toMatchObject({ ok: true });
    expect(many(MAX_NET_TESTS + 1)).toEqual({ ok: false, error: expect.stringContaining('101 tests') });
  });

  it('un seul équipement : pas de tests', () => {
    expect('tests' in read((x) => { x.mode = 'single'; })).toBe(false);
  });
});
