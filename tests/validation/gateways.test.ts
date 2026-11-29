import { describe, expect, it } from 'vitest';
import { newRouter, newSwitch } from '../../src/model/factories';
import { validateProject } from '../../src/validation';
import { codes, r1, sw1, validProject, withDefect } from './helpers';

describe('règles des passerelles', () => {
  it('roas-vlan-no-gateway : VLAN coché sur le ROAS sans passerelle', () => {
    const a = withDefect((p) => { delete p.vlans[1].gateway; });
    expect(codes(a)).toEqual(['roas-vlan-no-gateway']);
    expect(a[0].deviceId).toBe('r1');
  });

  it('gateway-unserved : VLAN avec passerelle qu\'aucun routeur ne dessert', () => {
    const a = withDefect((p) => { r1(p).roas!.vlanIds = [10]; });
    expect(codes(a)).toEqual(['gateway-unserved']);
    expect(a[0].level).toBe('warning');
  });

  it('gateway-unserved : pas d\'alerte sans routeur', () => {
    const p = validProject();
    p.devices = [sw1(p)];
    sw1(p).trunks[0].link = undefined;
    expect(codes(validateProject(p))).toEqual([]);
  });

  it('gateway-unserved : pas d\'alerte en mode single avec un seul switch', () => {
    const p = validProject();
    p.mode = 'single';
    const sw = newSwitch();
    sw.hostname = 'SW1';
    sw.security.enableSecret = 'a';
    sw.security.consolePassword = 'b';
    sw.security.vtyPassword = 'c';
    p.devices = [sw];
    expect(validateProject(p).map((x) => x.code)).not.toContain('gateway-unserved');
    expect(codes(validateProject(p))).toEqual([]);
  });

  it('gateway-served-twice : VLAN desservi par deux routeurs', () => {
    const a = withDefect((p) => {
      const r2 = newRouter();
      r2.id = 'r2';
      r2.hostname = 'R2';
      r2.security.enableSecret = 'a';
      r2.security.consolePassword = 'b';
      r2.security.vtyPassword = 'c';
      r2.roas = { iface: 'Gi0/0', vlanIds: [20], helperAddress: '' };
      p.devices.push(r2);
    });
    expect(codes(a)).toEqual(['gateway-served-twice']);
    expect(a[0].deviceId).toBe('r2');
  });
});
