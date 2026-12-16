import { describe, expect, it } from 'vitest';
import { validateProject } from '../../src/validation';
import { sectionOf } from '../../src/ui/devices';
import { labProject } from '../ui/fixtures/lab-project';
import type { SwitchDevice } from '../../src/model/types';

/** Une alerte RIP sur un 3560 désigne le champ que l'élève doit corriger, dans une catégorie de ce switch. */
describe('champ désigné par les alertes RIP d’un 3560', () => {
  it('port routé hors du réseau du routeur : l’alerte pointe l’IP du port routé quand le switch est listé avant', () => {
    const p = labProject();
    const sw3 = p.devices[3] as SwitchDevice;
    sw3.l3!.routedPorts[0].ip = '10.0.1.6/30';
    p.devices = [sw3, ...p.devices.slice(0, 3)];
    const rip = validateProject(p).filter((a) => a.code === 'rip-no-exchange');
    expect(rip.map((a) => [a.deviceId, a.field])).toEqual([['sw3', 'l3.routedPorts[0].ip']]);
    expect(sectionOf(rip[0].field!)).toBe('routing');
  });
});
