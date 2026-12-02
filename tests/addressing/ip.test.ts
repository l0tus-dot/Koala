import { describe, it, expect } from 'vitest';
import { classfulNetwork, parseIp, formatIp, parseCidr, networkOf, broadcastOf, prefixToMask, prefixToWildcard, inNetwork, overlaps, isHostAddress } from '../../src/addressing/ip';

describe('ip', () => {
  it('parse et formate', () => {
    expect(formatIp(parseIp('192.168.1.10')!)).toBe('192.168.1.10');
    expect(parseIp('192.168.1')).toBeNull();
    expect(parseIp('300.1.1.1')).toBeNull();
    expect(parseIp('')).toBeNull();
    expect(parseIp('01.2.3.4')).toBeNull();
  });
  it('parse un CIDR', () => {
    expect(parseCidr('10.0.0.0/33')).toBeNull();
    expect(parseCidr('10.0.0.0')).toBeNull();
    const c = parseCidr('192.168.1.5/24')!;
    expect(formatIp(networkOf(c.ip, c.prefix))).toBe('192.168.1.0');
    expect(formatIp(broadcastOf(networkOf(c.ip, c.prefix), 24))).toBe('192.168.1.255');
  });
  it('masques', () => {
    expect(prefixToMask(24)).toBe('255.255.255.0');
    expect(prefixToMask(30)).toBe('255.255.255.252');
    expect(prefixToMask(0)).toBe('0.0.0.0');
    expect(prefixToMask(32)).toBe('255.255.255.255');
  });
  it('appartenance et chevauchement', () => {
    const n = parseIp('192.168.1.0')!;
    expect(inNetwork(parseIp('192.168.1.200')!, n, 24)).toBe(true);
    expect(inNetwork(parseIp('192.168.2.1')!, n, 24)).toBe(false);
    expect(overlaps({ network: n, prefix: 24 }, { network: parseIp('192.168.1.128')!, prefix: 25 })).toBe(true);
    expect(overlaps({ network: n, prefix: 25 }, { network: parseIp('192.168.1.128')!, prefix: 25 })).toBe(false);
  });
  it('bornes de parseIp', () => {
    expect(parseIp('255.255.255.255')).toBe(4294967295);
    expect(parseIp('0.0.0.0')).toBe(0);
    for (const bad of ['1.2.3.4.5', 'a.b.c.d', '1.2.3.', '256.0.0.1']) expect(parseIp(bad)).toBeNull();
    expect(parseIp(' 10.0.0.1 ')).toBe(parseIp('10.0.0.1'));
  });
  it('bornes de parseCidr', () => {
    expect(parseCidr('1.2.3.4/0')).toEqual({ ip: parseIp('1.2.3.4'), prefix: 0 });
    expect(parseCidr('1.2.3.4/32')).toEqual({ ip: parseIp('1.2.3.4'), prefix: 32 });
    for (const bad of ['1.2.3.4/08', '1.2.3.4/-1', '/24']) expect(parseCidr(bad)).toBeNull();
  });
  it('bornes réseau, broadcast, appartenance, chevauchement', () => {
    const ip = parseIp('10.1.2.3')!;
    expect(networkOf(ip, 0)).toBe(0);
    expect(networkOf(ip, 32)).toBe(ip);
    expect(broadcastOf(0, 0)).toBe(4294967295);
    expect(broadcastOf(ip, 32)).toBe(ip);
    expect(inNetwork(ip, 0, 0)).toBe(true);
    expect(inNetwork(ip, ip, 32)).toBe(true);
    expect(inNetwork(ip + 1, ip, 32)).toBe(false);
    expect(overlaps({ network: 0, prefix: 0 }, { network: ip, prefix: 32 })).toBe(true);
    expect(overlaps({ network: ip, prefix: 32 }, { network: 0, prefix: 0 })).toBe(true);
  });
  it('wildcard', () => {
    expect(prefixToWildcard(24)).toBe('0.0.0.255');
    expect(prefixToWildcard(25)).toBe('0.0.0.127');
    expect(prefixToWildcard(30)).toBe('0.0.0.3');
    expect(prefixToWildcard(32)).toBe('0.0.0.0');
    expect(prefixToWildcard(0)).toBe('255.255.255.255');
  });
});

describe('classfulNetwork', () => {
  it.each([
    ['10.1.2.3', '10.0.0.0'], ['172.16.5.1', '172.16.0.0'], ['192.168.1.9', '192.168.1.0'],
    ['1.2.3.4', '1.0.0.0'], ['126.1.1.1', '126.0.0.0'], ['128.1.1.1', '128.1.0.0'], ['191.1.1.1', '191.1.0.0'], ['223.1.1.1', '223.1.1.0'],
    ['127.0.0.1', null], ['224.0.0.5', null], ['0.1.1.1', null], ['255.1.1.1', null],
  ])('%s → %s', (ip, net) => {
    const n = classfulNetwork(parseIp(ip)!);
    expect(n === null ? null : formatIp(n)).toBe(net);
  });
});

describe('isHostAddress', () => {
  it.each([
    ['10.0.0.1', 24, true], ['1.0.0.1', 24, true], ['126.1.1.1', 24, true], ['128.0.0.1', 24, true], ['223.255.255.1', 24, true],
    ['0.0.0.1', 24, false], ['0.1.2.3', 8, false], ['127.0.0.1', 8, false], ['224.0.0.5', 24, false], ['239.1.1.1', 24, false],
    ['240.0.0.1', 24, false], ['255.255.255.1', 24, false], ['10.0.0.0', 24, false], ['10.0.0.255', 24, false], ['10.0.0.1', 31, false],
  ])('%s/%i → %s', (ip, prefix, ok) => {
    expect(isHostAddress(parseIp(ip)!, prefix)).toBe(ok);
  });
});
