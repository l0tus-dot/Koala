import { newRouter, newSwitch, newSwitchL3 } from '../../../src/model/factories';
import type { Project, RouterDevice } from '../../../src/model/types';
import { newRipConfig } from '../../../src/generators/cisco-ios/rip';
import { validProject } from '../../validation/helpers';

/** validProject (SW1 2960 + R1 en ROAS) enrichi : R2 relié à R1, RIP sur les deux, SW3 3560 routé relié à R2. */
export function labProject(): Project {
  const p = validProject();
  p.vlans.push({ id: 30, name: 'Serveurs', network: '192.168.30.0/24', gateway: '192.168.30.1' });
  const r1 = p.devices[1] as RouterDevice;
  r1.interfaces[0].link = { deviceId: 'r2', iface: 'Gi0/0' };
  const r2 = newRouter();
  Object.assign(r2, { id: 'r2', hostname: 'R2' });
  r2.interfaces = [
    { iface: 'Gi0/0', ip: '10.0.0.2/30', description: 'Vers R1', link: { deviceId: 'r1', iface: 'Gi0/1' } },
    { iface: 'Gi0/1', ip: '10.0.1.1/30', description: 'Vers SW3', link: { deviceId: 'sw3', iface: 'Gi0/1' } },
  ];
  const sw3 = newSwitch('3560-24PS');
  Object.assign(sw3, { id: 'sw3', hostname: 'SW3' });
  sw3.l3 = { ...newSwitchL3(), ipRouting: true, svis: [{ vlanId: 30, helperAddress: '' }],
    routedPorts: [{ iface: 'Gi0/1', ip: '10.0.1.2/30', description: 'Vers R2', link: { deviceId: 'r2', iface: 'Gi0/1' } }] };
  sw3.vlanIds = [30];
  sw3.access = [{ ports: 'Fa0/1-10', vlanId: 30 }];
  for (const d of [r2, sw3]) Object.assign(d.security, { enableSecret: 'enable1', consolePassword: 'console1', vtyPassword: 'vty1' });
  p.devices.push(r2, sw3);
  r1.rip = newRipConfig(p, r1);
  r2.rip = newRipConfig(p, r2);
  sw3.l3.rip = newRipConfig(p, sw3);
  return p;
}
