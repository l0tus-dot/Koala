import type { Project, RouterDevice, Security, SwitchDevice } from './types';

export function newId(): string {
  return crypto.randomUUID();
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
