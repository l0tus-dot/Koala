import { describe, expect, it } from 'vitest';
import { codes, r1, sw1, withDefect } from './helpers';

describe('règles de sécurité', () => {
  it('password-empty : enable, console, vty (SSH désactivé)', () => {
    for (const field of ['enableSecret', 'consolePassword', 'vtyPassword'] as const) {
      const a = withDefect((p) => { sw1(p).security[field] = ''; });
      expect(codes(a)).toEqual(['password-empty']);
      expect(a[0]).toMatchObject({ level: 'error', deviceId: 'sw1' });
    }
  });

  it('password-empty : mot de passe VTY vide toléré si SSH activé, mais pas userSecret', () => {
    expect(codes(withDefect((p) => { r1(p).security.vtyPassword = ''; }))).toEqual([]);
    expect(codes(withDefect((p) => { r1(p).security.ssh.userSecret = ''; }))).toEqual(['password-empty']);
  });

  it('password-empty : un mot de passe fait d’espaces compte comme vide', () => {
    const a = withDefect((p) => { sw1(p).security.enableSecret = '   '; });
    expect(codes(a)).toEqual(['password-empty']);
  });

  it('password-space et type-prefix ne portent que sur les champs utilisés', () => {
    expect(codes(withDefect((p) => { r1(p).security.vtyPassword = 'a b'; }))).toEqual([]);
    expect(codes(withDefect((p) => { sw1(p).security.ssh.userSecret = 'a b'; }))).toEqual([]);
    expect(codes(withDefect((p) => { r1(p).security.ssh.userSecret = 'a b'; }))).toEqual(['password-space']);
  });

  it('ssh-incomplete : domaine ou utilisateur manquant', () => {
    expect(codes(withDefect((p) => { r1(p).security.ssh.domainName = ''; }))).toEqual(['ssh-incomplete']);
    expect(codes(withDefect((p) => { r1(p).security.ssh.username = ' '; }))).toEqual(['ssh-incomplete']);
  });

  it('ssh-default-hostname : SSH avec un nom d\'équipement par défaut', () => {
    for (const hostname of ['Router', 'switch', ' Switch ']) {
      const a = withDefect((p) => { r1(p).hostname = hostname; });
      expect(codes(a)).toEqual(['ssh-default-hostname']);
      expect(a[0].level).toBe('error');
    }
  });

  it('password-space : mot de passe contenant un espace', () => {
    const a = withDefect((p) => { sw1(p).security.enableSecret = 'mon secret'; });
    expect(codes(a)).toEqual(['password-space']);
    expect(a[0].level).toBe('warning');
  });

  it('password-type-prefix : chiffre puis espace en tête', () => {
    const a = withDefect((p) => { sw1(p).security.consolePassword = '7 abc'; });
    expect(codes(a)).toEqual(['password-type-prefix']);
    expect(a[0].level).toBe('warning');
  });
});

describe('point d’interrogation (I4)', () => {
  it('password-question-mark : erreur sur un mot de passe utilisé qui contient « ? »', () => {
    const a = withDefect((p) => { sw1(p).security.enableSecret = 'abc?1'; });
    expect(codes(a)).toEqual(['password-question-mark']);
    expect(a[0]).toMatchObject({ level: 'error', deviceId: 'sw1', field: 'security.enableSecret' });
    expect(a[0].message).toContain('SW1');
    // VTY inutilisé quand SSH est activé : pas d'alerte.
    expect(withDefect((p) => { r1(p).security.vtyPassword = 'a?'; })).toEqual([]);
  });

  it('text-question-mark : avertissement pour la bannière et la description', () => {
    const a = withDefect((p) => { sw1(p).motd = 'Qui ?'; r1(p).interfaces[0].description = 'FAI ?'; });
    expect(a.map((x) => [x.code, x.level, x.field])).toEqual([
      ['text-question-mark', 'warning', 'motd'],
      ['text-question-mark', 'warning', 'interfaces[0].description'],
    ]);
  });
});
