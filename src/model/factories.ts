import type { Acl, AclRule, Host, NatConfig, Project, RouterDevice, Security, SwitchDevice, SwitchL3 } from './types';

export function newId(): string {
  // randomUUID n'existe qu'en contexte sécurisé (https, localhost) ; getRandomValues marche partout.
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function newProject(name: string, mode: 'project' | 'single'): Project {
  return { app: 'koala', schemaVersion: 1, name, mode, vlans: [], devices: [] };
}

function newSecurity(): Security {
  return {
    enableSecret: '', consolePassword: '', vtyPassword: '',
    encryptPasswords: true, passwordsEnabled: true,
    ssh: { enabled: false, domainName: 'lab.local', username: 'admin', userSecret: '', modulus: 2048 },
  };
}

const baseDefaults = { motd: '', noDomainLookup: true, loggingSync: true, save: true };

export function newSwitch(model = '2960-24TT'): SwitchDevice {
  return {
    ...baseDefaults, id: newId(), model, hostname: 'SW1', security: newSecurity(),
    kind: 'switch', vlanIds: [], access: [], trunks: [],
  };
}

export function newRouter(model = '2911'): RouterDevice {
  return {
    ...baseDefaults, id: newId(), model, hostname: 'R1', security: newSecurity(),
    kind: 'router', interfaces: [], staticRoutes: [], defaultRoute: '', dhcp: [],
  };
}

export function newHost(kind: Host['kind']): Host {
  return { id: newId(), name: '', kind, dhcp: kind === 'pc', ip: '', dns: '' };
}

export function newSwitchL3(): SwitchL3 {
  return { ipRouting: true, svis: [], routedPorts: [], staticRoutes: [], defaultRoute: '', dhcp: [] };
}

export function newNatConfig(): NatConfig {
  return { pat: true, aclNumber: 1, sources: [], statics: [] };
}

export function newAclRule(): AclRule {
  return { action: 'permit', protocol: 'ip', src: { kind: 'any' }, dst: { kind: 'any' }, port: null, remark: '' };
}

/**
 * Premier numéro libre de la plage du type (standard 10 à 99 puis 1 à 9, étendue 100 à 199) parmi les ACL numérotées others
 * et les numéros réservés (ACL du NAT). Plage pleine : début de plage, que la validation signale.
 */
export function firstFreeAclNumber(type: 'standard' | 'extended', others: Acl[], reserved: number[] = []): number {
  const used = new Set([...others.filter((a) => a.naming === 'numbered').map((a) => a.number), ...reserved]);
  const candidates = type === 'standard'
    ? [...Array.from({ length: 90 }, (_, i) => 10 + i), ...Array.from({ length: 9 }, (_, i) => 1 + i)]
    : Array.from({ length: 100 }, (_, i) => 100 + i);
  return candidates.find((n) => !used.has(n)) ?? candidates[0];
}

/** ACL numérotée, au premier numéro libre de sa plage. */
export function newAcl(type: 'standard' | 'extended', existing: Acl[], reserved: number[] = []): Acl {
  return { id: newId(), type, naming: 'numbered', number: firstFreeAclNumber(type, existing, reserved), name: '', rules: [newAclRule()] };
}
