import { describe, expect, it } from 'vitest';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import { parseProjectFile, projectFileName, serializeProject, stripPasswords } from '../../src/persistence/file';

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
    expect(r.project.vlans).toEqual([{ id: 10, name: '', network: '', hostsWanted: 20 }]);
    const [rt, sw] = r.project.devices;
    expect(rt).toMatchObject({ interfaces: [], hostname: 'R1' });
    expect(rt).not.toHaveProperty('roas');
    expect(rt.security.enableSecret).toBe('');
    expect(rt.security.ssh.modulus).toBe(2048);
    expect(sw).toMatchObject({ vlanIds: [], mgmt: { vlanId: 1 } });
    expect(sw).not.toHaveProperty('parkUnused');
  });

  it('nom de fichier sans point initial', () => {
    expect(projectFileName(newProject('..', 'project'))).toBe('projet.json');
    expect(projectFileName(newProject('..a', 'project'))).toBe('a.json');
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
    expect(sw.security).toMatchObject({ enableSecret: 'a', consolePassword: '', encryptPasswords: true });
    expect(sw.security.ssh).toMatchObject({ enabled: true, domainName: 'lab.local', modulus: 2048 });
    expect(rt).toMatchObject({ kind: 'router', id: 'r', interfaces: [], dhcp: [], defaultRoute: '' });
  });
});
