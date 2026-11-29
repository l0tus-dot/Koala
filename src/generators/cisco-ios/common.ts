import { getModel } from '../../catalog/models';
import type { Device } from '../../model/types';
import { pickBannerDelimiter, toIosWord } from '../sanitize';
import type { Block, BlockId } from '../types';
import { EXPLANATIONS } from './explanations';

function block(id: BlockId, lines: string[], mode: 'config' | 'exec' = 'config'): Block {
  const { title, text } = EXPLANATIONS[id];
  return { id, title, explanation: text, lines, mode };
}

function baseLines(d: Device): string[] {
  const lines: string[] = [];
  const hostname = toIosWord(d.hostname, 63);
  if (hostname) lines.push(`hostname ${hostname}`);
  if (d.noDomainLookup) lines.push('no ip domain-lookup');
  const motd = d.motd.replace(/\s*[\r\n]+\s*/g, ' ').trim();
  if (motd) {
    const delim = pickBannerDelimiter(motd);
    lines.push(`banner motd ${delim}${motd}${delim}`);
  }
  return lines;
}

function securityLines(d: Device): string[] {
  const s = d.security;
  const lines: string[] = [];
  if (s.enableSecret) lines.push(`enable secret ${s.enableSecret}`);
  if (s.encryptPasswords) lines.push('service password-encryption');
  const con: string[] = [];
  if (s.consolePassword) con.push(` password ${s.consolePassword}`, ' login');
  if (d.loggingSync) con.push(' logging synchronous');
  if (con.length > 0) lines.push('line console 0', ...con, ' exit');
  return lines;
}

function sshLines(d: Device): string[] {
  const { domainName, username, userSecret, modulus } = d.security.ssh;
  const lines: string[] = [];
  if (domainName) lines.push(`ip domain-name ${domainName}`);
  if (username && userSecret) lines.push(`username ${username} secret ${userSecret}`);
  lines.push(`crypto key generate rsa general-keys modulus ${modulus}`, 'ip ssh version 2');
  return lines;
}

function vtyLines(d: Device): string[] {
  const range = getModel(d.model)?.vtyRange ?? '0 4';
  const lines = [`line vty ${range}`];
  if (d.security.ssh.enabled) {
    lines.push(' login local', ' transport input ssh');
  } else if (d.security.vtyPassword) {
    lines.push(` password ${d.security.vtyPassword}`, ' login');
  }
  lines.push(' exit');
  return lines;
}

export function commonBlocks(device: Device): { head: Block[]; vty: Block; save: Block | null } {
  const head = [block('base', baseLines(device)), block('security', securityLines(device))];
  if (device.security.ssh.enabled) head.push(block('ssh', sshLines(device)));
  return {
    head,
    vty: block('vty', vtyLines(device)),
    save: device.save ? block('save', ['write memory'], 'exec') : null,
  };
}
