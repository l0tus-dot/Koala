import { describe, expect, it } from 'vitest';
import { commonBlocks } from '../../src/generators/cisco-ios/common';
import { EXPLANATIONS } from '../../src/generators/cisco-ios/explanations';
import { newRouter, newSwitch } from '../../src/model/factories';

describe('commonBlocks', () => {
  it('bloc commun complet puis SSH', () => {
    const sw = newSwitch(); sw.hostname = 'SW 1'; sw.motd = 'Accès #réservé';
    sw.security.enableSecret = 'cisco'; sw.security.consolePassword = 'con'; sw.security.vtyPassword = 'vty';
    const { head, vty, save } = commonBlocks(sw);
    expect(head.map((x) => x.id)).toEqual(['base', 'security']);
    const lines = head.flatMap((x) => x.lines);
    expect(lines).toContain('hostname SW_1');
    expect(lines).toContain('no ip domain-lookup');
    expect(lines.find((l) => l.startsWith('banner motd'))).toMatch(/^banner motd (\S)Accès #réservé\1$/);
    expect(lines.find((l) => l.startsWith('banner motd'))![12]).not.toBe('#');
    expect(lines).toEqual(expect.arrayContaining(['enable secret cisco', 'service password-encryption', 'line console 0', ' password con', ' login', ' logging synchronous', ' exit']));
    expect(vty.lines).toEqual(['line vty 0 15', ' password vty', ' login', ' exit']);
    expect(save!.lines).toEqual(['write memory']);
    expect(save!.mode).toBe('exec');

    sw.security.ssh = { enabled: true, domainName: 'lab.local', username: 'admin', userSecret: 's3', modulus: 2048 };
    const c2 = commonBlocks(sw);
    expect(c2.head.find((x) => x.id === 'ssh')!.lines).toEqual(['ip domain-name lab.local', 'username admin secret s3', 'crypto key generate rsa general-keys modulus 2048', 'ip ssh version 2']);
    expect(c2.vty.lines).toEqual(['line vty 0 15', ' login local', ' transport input ssh', ' exit']);

    sw.security.enableSecret = '';
    expect(commonBlocks(sw).head.flatMap((x) => x.lines).some((l) => l.startsWith('enable secret'))).toBe(false);
  });
  it('routeur : vty 0 4, save désactivable, bannière multiligne sur une ligne', () => {
    const r = newRouter(); r.save = false; r.motd = 'a\nb';
    const c = commonBlocks(r);
    expect(c.vty.lines[0]).toBe('line vty 0 4');
    expect(c.save).toBeNull();
    expect(c.head[0].lines).toContain('banner motd #a b#');
  });
  it('modèle inconnu : vty 0 4, aucun mot de passe vide factice', () => {
    const r = newRouter('inconnu');
    const c = commonBlocks(r);
    expect(c.vty.lines).toEqual(['line vty 0 4', ' exit']);
    expect(c.head.flatMap((x) => x.lines).join('\n')).not.toMatch(/password con|enable secret/);
  });
  it('EXPLANATIONS couvre les 14 blocs', () => {
    expect(Object.keys(EXPLANATIONS)).toHaveLength(14);
  });
});
