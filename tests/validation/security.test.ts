import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios';
import { newProject, newRouter, newSwitchL3 } from '../../src/model/factories';
import { validateProject } from '../../src/validation';
import { codes, r1, sw1, validProject, withDefect } from './helpers';

describe('règles de sécurité', () => {
  it('password-empty : enable, console, vty (SSH désactivé)', () => {
    for (const field of ['enableSecret', 'consolePassword', 'vtyPassword'] as const) {
      const a = withDefect((p) => { sw1(p).security[field] = ''; });
      expect(codes(a)).toEqual(['password-empty']);
      expect(a[0]).toMatchObject({ level: 'warning', deviceId: 'sw1' });
    }
  });

  it('password-empty : mot de passe VTY vide toléré si SSH activé, mais pas userSecret', () => {
    expect(codes(withDefect((p) => { r1(p).security.vtyPassword = ''; }))).toEqual([]);
    expect(codes(withDefect((p) => { r1(p).security.ssh.userSecret = ''; }))).toEqual(['password-empty']);
  });

  it('password-empty : mots de passe désactivés, enable, console et VTY vides tolérés ; pas le compte SSH', () => {
    expect(codes(withDefect((p) => {
      const s = sw1(p).security;
      s.passwordsEnabled = false; s.enableSecret = ''; s.consolePassword = ''; s.vtyPassword = 'a?b';
    }))).toEqual([]);
    expect(codes(withDefect((p) => {
      const s = r1(p).security;
      s.passwordsEnabled = false; s.enableSecret = ''; s.ssh.userSecret = '';
    }))).toEqual(['password-empty', 'ssh-no-enable']);
  });

  it('ssh-no-enable : SSH avec les mots de passe désactivés, « enable » refusé à distance', () => {
    const a = withDefect((p) => { r1(p).security.passwordsEnabled = false; });
    expect(codes(a)).toEqual(['ssh-no-enable']);
    expect(a[0]).toMatchObject({ level: 'warning', deviceId: r1(validProject()).id, field: 'security.passwordsEnabled' });
    expect(codes(withDefect((p) => { sw1(p).security.passwordsEnabled = false; }))).toEqual([]);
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
    expect(a[0].level).toBe('error');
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

describe('SSH : valeurs nettoyées', () => {
  const ssh = (patch: { domainName?: string; username?: string }) => withDefect((p) => { Object.assign(r1(p).security.ssh, patch); }).map((a) => [a.level, a.code, a.field]);

  it("ssh-incomplete : vide une fois nettoyé (rien d'autre)", () => {
    for (const patch of [{ domainName: '???' }, { domainName: ' ' }, { username: '«»' }, { username: '!!' }]) {
      expect(ssh(patch)).toEqual([['error', 'ssh-incomplete', 'security.ssh']]);
    }
  });

  it("ssh-changed : l'écrit diffère du saisi", () => {
    for (const patch of [{ domainName: 'lycée.local' }, { domainName: 'lab local' }, { username: 'élève' }, { username: 'jean paul' }, { username: 'a'.repeat(65) }]) {
      expect(ssh(patch)).toEqual([['warning', 'ssh-changed', 'security.ssh']]);
    }
    expect(withDefect((p) => { r1(p).security.ssh.domainName = 'lycée.local'; })[0].message).toContain('« lycee.local »');
    expect(ssh({ domainName: ' lab.local ', username: ' admin ' })).toEqual([]);
    expect(withDefect((p) => { sw1(p).security.ssh.domainName = 'lycée'; })).toEqual([]);
  });
});

describe('password-char : hors ASCII imprimable', () => {
  const pw = (value: string) => withDefect((p) => { sw1(p).security.consolePassword = value; });

  it('erreur, sans doubler password-space ni montrer le mot de passe', () => {
    for (const value of ['motdepassé', 'a\tb', 'a\u00a0b', 'a\u0007b', '\u20acuro', 'a\u200bb', '\ud83d\ude00x', '7\tabc']) {
      const a = pw(value);
      expect([value, a.map((x) => [x.level, x.code, x.field])]).toEqual([value, [['error', 'password-char', 'security.consolePassword']]]);
      expect(a[0].message).not.toContain(value);
    }
  });

  it('tout ASCII imprimable est accepté', () => {
    const all = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).filter((c) => c !== '?').join('');
    // 93 caractères : seule la longueur d'un mot de passe de ligne est signalée.
    expect(codes(pw(all))).toEqual(['password-too-long']);
  });

  it('fait de caractères de contrôle seulement : vide, une seule alerte', () => {
    expect(pw('\t\u0007').map((a) => a.code)).toEqual(['password-empty']);
  });

  it("champ inutilisé : rien", () => {
    expect(withDefect((p) => { r1(p).security.vtyPassword = 'é'; })).toEqual([]);
  });
});

describe('text-too-long : bannière et descriptions', () => {
  it('avertissement au-delà de 200 caractères écrits, et coupe à la génération', () => {
    const a = withDefect((p) => { sw1(p).motd = 'b'.repeat(201); r1(p).interfaces[0].description = 'd'.repeat(300); });
    expect(a.map((x) => [x.level, x.code, x.field])).toEqual([
      ['warning', 'text-too-long', 'motd'], ['warning', 'text-too-long', 'interfaces[0].description']]);
    const p = validProject();
    sw1(p).motd = 'b'.repeat(201);
    r1(p).interfaces[0].description = 'd'.repeat(300);
    const lines = p.devices.flatMap((d) => generateDevice(p, d).flatMap((b) => b.lines));
    expect(lines).toContain(`banner motd #${'b'.repeat(200)}#`);
    expect(lines).toContain(` description ${'d'.repeat(200)}`);
    expect(withDefect((q) => { sw1(q).motd = `${'b'.repeat(200)}   `; })).toEqual([]);
  });

  it('port routé du 3560', () => {
    const set = (p: ReturnType<typeof validProject>) => {
      sw1(p).model = '3560-24PS';
      sw1(p).l3 = { ...newSwitchL3(), routedPorts: [{ iface: 'Gi0/2', ip: '10.1.0.1/30', description: 'x'.repeat(201) }] };
      sw1(p).mgmt!.defaultGateway = '';
    };
    expect(withDefect(set).map((x) => [x.code, x.field])).toEqual([['text-too-long', 'l3.routedPorts[0].description']]);
    const p = validProject();
    set(p);
    expect(generateDevice(p, sw1(p)).flatMap((b) => b.lines)).toContain(` description ${'x'.repeat(200)}`);
  });
});

describe('audit : mots de passe et sécurité', () => {
  it('password-empty : avertissement court, un équipement neuf n’a plus « 3 erreurs »', () => {
    const a = withDefect((p) => { sw1(p).security.enableSecret = ''; });
    expect(a[0]).toMatchObject({ level: 'warning', code: 'password-empty' });
    expect(a[0].message).toBe('SW1 : le mot de passe enable est vide : la commande sera omise.');
    const p = newProject('Neuf', 'project');
    p.devices = [newRouter()];
    expect(validateProject(p).filter((x) => x.level === 'error')).toEqual([]);
  });

  it('password-type-prefix : erreur pour « 5 abc », « ␣5 abc », « 7 », « 0 x », et le message dit que la ligne ne sera pas écrite', () => {
    for (const value of ['5 abc', ' 5 abc', '7', '0 x', '​5 abc', '7 abc']) {
      const a = withDefect((p) => { sw1(p).security.enableSecret = value; });
      expect([value, a.map((x) => [x.level, x.code, x.field])]).toEqual([value, [['error', 'password-type-prefix', 'security.enableSecret']]]);
      expect(a[0].message).toContain('ne sera pas écrite');
    }
    for (const value of ['5abc', '55abc', 'a5']) {
      expect([value, codes(withDefect((p) => { sw1(p).security.enableSecret = value; }))]).toEqual([value, []]);
    }
  });

  it('password-type-prefix : aussi pour le compte SSH', () => {
    const a = withDefect((p) => { r1(p).security.ssh.userSecret = '5 abc'; });
    expect(a.map((x) => [x.level, x.code, x.field])).toEqual([['error', 'password-type-prefix', 'security.ssh.userSecret']]);
  });

  it('password-too-long : mot de passe de ligne (console, VTY) de plus de 25 caractères', () => {
    const a = withDefect((p) => { sw1(p).security.consolePassword = 'a'.repeat(26); sw1(p).security.vtyPassword = 'b'.repeat(30); });
    expect(a.map((x) => [x.level, x.code, x.field])).toEqual([
      ['warning', 'password-too-long', 'security.consolePassword'],
      ['warning', 'password-too-long', 'security.vtyPassword'],
    ]);
    expect(a[0].message).toContain('Overly long Password truncated');
    expect(withDefect((p) => { sw1(p).security.consolePassword = 'a'.repeat(25); sw1(p).security.enableSecret = 'e'.repeat(40); })).toEqual([]);
    // Espaces de tête et de fin retirés avant de compter.
    expect(withDefect((p) => { sw1(p).security.consolePassword = ` ${'a'.repeat(25)}  `; })).toEqual([]);
    // VTY inutilisé avec SSH : rien.
    expect(withDefect((p) => { r1(p).security.vtyPassword = 'v'.repeat(30); })).toEqual([]);
  });

  it('password-space : les espaces de tête et de fin, retirés à l’écriture, ne comptent pas', () => {
    expect(withDefect((p) => { sw1(p).security.enableSecret = ' secret '; })).toEqual([]);
  });
});

describe('relecture : SSH sans mot de passe utilisable', () => {
  it('compte SSH sans mot de passe écrit : erreur, personne ne peut se connecter en SSH', () => {
    for (const value of ['', '   ']) {
      const a = withDefect((p) => { r1(p).security.ssh.userSecret = value; });
      expect(a.map((x) => [x.level, x.code, x.field])).toEqual([['error', 'password-empty', 'security.ssh.userSecret']]);
      expect(a[0].message).toContain('personne ne pourra se connecter en SSH');
    }
    // Mots de passe désactivés : le compte SSH reste, son mot de passe vide aussi en erreur.
    const off = withDefect((p) => { const s = r1(p).security; s.passwordsEnabled = false; s.ssh.userSecret = ''; });
    expect(off.find((x) => x.code === 'password-empty')).toMatchObject({ level: 'error', field: 'security.ssh.userSecret' });
    // Les autres mots de passe vides restent de simples avertissements.
    expect(withDefect((p) => { sw1(p).security.consolePassword = ''; })[0]).toMatchObject({ level: 'warning', code: 'password-empty' });
  });

  it('ssh-no-enable : mots de passe activés mais enable secret non écrit (vide ou « 5 »)', () => {
    for (const value of ['', '  ', '5', '7 abc']) {
      const a = withDefect((p) => { r1(p).security.enableSecret = value; });
      const no = a.filter((x) => x.code === 'ssh-no-enable');
      expect([value, no.map((x) => [x.level, x.field])]).toEqual([value, [['warning', 'security.enableSecret']]]);
      expect(no[0].message).toContain('% No password set');
    }
    // Sans SSH, pas d'alerte ssh-no-enable ; enable secret écrit, pas d'alerte non plus.
    expect(codes(withDefect((p) => { sw1(p).security.enableSecret = ''; }))).toEqual(['password-empty']);
    expect(codes(withDefect((p) => { r1(p).security.enableSecret = '5abc'; }))).toEqual([]);
  });
});
