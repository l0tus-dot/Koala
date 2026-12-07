import { describe, expect, it } from 'vitest';
import { commonBlocks } from '../../src/generators/cisco-ios/common';
import { EXPLANATIONS, securityNoPasswordText, vtyExplanation } from '../../src/generators/cisco-ios/explanations';
import { newRouter, newSwitch } from '../../src/model/factories';

describe('commonBlocks', () => {
  it("l'explication VTY dépend de SSH", () => {
    const sw = newSwitch(); sw.security.vtyPassword = 'vty';
    const off = commonBlocks(sw).vty.explanation;
    expect(off).toBe(vtyExplanation(false));
    expect(off).toContain('Telnet reste possible');
    expect(off).not.toContain('login local');
    sw.security.ssh = { enabled: true, domainName: 'lab.local', username: 'admin', userSecret: 's3', modulus: 2048 };
    const on = commonBlocks(sw).vty.explanation;
    expect(on).toBe(vtyExplanation(true));
    expect(on).toBe(EXPLANATIONS.vty.text);
    expect(on).toContain('transport input ssh');
  });
  it('bloc commun complet puis SSH', () => {
    const sw = newSwitch(); sw.hostname = 'SW 1'; sw.motd = 'Accès #réservé';
    sw.security.enableSecret = 'cisco'; sw.security.consolePassword = 'con'; sw.security.vtyPassword = 'vty';
    const { head, vty, save } = commonBlocks(sw);
    expect(head.map((x) => x.id)).toEqual(['base', 'security']);
    const lines = head.flatMap((x) => x.lines);
    expect(lines).toContain('hostname SW-1');
    expect(lines).toContain('no ip domain-lookup');
    expect(lines.find((l) => l.startsWith('banner motd'))).toMatch(/^banner motd (\S)Acces #reserve\1$/);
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
  it('mots de passe désactivés : ni enable, ni chiffrement, ni console, ni VTY ; SSH inchangé', () => {
    const sw = newSwitch();
    sw.security.enableSecret = 'cisco'; sw.security.consolePassword = 'con'; sw.security.vtyPassword = 'vty';
    sw.security.passwordsEnabled = false;
    const { head, vty } = commonBlocks(sw);
    const sec = head.find((x) => x.id === 'security')!;
    expect(sec.lines).toEqual(['line console 0', ' logging synchronous', ' exit']);
    expect(sec.explanation).toBe(securityNoPasswordText(false, true));
    expect(sec.explanation).toContain('refusent toute connexion');
    expect(sec.explanation).toContain('« logging synchronous »');
    expect(sec.explanation).toContain(' tu ');
    expect(sec.explanation).not.toContain('vous');
    expect(vty.lines).toEqual([]);
    sw.security.ssh = { enabled: true, domainName: 'lab.local', username: 'admin', userSecret: 's3', modulus: 2048 };
    const c2 = commonBlocks(sw);
    expect(c2.head.find((x) => x.id === 'ssh')!.lines).toContain('username admin secret s3');
    expect(c2.vty.lines).toEqual(['line vty 0 15', ' login local', ' transport input ssh', ' exit']);
    const sec2 = c2.head.find((x) => x.id === 'security')!.explanation;
    expect(sec2).toBe(securityNoPasswordText(true, true));
    expect(sec2).toContain('% No password set');
    expect(sec2).not.toContain('refusent toute connexion');
  });
  it('mots de passe désactivés sans logging synchronous : le texte passe dans le bloc de base', () => {
    const sw = newSwitch(); sw.security.passwordsEnabled = false; sw.loggingSync = false;
    const [base, sec] = commonBlocks(sw).head;
    expect(sec.lines).toEqual([]);
    expect(securityNoPasswordText(false, false)).not.toContain('logging synchronous');
    expect(base.explanation).toBe(`${EXPLANATIONS.base.text} ${securityNoPasswordText(false, false)}`);
  });
  it('mots de passe désactivés avec une ACL VTY : access-class et texte « mots de passe activés »', () => {
    const sw = newSwitch(); sw.security.vtyPassword = 'vty'; sw.security.passwordsEnabled = false;
    const vty = commonBlocks(sw, '10').vty;
    expect(vty.lines).toEqual(['line vty 0 15', ' access-class 10 in', ' exit']);
    expect(vty.explanation).toBe(vtyExplanation(false, true, false));
    expect(vty.explanation).toContain('une fois les mots de passe activés');
  });
  it('routeur : vty 0 4, save désactivable, bannière multiligne sur une ligne', () => {
    const r = newRouter(); r.save = false; r.motd = 'a\nb'; r.security.vtyPassword = 'v';
    const c = commonBlocks(r);
    expect(c.vty.lines[0]).toBe('line vty 0 4');
    expect(c.save).toBeNull();
    expect(c.head[0].lines).toContain('banner motd #a b#');
  });
  it('modèle inconnu : vty 0 4 par défaut, bloc vide sans mot de passe', () => {
    const r = newRouter('inconnu');
    const c = commonBlocks(r);
    expect(c.vty.lines).toEqual([]);
    const all = [...c.head.flatMap((x) => x.lines), ...c.vty.lines];
    expect(all.some((l) => l.startsWith('enable secret') || l.startsWith(' password'))).toBe(false);
    r.security.vtyPassword = 'v';
    expect(commonBlocks(r).vty.lines[0]).toBe('line vty 0 4');
  });
  it("SSH : champs libres nettoyés, pas d'injection de ligne", () => {
    const sw = newSwitch();
    sw.security.enableSecret = 'a\nreload'; sw.security.vtyPassword = 'v\r\nx';
    sw.security.ssh = { enabled: true, domainName: 'lab local', username: 'jean dupont', userSecret: 's\nreload', modulus: 2048 };
    const c = commonBlocks(sw);
    const lines = [...c.head.flatMap((x) => x.lines), ...c.vty.lines];
    expect(lines).toContain('ip domain-name lablocal');
    expect(lines).toContain('username jean_dupont secret sreload');
    expect(lines).toContain('enable secret areload');
    expect(lines).not.toContain('reload');
    sw.security.ssh.enabled = false;
    expect(commonBlocks(sw).vty.lines).toContain(' password vx');
  });
  it('SSH : pas de clé RSA sans domaine ni hostname', () => {
    const sw = newSwitch(); sw.hostname = '';
    sw.security.ssh = { enabled: true, domainName: '', username: 'a', userSecret: 'b', modulus: 2048 };
    expect(commonBlocks(sw).head.find((x) => x.id === 'ssh')!.lines).toEqual(['username a secret b']);
  });
  it('bannière : délimiteur toujours absent du texte', () => {
    const sw = newSwitch(); sw.motd = '#^$%~@*&|x';
    const l = commonBlocks(sw).head[0].lines.find((x) => x.startsWith('banner'))!;
    expect(l.slice(13, -1)).not.toContain(l[12]);
  });
  it('EXPLANATIONS couvre les 18 blocs', () => {
    expect(Object.keys(EXPLANATIONS)).toHaveLength(18);
  });
});

describe('mots de passe blancs', () => {
  it('un mot de passe fait seulement d\'espaces est omis', () => {
    const sw = newSwitch();
    sw.security.enableSecret = '   ';
    sw.security.consolePassword = ' \t ';
    sw.security.vtyPassword = '  ';
    const all = commonBlocks(sw);
    const lines = [...all.head.flatMap((x) => x.lines), ...all.vty.lines];
    expect(lines.some((l) => l.startsWith('enable secret') || l.includes('password '))).toBe(false);
    sw.security.ssh = { enabled: true, domainName: 'lab.local', username: 'a', userSecret: '  ', modulus: 2048 };
    expect(commonBlocks(sw).head.find((x) => x.id === 'ssh')!.lines.some((l) => l.startsWith('username'))).toBe(false);
  });
});

describe('bannière en ASCII sans « ? » (I4, M3)', () => {
  it('translittère et retire le point d’interrogation', () => {
    const sw = newSwitch(); sw.motd = 'Accès réservé ? Sortez !';
    expect(commonBlocks(sw).head[0].lines).toContain('banner motd #Acces reserve Sortez !#');
  });
});

describe('hostname et SSH (M1, M2)', () => {
  const host = (name: string) => {
    const sw = newSwitch(); sw.hostname = name;
    return commonBlocks(sw).head[0].lines.find((l) => l.startsWith('hostname'));
  };
  it('nettoie le nom : espaces et _ deviennent -, rien que lettres, chiffres et tirets', () => {
    expect(host('  Salle_B 2 ')).toBe('hostname Salle-B-2');
    expect(host('Élève.1')).toBe('hostname Eleve1');
    expect(host('x'.repeat(70))).toBe(`hostname ${'x'.repeat(63)}`);
  });
  it('omet la commande si le nom ne commence pas par une lettre', () => {
    expect(host('1SW')).toBeUndefined();
    expect(host('-SW')).toBeUndefined();
  });
  it('SSH avec un nom par défaut : ni clé RSA ni ip ssh version 2', () => {
    for (const name of ['Switch', 'router', '', '1SW']) {
      const sw = newSwitch(); sw.hostname = name;
      sw.security.ssh = { enabled: true, domainName: 'lab.local', username: 'a', userSecret: 'b', modulus: 2048 };
      expect(commonBlocks(sw).head.find((x) => x.id === 'ssh')!.lines).toEqual(['ip domain-name lab.local', 'username a secret b']);
    }
  });
});

describe('audit : lignes de mot de passe', () => {
  const secured = () => {
    const sw = newSwitch();
    sw.security.enableSecret = 'cisco'; sw.security.consolePassword = 'con'; sw.security.vtyPassword = 'vty';
    return sw;
  };
  const all = (sw: ReturnType<typeof newSwitch>) => {
    const c = commonBlocks(sw);
    return [...c.head.flatMap((x) => x.lines), ...c.vty.lines];
  };

  it('un mot de passe qui commence par un chiffre seul (type de chiffrement) n’est pas écrit', () => {
    for (const value of ['5 abc', ' 5 abc', '7', '0 x']) {
      const sw = secured();
      sw.security.enableSecret = value; sw.security.consolePassword = value; sw.security.vtyPassword = value;
      const lines = all(sw);
      expect([value, lines.filter((l) => l.startsWith('enable secret') || l.startsWith(' password'))]).toEqual([value, []]);
      expect(lines).not.toContain(' login');
    }
  });

  it('compte SSH : pas de ligne « username … secret » avec un tel mot de passe', () => {
    const sw = secured();
    sw.security.ssh = { enabled: true, domainName: 'lab.local', username: 'admin', userSecret: '7 abc', modulus: 2048 };
    expect(commonBlocks(sw).head.find((x) => x.id === 'ssh')!.lines.some((l) => l.startsWith('username'))).toBe(false);
  });

  it('espaces de tête et de fin retirés à l’écriture', () => {
    const sw = secured();
    sw.security.enableSecret = '  cisco '; sw.security.consolePassword = ' con';
    const lines = all(sw);
    expect(lines).toContain('enable secret cisco');
    expect(lines).toContain(' password con');
  });

  it('l’explication du bloc sécurité suit les lignes écrites et tutoie', () => {
    const sw = secured();
    const text = () => commonBlocks(sw).head.find((x) => x.id === 'security')!.explanation;
    expect(text()).toContain('enable secret');
    expect(text()).toContain('service password-encryption');
    expect(text()).toContain('line console 0');
    expect(text()).toContain('tu es en train de taper');
    expect(text()).not.toContain('vous');
    sw.security.encryptPasswords = false;
    expect(commonBlocks(sw).head.flatMap((x) => x.lines)).not.toContain('service password-encryption');
    expect(text()).not.toContain('service password-encryption');
    expect(text()).not.toContain('type 7');
    sw.security.enableSecret = '';
    expect(text()).not.toContain('enable secret');
    sw.security.consolePassword = '';
    expect(text()).not.toContain('line console 0');
    expect(text()).toContain('logging synchronous');
  });
});
