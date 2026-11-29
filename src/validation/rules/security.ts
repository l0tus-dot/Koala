import { isCustomHostname } from '../../generators/sanitize';
import type { Device, Project } from '../../model/types';
import type { Alert } from '../types';
import { error, label, warning } from '../util';
import type { Rule } from '../util';

type Secret = { value: string; what: string; field: string };

/** Mots de passe réellement utilisés dans la configuration générée. */
function usedSecrets(d: Device): Secret[] {
  const s = d.security;
  return [
    { value: s.enableSecret, what: 'le mot de passe enable', field: 'security.enableSecret' },
    { value: s.consolePassword, what: 'le mot de passe de la console', field: 'security.consolePassword' },
    s.ssh.enabled
      ? { value: s.ssh.userSecret, what: "le mot de passe de l'utilisateur SSH", field: 'security.ssh.userSecret' }
      : { value: s.vtyPassword, what: 'le mot de passe des accès à distance (VTY)', field: 'security.vtyPassword' },
  ];
}

function each(p: Project, f: (d: Device, s: Secret) => Alert[]): Alert[] {
  return p.devices.flatMap((d) => usedSecrets(d).flatMap((s) => f(d, s)));
}

const passwordEmpty = (p: Project): Alert[] => each(p, (d, s) => s.value.trim()
  ? []
  : [error('password-empty', `${label(d)} : ${s.what} est vide, la commande correspondante sera omise.`, d.id, s.field)]);

const passwordTypePrefix = (p: Project): Alert[] => each(p, (d, s) => /^\d\s/.test(s.value)
  ? [warning('password-type-prefix',
    `${label(d)} : ${s.what} commence par un chiffre suivi d'un espace ; l'IOS le lirait comme un type de chiffrement.`, d.id, s.field)]
  : []);

const passwordSpace = (p: Project): Alert[] => each(p, (d, s) => s.value.trim() && !/^\d\s/.test(s.value) && /\s/.test(s.value)
  ? [warning('password-space',
    `${label(d)} : ${s.what} contient un espace : évite-les, ils posent souvent problème à la saisie et dans Packet Tracer.`, d.id, s.field)]
  : []);

const passwordQuestionMark = (p: Project): Alert[] => each(p, (d, s) => s.value.includes('?')
  ? [error('password-question-mark',
    `${label(d)} : ${s.what} contient « ? » : en le collant, l'IOS afficherait l'aide au lieu de l'enregistrer. Choisis un autre caractère.`, d.id, s.field)]
  : []);

const sshIncomplete = (p: Project): Alert[] => p.devices.flatMap((d) => {
  const { enabled, domainName, username } = d.security.ssh;
  return enabled && (!domainName.trim() || !username.trim())
    ? [error('ssh-incomplete', `${label(d)} : SSH est activé mais le nom de domaine ou le nom d'utilisateur est manquant.`, d.id, 'security.ssh')]
    : [];
});

const sshDefaultHostname = (p: Project): Alert[] => p.devices.flatMap((d) =>
  d.security.ssh.enabled && !isCustomHostname(d.hostname)
    ? [error('ssh-default-hostname',
      `${label(d)} : SSH exige un nom d'équipement personnalisé et valide (ni vide, ni « Switch », ni « Router ») : sans lui, la clé RSA ne sera pas générée.`, d.id, 'hostname')]
    : []);

export const securityRules: Rule[] = [
  { name: 'password-empty', run: passwordEmpty },
  { name: 'password-type-prefix', run: passwordTypePrefix },
  { name: 'password-space', run: passwordSpace },
  { name: 'password-question-mark', run: passwordQuestionMark },
  { name: 'ssh-incomplete', run: sshIncomplete },
  { name: 'ssh-default-hostname', run: sshDefaultHostname },
];
