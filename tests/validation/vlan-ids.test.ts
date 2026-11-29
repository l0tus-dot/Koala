import { describe, expect, it } from 'vitest';
import type { Project } from '../../src/model/types';
import { r1, sw1, withDefect } from './helpers';

const bad = null as unknown as number;

describe('vlan-id-invalid sur les équipements', () => {
  it.each([
    ['vlanIds', (p: Project) => { sw1(p).vlanIds.push(bad); }],
    ['access[0].vlanId', (p: Project) => { sw1(p).access[0].vlanId = bad; }],
    ['trunks[0].nativeVlan', (p: Project) => { sw1(p).trunks[0].nativeVlan = 5000; }],
    ['trunks[0].allowedVlans', (p: Project) => { sw1(p).trunks[0].allowedVlans.push(2.5); }],
    ['parkUnused.vlanId', (p: Project) => { sw1(p).parkUnused = { vlanId: 0, name: 'X' }; }],
    ['mgmt.vlanId', (p: Project) => { sw1(p).mgmt!.vlanId = bad; }],
    ['roas.vlanIds', (p: Project) => { r1(p).roas!.vlanIds.push(NaN); }],
    ['roas.nativeVlan', (p: Project) => { r1(p).roas!.nativeVlan = 4095; }],
    ['dhcp[0].vlanId', (p: Project) => { r1(p).dhcp[0].vlanId = bad; }],
  ])('champ %s', (field, mutate) => {
    const a = withDefect(mutate);
    const hit = a.filter((x) => x.code === 'vlan-id-invalid');
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatchObject({ field, level: 'error' });
    expect(hit[0].deviceId).toBeDefined();
    expect(a.filter((x) => x.code === 'vlan-not-in-plan' || x.code === 'vlan-not-on-switch')).toEqual([]);
  });
});
