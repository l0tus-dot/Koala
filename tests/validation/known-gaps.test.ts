import { describe, expect, it } from 'vitest';
import { newSwitch } from '../../src/model/factories';
import { validateProject } from '../../src/validation';
import { r1, sw1, validProject } from './helpers';

/**
 * Contrôles manquants ou imprécis trouvés par la relecture de décembre 2026, corrigés depuis : ces tests empêchent leur retour.
 * Un défaut connu et pas encore corrigé s'écrit `it.fails` (la suite reste verte) ; une fois corrigé, `it`.
 * Chaque test vérifie d'abord que le projet de départ est sans alerte, pour que l'échec vienne bien du défaut.
 */

const codes = (p: ReturnType<typeof validProject>) => validateProject(p).map((a) => a.code);

describe('contrôles manquants ou imprécis', () => {
  it('le projet de départ n’a aucune alerte', () => expect(codes(validProject())).toEqual([]));

  it('GAP 1 : VLAN 20 isolé de sa passerelle par un trunk intermédiaire qui ne le transporte pas', () => {
    const p = validProject();
    const sw0 = newSwitch();
    Object.assign(sw0, { id: 'sw0', hostname: 'SW0', vlanIds: [10, 20] });
    sw0.access = [{ ports: 'Fa0/1-10', vlanId: 10 }, { ports: 'Fa0/11-20', vlanId: 20 }];
    sw0.trunks = [{ iface: 'Gi0/1', allowedVlans: [10], nativeVlan: 1, link: { deviceId: 'sw1', iface: 'Gi0/2' } }];
    sw0.security = { ...sw1(p).security };
    sw1(p).trunks.push({ iface: 'Gi0/2', allowedVlans: [10], nativeVlan: 1, link: { deviceId: 'sw0', iface: 'Gi0/1' } });
    p.devices.push(sw0);
    expect(validateProject(p).map((x) => [x.code, x.deviceId, x.field])).toEqual([['link-vlan-isolated', 'sw0', 'access[1].vlanId']]);
    // Coché sur les deux trunks intermédiaires : plus rien.
    sw0.trunks[0].allowedVlans = [10, 20];
    sw1(p).trunks[1].allowedVlans = [10, 20];
    expect(codes(p)).toEqual([]);
    // Coché d'un seul côté : seule l'incohérence du lien est signalée, pas deux fois la même cause.
    sw1(p).trunks[1].allowedVlans = [10];
    expect(codes(p)).not.toContain('link-vlan-isolated');
    // Trunk intermédiaire sans aucun VLAN coché : trunk-no-vlan suffit.
    sw0.trunks[0].allowedVlans = [];
    sw1(p).trunks[1].allowedVlans = [];
    expect(codes(p)).toContain('trunk-no-vlan');
    expect(codes(p)).not.toContain('link-vlan-isolated');
  });

  it('GAP 2 : SVI d’administration dans un VLAN sans port ni trunk (elle restera down)', () => {
    const p = validProject();
    p.vlans.push({ id: 99, name: 'Admin', network: '192.168.99.0/24', gateway: '192.168.99.1' });
    sw1(p).vlanIds.push(99);
    sw1(p).mgmt = { vlanId: 99, ip: '192.168.99.2/24', defaultGateway: '192.168.99.1' };
    expect(validateProject(p).filter((a) => a.deviceId === 'sw1').map((a) => [a.code, a.field])).toEqual([['mgmt-svi-down', 'mgmt.vlanId']]);
    // Seul trunk sans aucun VLAN coché : trunk-no-vlan le dit déjà, pas une seconde alerte pour la même cause.
    sw1(p).trunks[0].allowedVlans = [];
    expect(codes(p)).toContain('trunk-no-vlan');
    expect(codes(p)).not.toContain('mgmt-svi-down');
  });

  it('GAP 3 : lien ROAS décrit avec une autre casse (« gi0/1 ») : l’alerte désigne un vrai trunk', () => {
    const p = validProject();
    r1(p).roas!.link = { deviceId: 'sw1', iface: 'gi0/1' };
    sw1(p).trunks[0].allowedVlans = [10];
    p.devices.reverse(); // routeur d'abord : c'est son côté du lien qui est lu
    const alert = validateProject(p).find((a) => a.code === 'link-roas-vlan-missing');
    expect(alert?.field).toBe('trunks[0].allowedVlans');
  });

  it('GAP 4 : passerelle non écrite (adresse réseau) : pas d’avertissement DHCP sur un pool qui ne sera pas écrit', () => {
    const p = validProject();
    p.vlans[0].gateway = '192.168.10.0';
    expect(codes(p)).not.toContain('dhcp-fixed-not-excluded');
  });

  it('GAP 5 : passerelle d’administration égale à l’adresse du switch lui-même', () => {
    const p = validProject();
    sw1(p).mgmt!.defaultGateway = '192.168.10.2';
    expect(validateProject(p).map((a) => [a.code, a.field])).toEqual([['mgmt-gateway-invalid', 'mgmt.defaultGateway']]);
  });

  it('GAP 6 : interface qui porte la passerelle avec un autre masque que le plan : le masque est nommé', () => {
    const p = validProject();
    r1(p).interfaces.push({ iface: 'Gi0/2', ip: '192.168.20.1/25', description: '' });
    r1(p).roas!.vlanIds = [10];
    expect(validateProject(p).filter((a) => a.code === 'gateway-mask-mismatch').map((a) => [a.deviceId, a.field])).toEqual([['r1', 'interfaces[1].ip']]);
  });

  it('GAP 7 : SSH activé sur un 2960 sans adresse d’administration', () => {
    const p = validProject();
    delete sw1(p).mgmt;
    sw1(p).security.ssh = { ...sw1(p).security.ssh, enabled: true, userSecret: 'secret1' };
    expect(validateProject(p).filter((a) => a.code.startsWith('ssh')).map((a) => [a.code, a.field])).toEqual([['ssh-unreachable', 'mgmt.ip']]);
    // Administration présente mais adresse vide : mgmt-no-ip le dit déjà, pas une seconde alerte sur le même champ.
    sw1(p).mgmt = { vlanId: 10, ip: '', defaultGateway: '' };
    expect(codes(p)).not.toContain('ssh-unreachable');
  });
});

describe('passerelle d’administration inutilisable', () => {
  it('adresse du réseau : erreur sur le champ de la passerelle ; adresse d’un autre hôte du réseau : rien', () => {
    const p = validProject();
    sw1(p).mgmt!.defaultGateway = '192.168.10.0';
    expect(validateProject(p).map((a) => [a.code, a.field])).toEqual([['mgmt-gateway-invalid', 'mgmt.defaultGateway']]);
    sw1(p).mgmt!.defaultGateway = '192.168.10.1';
    expect(codes(p)).toEqual([]);
  });
});
