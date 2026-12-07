import { getModel } from '../../catalog/models';
import type { Device } from '../../model/types';
import { isCustomHostname, pickBannerDelimiter, toDomainName, toHostname, toShortText, toUsername, writtenSecret } from '../sanitize';
import type { Block, BlockId } from '../types';
import { EXPLANATIONS, securityExplanation, securityNoPasswordText, vtyExplanation } from './explanations';

export function block(id: BlockId, lines: string[], mode: 'config' | 'exec' = 'config'): Block {
  const { title, text } = EXPLANATIONS[id];
  return { id, title, explanation: text, lines, mode };
}


function baseLines(d: Device): string[] {
  const lines: string[] = [];
  const hostname = toHostname(d.hostname);
  if (hostname) lines.push(`hostname ${hostname}`);
  if (d.noDomainLookup) lines.push('no ip domain-lookup');
  const motd = toShortText(d.motd);
  if (motd) {
    const delim = pickBannerDelimiter(motd);
    const text = motd.split(delim).join('');
    if (text) lines.push(`banner motd ${delim}${text}${delim}`);
  }
  return lines;
}

function securityLines(d: Device): string[] {
  const s = d.security;
  const lines: string[] = [];
  const con: string[] = [];
  if (s.passwordsEnabled) {
    const enable = writtenSecret(s.enableSecret);
    if (enable) lines.push(`enable secret ${enable}`);
    if (s.encryptPasswords) lines.push('service password-encryption');
    const console_ = writtenSecret(s.consolePassword);
    if (console_) con.push(` password ${console_}`, ' login');
  }
  if (d.loggingSync) con.push(' logging synchronous');
  if (con.length > 0) lines.push('line console 0', ...con, ' exit');
  return lines;
}

function sshLines(d: Device): string[] {
  const { username, userSecret, modulus } = d.security.ssh;
  const domain = toDomainName(d.security.ssh.domainName);
  const user = toUsername(username);
  const secret = writtenSecret(userSecret);
  const lines: string[] = [];
  if (domain) lines.push(`ip domain-name ${domain}`);
  if (user && secret) lines.push(`username ${user} secret ${secret}`);
  // La clé RSA exige un nom d'équipement autre que celui par défaut.
  if (domain && isCustomHostname(d.hostname)) {
    lines.push(`crypto key generate rsa general-keys modulus ${modulus}`, 'ip ssh version 2');
  }
  return lines;
}

/** Mot de passe VTY écrit : vide si SSH le remplace ou si les mots de passe sont désactivés. */
const vtySecret = (d: Device): string =>
  !d.security.ssh.enabled && d.security.passwordsEnabled ? writtenSecret(d.security.vtyPassword) : '';

function vtyLines(d: Device, aclRef: string | null): string[] {
  const range = getModel(d.model)?.vtyRange ?? '0 4';
  const lines = [`line vty ${range}`];
  if (d.security.ssh.enabled) {
    lines.push(' login local', ' transport input ssh');
  } else if (vtySecret(d)) {
    lines.push(` password ${vtySecret(d)}`, ' login');
  }
  if (aclRef) lines.push(` access-class ${aclRef} in`);
  if (lines.length === 1) return [];
  lines.push(' exit');
  return lines;
}

/** Blocs communs ; `vtyAcl` : référence de l'ACL écrite à appliquer aux lignes VTY. */
export function commonBlocks(device: Device, vtyAcl: string | null = null): { head: Block[]; vty: Block; save: Block | null } {
  const base = block('base', baseLines(device));
  const security = block('security', securityLines(device));
  if (device.security.passwordsEnabled) {
    security.explanation = securityExplanation(security.lines);
  } else {
    const text = securityNoPasswordText(device.security.ssh.enabled, device.loggingSync);
    // Bloc sécurité vide (non affiché) : l'avertissement passe dans le bloc de base pour rester visible.
    if (security.lines.length > 0) security.explanation = text;
    else base.explanation = `${base.explanation} ${text}`;
  }
  const head = [base, security];
  if (device.security.ssh.enabled) head.push(block('ssh', sshLines(device)));
  const authenticated = device.security.ssh.enabled || vtySecret(device) !== '';
  return {
    head,
    vty: { ...block('vty', vtyLines(device, vtyAcl)), explanation: vtyExplanation(device.security.ssh.enabled, vtyAcl !== null, authenticated) },
    save: device.save ? block('save', ['write memory'], 'exec') : null,
  };
}
