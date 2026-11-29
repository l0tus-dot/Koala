import { newRouter, newSwitch } from '../model/factories';
import type { Device, Project } from '../model/types';
import { toIosWord } from '../generators/sanitize';

const NOT_KOALA = 'Ce fichier n\'est pas un projet Koala.';

export function stripPasswords(p: Project): Project {
  const copy = structuredClone(p);
  for (const d of copy.devices) {
    d.security.enableSecret = '';
    d.security.consolePassword = '';
    d.security.vtyPassword = '';
    d.security.ssh.userSecret = '';
  }
  return copy;
}

export function serializeProject(p: Project, opts: { includePasswords: boolean }): string {
  return JSON.stringify(opts.includePasswords ? p : stripPasswords(p), null, 2);
}

export function projectFileName(p: Project): string {
  return (toIosWord(p.name, 60) || 'projet') + '.json';
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Point d'extension pour les futures versions du schéma. */
function migrate(raw: Record<string, unknown>): Record<string, unknown> {
  return raw;
}

function completeDevice(raw: unknown): Device | null {
  if (!isObject(raw)) return null;
  if (raw.kind !== 'switch' && raw.kind !== 'router') return null;
  const defaults: Device = raw.kind === 'switch' ? newSwitch() : newRouter();
  const rawSecurity = isObject(raw.security) ? raw.security : {};
  const rawSsh = isObject(rawSecurity.ssh) ? rawSecurity.ssh : {};
  return {
    ...defaults,
    ...raw,
    security: {
      ...defaults.security,
      ...rawSecurity,
      ssh: { ...defaults.security.ssh, ...rawSsh },
    },
  } as Device;
}

export function parseProjectFile(text: string): { ok: true; project: Project } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Fichier illisible : ce n\'est pas du JSON.' };
  }
  if (!isObject(parsed) || parsed.app !== 'koala' || typeof parsed.schemaVersion !== 'number'
    || !Array.isArray(parsed.vlans) || !Array.isArray(parsed.devices)) {
    return { ok: false, error: NOT_KOALA };
  }
  if (parsed.schemaVersion > 1) {
    return {
      ok: false,
      error: `Ce projet vient d'une version plus récente de l'outil (schéma ${parsed.schemaVersion}). Mets l'outil à jour.`,
    };
  }
  const raw = migrate(parsed);
  const devices: Device[] = [];
  for (const d of raw.devices as unknown[]) {
    const device = completeDevice(d);
    if (!device) return { ok: false, error: NOT_KOALA };
    devices.push(device);
  }
  return {
    ok: true,
    project: {
      app: 'koala',
      schemaVersion: 1,
      name: typeof raw.name === 'string' ? raw.name : '',
      mode: raw.mode === 'single' ? 'single' : 'project',
      vlans: raw.vlans as Project['vlans'],
      devices,
    },
  };
}
