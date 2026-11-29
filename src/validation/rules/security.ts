import type { Project } from '../../model/types';
import type { Alert } from '../types';
import { error, label, warning } from '../util';

export function securityRules(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const d of p.devices) {
    const s = d.security;
    const name = label(d);
    const fields: { key: 'enableSecret' | 'consolePassword' | 'vtyPassword' | 'userSecret'; what: string; required: boolean }[] = [
      { key: 'enableSecret', what: 'le mot de passe enable', required: true },
      { key: 'consolePassword', what: 'le mot de passe de la console', required: true },
      { key: 'vtyPassword', what: 'le mot de passe des accès à distance (VTY)', required: !s.ssh.enabled },
      { key: 'userSecret', what: "le mot de passe de l'utilisateur SSH", required: s.ssh.enabled },
    ];
    for (const f of fields) {
      const value = f.key === 'userSecret' ? s.ssh.userSecret : s[f.key];
      const field = f.key === 'userSecret' ? 'security.ssh.userSecret' : `security.${f.key}`;
      if (!value) {
        if (f.required) out.push(error('password-empty', `${name} : ${f.what} est vide, la commande correspondante sera omise.`, d.id, field));
      } else if (/^\d\s/.test(value)) {
        out.push(warning('password-type-prefix',
          `${name} : ${f.what} commence par un chiffre suivi d'un espace ; l'IOS le lirait comme un type de chiffrement.`, d.id, field));
      } else if (/\s/.test(value)) {
        out.push(warning('password-space', `${name} : ${f.what} contient un espace ; l'IOS le tronquerait ou le refuserait.`, d.id, field));
      }
    }
    if (s.ssh.enabled) {
      if (!s.ssh.domainName.trim() || !s.ssh.username.trim()) {
        out.push(error('ssh-incomplete', `${name} : SSH est activé mais le nom de domaine ou le nom d'utilisateur est manquant.`, d.id, 'security.ssh'));
      }
      if (['', 'switch', 'router'].includes(d.hostname.trim().toLowerCase())) {
        out.push(warning('ssh-default-hostname',
          `${name} : SSH exige un nom d'équipement personnalisé (ni vide, ni « Switch », ni « Router ») pour générer la clé RSA.`, d.id, 'hostname'));
      }
    }
  }
  return out;
}
