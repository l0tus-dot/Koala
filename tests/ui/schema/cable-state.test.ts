import { describe, expect, it } from 'vitest';
import { newProject, newRouter, newSwitch } from '../../../src/model/factories';
import type { Project, RouterDevice, SwitchDevice } from '../../../src/model/types';
import type { AlertCode } from '../../../src/validation/types';
import { cableState } from '../../../src/ui/schema/cable-state';
import { wiresOf } from '../../../src/ui/schema/wires';

/** Deux switchs reliés par un trunk, chacun avec ses VLAN autorisés. */
function trunk(a: number[], b: number[], change: (x: SwitchDevice, y: SwitchDevice) => void = () => {}): Project {
  const [x, y] = [newSwitch(), { ...newSwitch(), hostname: 'SW2' }];
  const p = newProject('Essai', 'project');
  p.vlans = [10, 20, 30].map((id) => ({ id, name: `V${id}`, network: `10.0.${id}.0/24`, gateway: '' }));
  x.vlanIds = y.vlanIds = [10, 20, 30];
  x.trunks = [{ iface: 'Gi0/1', allowedVlans: a, nativeVlan: 1, link: { deviceId: y.id, iface: 'Gi0/1' } }];
  y.trunks = [{ iface: 'Gi0/1', allowedVlans: b, nativeVlan: 1, link: { deviceId: x.id, iface: 'Gi0/1' } }];
  change(x, y);
  p.devices = [x, y];
  return p;
}
const read = (p: Project, said: AlertCode[] = []) => cableState(p, wiresOf(p)[0], said);

describe('état d’une liaison', () => {
  it('trunk accordé : les VLAN qui passent', () => {
    expect(read(trunk([10, 20], [10, 20]))).toEqual({ passes: 'VLAN 10, 20', blocks: [] });
  });

  it('VLAN autorisé d’un seul côté : nommé, avec le bout qui le refuse', () => {
    expect(read(trunk([10, 20, 30], [10]))).toEqual({ passes: 'VLAN 10', blocks: ['VLAN 20, 30 : non autorisés sur SW2'] });
  });

  it('VLAN autorisé des deux côtés mais absent d’un switch : il ne passe pas', () => {
    expect(read(trunk([10, 20], [10, 20], (_, y) => { y.vlanIds = [10]; }))).toEqual({ passes: 'VLAN 10', blocks: ['VLAN 20 : absent de SW2'] });
  });

  it('natifs différents : dit une seule fois, et le natif n’est pas annoncé comme passant', () => {
    const p = trunk([10, 20], [10, 20], (x) => { x.trunks[0].nativeVlan = 20; });
    expect(read(p)).toEqual({ passes: 'VLAN 10', blocks: ['VLAN natif différent : 20 sur SW1, 1 sur SW2'] });
    expect(read(p, ['link-native-mismatch']).blocks).toEqual([]);
  });

  it('bout sans réglage : nommé, et éteint si le switch éteint ses ports inutilisés', () => {
    const bare = (park: boolean) => trunk([10], [10], (_, y) => { y.trunks = []; if (park) y.parkUnused = { vlanId: 30, name: 'PARKING' }; });
    expect(read(bare(false))).toEqual({ passes: '', blocks: ['Gi0/1 de SW2 n’a aucun réglage'] });
    expect(read(bare(true))).toEqual({ passes: '', blocks: ['Gi0/1 de SW2 est éteint'] });
  });

  it('câble routé : son réseau si les deux adresses en sont, sinon le bout sans adresse', () => {
    const [r1, r2] = [newRouter(), { ...newRouter(), hostname: 'R2' }];
    const at = (r: RouterDevice, to: RouterDevice, ip: string) => { r.interfaces = [{ iface: 'Gi0/0', ip, description: '', link: { deviceId: to.id, iface: 'Gi0/0' } }]; };
    const p = { ...newProject('Essai', 'project'), devices: [r1, r2] };
    at(r1, r2, '10.0.0.1/30');
    at(r2, r1, '10.0.0.2/30');
    expect(read(p)).toEqual({ passes: 'réseau 10.0.0.0/30', blocks: [] });
    at(r2, r1, '');
    expect(read(p)).toEqual({ passes: '', blocks: ['Gi0/0 de R2 n’a pas d’adresse IP'] });
  });
});
