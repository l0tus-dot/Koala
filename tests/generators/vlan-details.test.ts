import { describe, expect, it } from 'vitest';
import { generateDevice } from '../../src/generators/cisco-ios';
import { withVlanDetails } from '../../src/generators/cisco-ios/vlan-details';
import { renderConfig } from '../../src/generators/render';
import { sw1, validProject } from '../validation/helpers';
import { newProject, newSwitch } from '../../src/model/factories';
import type { Vlan } from '../../src/model/types';

function lines(vlans: Vlan[]): string[] {
  const p = newProject('TP', 'project');
  p.vlans.push(...vlans);
  const sw = newSwitch();
  sw.vlanIds = vlans.map((v) => v.id);
  p.devices.push(sw);
  return withVlanDetails(generateDevice(p, sw), p.vlans).find((b) => b.id === 'vlans')!.lines;
}

describe('détails des VLAN en commentaires', () => {
  it('sans passerelle (ou hors du réseau) : pas mentionnée ; adresse d’hôte ramenée au réseau', () => {
    for (const gateway of [undefined, '10.0.0.1', 'x\nreload'])
      expect(lines([{ id: 20, name: '', network: '192.168.30.5/26', gateway }])).toEqual([
        '! VLAN 20 : 192.168.30.0/26',
        '! Masque     : 255.255.255.192',
        '! Plage      : 192.168.30.1 à 192.168.30.62',
        '! Adresses   : 62',
        '! Diffusion  : 192.168.30.63',
        'vlan 20', ' exit',
      ]);
  });
  it('rien pour un VLAN sans réseau utilisable', () => {
    expect(lines([{ id: 10, name: 'A', network: '' }, { id: 20, name: 'B', network: '10.0.0.0/31' }]))
      .toEqual(['vlan 10', ' name A', ' exit', 'vlan 20', ' name B', ' exit']);
  });
  it('les commandes ne changent pas, aucune ligne ne contient de « ? »', () => {
    const v = [{ id: 10, name: 'A', network: '10.0.0.0/8', gateway: '10.0.0.1' }];
    const out = lines(v);
    expect(out.filter((l) => !l.startsWith('!'))).toEqual(['vlan 10', ' name A', ' exit']);
    expect(out.join('')).not.toContain('?');
    expect(out).toContain('! Adresses   : 16777214, dont 16777213 pour les postes');
  });
});

describe('VLAN des ports inutilisés', () => {
  it('VLAN des ports inutilisés pris dans le plan : pas de détails de réseau du plan au-dessus', () => {
    const p = validProject();
    sw1(p).vlanIds = [10];
    sw1(p).access = [{ ports: 'Fa0/1-10', vlanId: 10 }];
    sw1(p).parkUnused = { vlanId: 20, name: 'Poubelle' };
    const text = renderConfig(withVlanDetails(generateDevice(p, sw1(p)), p.vlans), { comments: true });
    const unused = text.slice(text.indexOf('name Poubelle') - 300, text.indexOf('name Poubelle'));
    expect(unused).not.toContain('192.168.20.1');
  });
});
