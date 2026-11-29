import { newRouter, newSwitch } from '../model/factories';
import type { Device, Project, Vlan } from '../model/types';
import { toIosWord } from '../generators/sanitize';

const NOT_KOALA = "Ce fichier n'est pas un projet Koala.";

/** Copie profonde par JSON : fonctionne aussi sur les proxys `$state` de Svelte. */
export function stripPasswords(p: Project): Project {
  const copy: Project = JSON.parse(JSON.stringify(p));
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
  return (toIosWord(p.name, 60).replace(/^\.+/, '') || 'projet') + '.json';
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const kindOf = (v: unknown): string => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);

/** Pour chaque clé des valeurs par défaut, garde la valeur brute si son type correspond, sinon le défaut. */
function normalize<T extends object>(raw: Record<string, unknown>, defaults: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, def] of Object.entries(defaults)) {
    out[k] = kindOf(raw[k]) === kindOf(def) ? raw[k] : def;
  }
  return out as T;
}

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
  const device: Record<string, unknown> = normalize(raw, defaults);
  const security: Record<string, unknown> = normalize(rawSecurity, defaults.security);
  security.ssh = normalize(rawSsh, defaults.security.ssh);
  device.security = security;
  for (const key of raw.kind === 'switch' ? ['mgmt', 'parkUnused'] : ['roas']) {
    if (isObject(raw[key])) device[key] = raw[key];
  }
  return device as unknown as Device;
}

function normalizeVlan(raw: unknown): Vlan | null {
  if (!isObject(raw) || typeof raw.id !== 'number' || !Number.isFinite(raw.id)) return null;
  const v: Vlan = {
    id: raw.id,
    name: typeof raw.name === 'string' ? raw.name : '',
    network: typeof raw.network === 'string' ? raw.network : '',
  };
  if (typeof raw.gateway === 'string') v.gateway = raw.gateway;
  if (typeof raw.hostsWanted === 'number' && Number.isFinite(raw.hostsWanted)) v.hostsWanted = raw.hostsWanted;
  return v;
}

export function parseProjectFile(text: string): { ok: true; project: Project } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "Fichier illisible : ce n'est pas du JSON." };
  }
  if (!isObject(parsed) || parsed.app !== 'koala' || typeof parsed.schemaVersion !== 'number'
    || !Number.isInteger(parsed.schemaVersion) || parsed.schemaVersion < 1) {
    return { ok: false, error: NOT_KOALA };
  }
  if (parsed.schemaVersion > 1) {
    return {
      ok: false,
      error: `Ce projet vient d'une version plus récente de l'outil (schéma ${parsed.schemaVersion}). Mets l'outil à jour.`,
    };
  }
  if (!Array.isArray(parsed.vlans) || !Array.isArray(parsed.devices)) {
    return { ok: false, error: NOT_KOALA };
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
      vlans: (raw.vlans as unknown[]).map(normalizeVlan).filter((v): v is Vlan => v !== null),
      devices,
    },
  };
}
