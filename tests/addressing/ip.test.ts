import { describe, it, expect } from 'vitest';
import { parseIp, formatIp, parseCidr, networkOf, broadcastOf, prefixToMask, inNetwork, overlaps } from '../../src/addressing/ip';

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
});
