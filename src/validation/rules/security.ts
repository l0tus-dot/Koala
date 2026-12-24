import { LINE_PASSWORD_MAX, hasTypePrefix, isCustomHostname, toDomainName, toSecret, toUsername, writtenSecret } from '../../generators/sanitize';
import type { Device, Project } from '../../model/types';
import type { Alert } from '../types';
import { l3WrittenSubnets } from '../../generators/cisco-ios/l3';
import { error, label, warning, writtenMgmtCidr } from '../util';
import type { Rule } from '../util';

/** `line` : mot de passe de ligne (console, VTY), limité à 25 caractères par l'IOS. */
type Secret = { value: string; what: string; field: string; line?: boolean };

/** Mots de passe réellement utilisés dans la configuration générée. */
function usedSecrets(d: Device): Secret[] {
  const s = d.security;
  const ssh: Secret = { value: s.ssh.userSecret, what: "le mot de passe de l'utilisateur SSH", field: 'security.ssh.userSecret' };
  // Mots de passe désactivés : seul le compte SSH, s'il est activé, reste dans la configuration.
  if (!s.passwordsEnabled) return s.ssh.enabled ? [ssh] : [];
  return [
    { value: s.enableSecret, what: 'le mot de passe enable', field: 'security.enableSecret' },
    { value: s.consolePassword, what: 'le mot de passe de la console', field: 'security.consolePassword', line: true },
    s.ssh.enabled ? ssh : { value: s.vtyPassword, what: 'le mot de passe des accès à distance (VTY)', field: 'security.vtyPassword', line: true },
  ];
}

function each(p: Project, f: (d: Device, s: Secret) => Alert[]): Alert[] {
  return p.devices.flatMap((d) => usedSecrets(d).flatMap((s) => f(d, s)));
}

/**
 * Mot de passe vide : la commande est omise (avertissement). Pour le compte SSH, c'est une erreur : sans
 * « username … secret », « login local » ne laisse entrer personne en SSH.
 */
const passwordEmpty = (p: Project): Alert[] => each(p, (d, s) => {
  if (toSecret(s.value)) return [];
  return s.field === 'security.ssh.userSecret'
    ? [error('password-empty',
      `${label(d)} : SSH est activé mais ${s.what} est vide : le compte ne sera pas créé et personne ne pourra se connecter en SSH. Donne-lui un mot de passe.`, d.id, s.field)]
    : [warning('password-empty', `${label(d)} : ${s.what} est vide : la commande sera omise.`, d.id, s.field)];
});

const passwordTypePrefix = (p: Project): Alert[] => each(p, (d, s) => hasTypePrefix(s.value)
  ? [error('password-type-prefix',
    `${label(d)} : ${s.what} commence par un chiffre seul (suivi d'un espace, ou rien d'autre) : la ligne ne sera pas écrite, car l'IOS lirait ce chiffre comme un type de chiffrement. Change le début du mot de passe.`, d.id, s.field)]
  : []);

/** Mot de passe de ligne (console, VTY) trop long : l'IOS le coupe (« Overly long Password truncated »). */
const passwordTooLong = (p: Project): Alert[] => each(p, (d, s) => s.line && writtenSecret(s.value).length > LINE_PASSWORD_MAX
  ? [warning('password-too-long',
    `${label(d)} : ${s.what} dépasse ${LINE_PASSWORD_MAX} caractères : l'IOS le tronque (« Overly long Password truncated ») et seuls les ${LINE_PASSWORD_MAX} premiers compteront. Raccourcis-le.`, d.id, s.field)]
  : []);

const passwordSpace = (p: Project): Alert[] => each(p, (d, s) => writtenSecret(s.value).includes(' ')
  ? [warning('password-space',
    `${label(d)} : ${s.what} contient un espace : évite-les, ils posent souvent problème à la saisie et dans Packet Tracer.`, d.id, s.field)]
  : []);

const passwordQuestionMark = (p: Project): Alert[] => each(p, (d, s) => s.value.includes('?')
  ? [error('password-question-mark',
    `${label(d)} : ${s.what} contient « ? » : en le collant, l'IOS afficherait l'aide au lieu de l'enregistrer. Choisis un autre caractère.`, d.id, s.field)]
  : []);

const passwordChar = (p: Project): Alert[] => each(p, (d, s) => writtenSecret(s.value) && /[^\x20-\x7e]/.test(s.value)
  ? [error('password-char',
    `${label(d)} : ${s.what} contient un accent, un symbole ou un caractère invisible que l'IOS n'accepte pas toujours : le mot de passe enregistré pourrait être différent. Garde les lettres sans accent, les chiffres et la ponctuation simple.`, d.id, s.field)]
  : []);

const sshIncomplete = (p: Project): Alert[] => p.devices.flatMap((d) => {
  const { enabled, domainName, username } = d.security.ssh;
  return enabled && (!toDomainName(domainName) || !toUsername(username))
    ? [error('ssh-incomplete', `${label(d)} : SSH est activé mais le nom de domaine ou le nom d'utilisateur est manquant, ou ne contient aucun caractère accepté par l'IOS.`, d.id, 'security.ssh')]
    : [];
});

/** Domaine ou utilisateur écrit autrement qu'il n'est saisi ; vide une fois nettoyé : ssh-incomplete le dit. */
const sshChanged = (p: Project): Alert[] => p.devices.flatMap((d) => {
  const { enabled, domainName, username } = d.security.ssh;
  if (!enabled) return [];
  return [
    { what: 'le nom de domaine', typed: domainName.trim(), written: toDomainName(domainName) },
    { what: "le nom d'utilisateur", typed: username.trim(), written: toUsername(username) },
  ].filter((x) => x.written && x.written !== x.typed).map((x) => warning('ssh-changed',
    `${label(d)} : ${x.what} SSH « ${x.typed} » sera écrit « ${x.written} » (espaces, accents, caractères spéciaux et noms trop longs ne sont pas acceptés par l'IOS).`,
    d.id, 'security.ssh'));
});

/**
 * Sans enable secret écrit (mots de passe désactivés, ou enable secret vide ou refusé comme « 5 »), « enable » répond
 * « % No password set » en SSH : l'équipement ne se configure qu'à la console. Même test que le générateur (writtenSecret).
 */
const sshNoEnable = (p: Project): Alert[] => p.devices.flatMap((d) => {
  const s = d.security;
  if (!s.ssh.enabled) return [];
  if (!s.passwordsEnabled) {
    return [warning('ssh-no-enable',
      `${label(d)} : SSH est activé mais les mots de passe sont désactivés : sans « enable secret », la commande « enable » sera refusée en SSH (« % No password set »). Active les mots de passe pour configurer l'équipement à distance.`,
      d.id, 'security.passwordsEnabled')];
  }
  return writtenSecret(s.enableSecret) ? [] : [warning('ssh-no-enable',
    `${label(d)} : SSH est activé mais le mot de passe enable ne sera pas écrit : la commande « enable » sera refusée en SSH (« % No password set »). Donne un mot de passe enable valide pour configurer l'équipement à distance.`,
    d.id, 'security.enableSecret')];
});

const sshDefaultHostname = (p: Project): Alert[] => p.devices.flatMap((d) =>
  d.security.ssh.enabled && !isCustomHostname(d.hostname)
    ? [error('ssh-default-hostname',
      `${label(d)} : SSH exige un nom d'équipement personnalisé et valide (ni vide, ni « Switch », ni « Router ») : sans lui, la clé RSA ne sera pas générée.`, d.id, 'hostname')]
    : []);

/** SSH sur un équipement sans aucune adresse écrite : la clé est créée, mais personne ne peut le joindre. */
const sshUnreachable = (p: Project): Alert[] => p.devices.flatMap((d) =>
  d.security.ssh.enabled && l3WrittenSubnets(p, d).length === 0
    // Section d'administration présente : une adresse vide ou illisible est déjà signalée (mgmt-no-ip, ip-invalid).
    && !(d.kind === 'switch' && (d.mgmt || writtenMgmtCidr(p, d)))
    ? [warning('ssh-unreachable',
      `${label(d)} : SSH est activé, mais l'équipement n'a aucune adresse IP : personne ne pourra s'y connecter. ${d.kind === 'switch' ? "Donne-lui une adresse d'administration." : 'Donne une adresse à une interface.'}`,
      d.id, d.kind === 'switch' ? 'mgmt.ip' : 'interfaces')]
    : []);

export const securityRules: Rule[] = [
  { name: 'password-empty', run: passwordEmpty, each: true },
  { name: 'password-type-prefix', run: passwordTypePrefix, each: true },
  { name: 'password-too-long', run: passwordTooLong, each: true },
  { name: 'password-space', run: passwordSpace, each: true },
  { name: 'password-question-mark', run: passwordQuestionMark, each: true },
  { name: 'password-char', run: passwordChar, each: true },
  { name: 'ssh-incomplete', run: sshIncomplete, each: true },
  { name: 'ssh-changed', run: sshChanged, each: true },
  { name: 'ssh-no-enable', run: sshNoEnable, each: true },
  { name: 'ssh-default-hostname', run: sshDefaultHostname, each: true },
  { name: 'ssh-unreachable', run: sshUnreachable, each: true },
];
