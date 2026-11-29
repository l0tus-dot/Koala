import type { Project, RouterDevice, SwitchDevice } from '../../src/model/types';
import { newProject, newRouter, newSwitch } from '../../src/model/factories';
import { validateProject } from '../../src/validation';
import type { Alert } from '../../src/validation';

/** Projet minimal cohérent : un switch relié à un routeur ROAS, DHCP sur le VLAN 10. 0 alerte. */
export function validProject(): Project {
  const p = newProject('Test', 'project');
  p.vlans = [
    { id: 10, name: 'Admin', network: '192.168.10.0/24', gateway: '192.168.10.1' },
    { id: 20, name: 'Profs', network: '192.168.20.0/24', gateway: '192.168.20.1' },
  ];
  const sw = newSwitch();
  sw.id = 'sw1';
  sw.hostname = 'SW1';
  sw.vlanIds = [10, 20];
  sw.access = [{ ports: 'Fa0/1-10', vlanId: 10 }, { ports: 'Fa0/11-20', vlanId: 20 }];
  sw.trunks = [{ iface: 'Gi0/1', allowedVlans: [10, 20], nativeVlan: 1, link: { deviceId: 'r1', iface: 'Gi0/0' } }];
  sw.mgmt = { vlanId: 10, ip: '192.168.10.2/24', defaultGateway: '192.168.10.1' };
  const r = newRouter();
  r.id = 'r1';
  r.hostname = 'R1';
  r.interfaces = [{ iface: 'Gi0/1', ip: '10.0.0.1/30', description: 'Vers FAI' }];
  r.roas = { iface: 'Gi0/0', vlanIds: [10, 20], helperAddress: '', link: { deviceId: 'sw1', iface: 'Gi0/1' } };
  r.dhcp = [{ vlanId: 10, dns: '8.8.8.8', domainName: 'lab.local', excluded: [{ from: '192.168.10.1', to: '192.168.10.10' }] }];
  for (const d of [sw, r]) {
    d.security.enableSecret = 'enable1';
    d.security.consolePassword = 'console1';
    d.security.vtyPassword = 'vty1';
  }
  r.security.ssh = { ...r.security.ssh, enabled: true, userSecret: 'secret1' };
  p.devices = [sw, r];
  return p;
}

export const sw1 = (p: Project): SwitchDevice => p.devices[0] as SwitchDevice;
export const r1 = (p: Project): RouterDevice => p.devices[1] as RouterDevice;
export const codes = (alerts: Alert[]): string[] => alerts.map((a) => a.code);

/** Applique un seul défaut au projet valide et renvoie les alertes. */
export function withDefect(mutate: (p: Project) => void): Alert[] {
  const p = validProject();
  mutate(p);
  return validateProject(p);
}
