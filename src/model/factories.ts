import type { Acl, AclRule, NatConfig, Project, RouterDevice, Security, SwitchDevice } from './types';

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
    encryptPasswords: true,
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

export function newNatConfig(): NatConfig {
  return { pat: true, aclNumber: 1, sources: [], statics: [] };
}

export function newAclRule(): AclRule {
  return { action: 'permit', protocol: 'ip', src: { kind: 'any' }, dst: { kind: 'any' }, port: null, remark: '' };
}

/** ACL numérotée, au premier numéro libre de sa plage (standard dès 10, étendue dès 100). */
export function newAcl(type: 'standard' | 'extended', existing: Acl[]): Acl {
  const used = new Set(existing.filter((a) => a.naming === 'numbered').map((a) => a.number));
  let number = type === 'standard' ? 10 : 100;
  while (used.has(number)) number++;
  return { id: newId(), type, naming: 'numbered', number, name: '', rules: [newAclRule()] };
}
