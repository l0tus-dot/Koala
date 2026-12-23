import { describe, expect, it } from 'vitest';
import { newHost } from '../../src/model/factories';
import type { Project } from '../../src/model/types';
import { MAX_DEVICES, parseProjectFile, serializeProject } from '../../src/persistence/file';
import { validProject } from '../validation/helpers';

const withHosts = (): Project => {
  const p = validProject();
  p.zones = [{ id: 'z', name: 'Salle' }];
  p.hosts = [
    { ...newHost('pc'), id: 'h1', name: 'PC1', link: { deviceId: 'sw1', iface: 'Fa0/1' }, zone: 'z', pos: { x: 10, y: 20 } },
    { ...newHost('server'), id: 'h2', name: 'SRV', dhcp: false, ip: '192.168.10.5', dns: '1.1.1.1', link: { deviceId: 'sw1', iface: 'Fa0/2' } },
  ];
  return p;
};
/** Projet relu après que change a touché au texte du fichier. */
function read(change: (raw: any) => void): Project {
  const raw = JSON.parse(serializeProject(withHosts(), { includePasswords: true }));
  change(raw);
  const back = parseProjectFile(JSON.stringify(raw));
  if (!back.ok) throw new Error(back.error);
  return back.project;
}

describe('machines dans le fichier', () => {
  it('aller-retour à l’identique ; un projet sans machine n’a pas de liste', () => {
    expect(read(() => {})).toEqual(withHosts());
    expect('hosts' in read((x) => { delete x.hosts; })).toBe(false);
    expect('hosts' in read((x) => { x.hosts = []; })).toBe(false);
  });

  it('champs illisibles : remplacés, la machine reste', () => {
    const [h] = read((x) => { x.hosts = [{ id: 3, name: 7, kind: 'pc', dhcp: 'oui', ip: null, dns: [], link: 'Fa0/1', zone: 'absente', pos: { x: 'a' } }]; }).hosts!;
    expect(h).toEqual({ id: expect.any(String), name: '', kind: 'pc', dhcp: true, ip: '', dns: '' });
  });

  it('type inconnu, liste qui n’en est pas une : écartés sans perdre le projet', () => {
    expect(read((x) => { x.hosts[0].kind = 'grille-pain'; x.hosts.push(null, 'non'); }).hosts!.map((h) => h.id)).toEqual(['h2']);
    expect(read((x) => { x.hosts = 'non'; }).devices).toHaveLength(2);
  });

  it('identifiant déjà pris, par une machine ou un équipement : un neuf', () => {
    const p = read((x) => { x.hosts[0].id = 'sw1'; x.hosts[1].id = 'sw1'; });
    expect(p.devices[0].id).toBe('sw1');
    expect(new Set([...p.devices, ...p.hosts!].map((x) => x.id)).size).toBe(4);
  });

  it('trop de machines : fichier refusé, avec la raison', () => {
    const raw = JSON.parse(serializeProject(withHosts(), { includePasswords: false }));
    raw.hosts = Array.from({ length: MAX_DEVICES + 1 }, () => raw.hosts[0]);
    expect(parseProjectFile(JSON.stringify(raw))).toEqual({ ok: false, error: expect.stringContaining('machines') });
  });
});
