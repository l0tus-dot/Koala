import { describe, expect, it } from 'vitest';
import { networkInfo } from '../../src/addressing/ip';

describe('détails d’un réseau', () => {
  it('masque, plage, diffusion et nombre d’adresses', () => {
    expect(networkInfo('192.168.10.0/24')).toEqual({
      network: '192.168.10.0/24', mask: '255.255.255.0', first: '192.168.10.1', last: '192.168.10.254', broadcast: '192.168.10.255', usable: 254, hosts: 254,
    });
    expect(networkInfo(' 10.0.0.0/8 ')).toMatchObject({ first: '10.0.0.1', last: '10.255.255.254', usable: 16777214 });
    expect(networkInfo('192.168.1.4/30')).toMatchObject({ first: '192.168.1.5', last: '192.168.1.6', usable: 2 });
  });
  it('une adresse dans le réseau donne les détails du réseau', () => {
    expect(networkInfo('192.168.10.77/26')).toMatchObject({ network: '192.168.10.64/26', first: '192.168.10.65', broadcast: '192.168.10.127', usable: 62 });
  });
  it('la passerelle prend une adresse, si elle est bien dans le réseau', () => {
    expect(networkInfo('192.168.10.0/24', '192.168.10.254')!.hosts).toBe(253);
    for (const g of ['', 'abc', '192.168.20.1', '192.168.10.0', '192.168.10.255']) expect(networkInfo('192.168.10.0/24', g)!.hosts).toBe(254);
  });
  it('null si le réseau est vide, illisible ou inutilisable pour un VLAN', () => {
    for (const n of ['', '192.168.10.0', '192.168.10/24', '192.168.10.0/31', '192.168.10.0/32', '0.0.0.0/0', '127.0.0.0/8', '224.0.0.0/24', '192.168.0.0/2', '126.0.0.0/7', '128.0.0.0/1'])
      expect(networkInfo(n)).toBeNull();
  });
});
