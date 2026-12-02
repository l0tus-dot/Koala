import { describe, expect, it } from 'vitest';
import { newRipConfig, ripLines } from '../../src/generators/cisco-ios/rip';
import { newProject, newRouter, newSwitch, newSwitchL3 } from '../../src/model/factories';
import type { Project, RouterDevice } from '../../src/model/types';
import { validateProject } from '../../src/validation';
import { validProject } from './helpers';

function router(p: Project, id: string, lan: string, wan: string): RouterDevice {
  const r = newRouter('2911');
  r.id = id;
  r.hostname = id.toUpperCase();
  r.interfaces = [
    { iface: 'Gi0/0', ip: wan, description: '' },
    { iface: 'Gi0/1', ip: lan, description: '' },
  ];
  Object.assign(r.security, { enableSecret: 'a1', consolePassword: 'b1', vtyPassword: 'c1' });
  p.devices.push(r);
  return r;
}

/** R1 et R2 en RIP, reliés par Gi0/0, plus un 3560 (DSW1) isolé, en RIP lui aussi. */
function ripProject() {
  const p = newProject('Lab', 'project');
  const r1 = router(p, 'r1', '192.168.1.1/24', '10.0.0.1/30');
  const r2 = router(p, 'r2', '192.168.2.1/24', '10.0.0.2/30');
  r1.interfaces[0].link = { deviceId: 'r2', iface: 'Gi0/0' };
  r2.interfaces[0].link = { deviceId: 'r1', iface: 'Gi0/0' };
  const sw = newSwitch('3560-24PS');
  sw.id = 'dsw1';
  sw.hostname = 'DSW1';
  sw.vlanIds = [];
  sw.l3 = { ...newSwitchL3(), routedPorts: [{ iface: 'Gi0/1', ip: '172.16.0.1/30', description: '' }] };
  Object.assign(sw.security, { enableSecret: 'a1', consolePassword: 'b1', vtyPassword: 'c1' });
  p.devices.push(sw);
  r1.rip = newRipConfig(p, r1);
  r2.rip = newRipConfig(p, r2);
  sw.l3.rip = newRipConfig(p, sw);
  return { p, r1, r2, sw };
}
type Lab = ReturnType<typeof ripProject>;

/** Alertes du projet, sans « masques différents » (link-mask-mismatch, indépendante de RIP : links.test.ts). */
const alerts = (p: Project) => validateProject(p).filter((a) => a.code !== 'link-mask-mismatch');
/** Alertes sous la forme [code, niveau, équipement, champ] après une modification. */
function check(mutate: (lab: Lab) => void): unknown[][] {
  const lab = ripProject();
  mutate(lab);
  return alerts(lab.p).map((a) => [a.code, a.level, a.deviceId, a.field]);
}
const text = (mutate: (lab: Lab) => void): string => {
  const lab = ripProject();
  mutate(lab);
  return alerts(lab.p).map((a) => a.message).join('\n');
};
const warn = (code: string, id: string, field: string) => [code, 'warning', id, field];
const fail = (code: string, id: string, field: string) => [code, 'error', id, field];

/** Ajoute une interface outside sur R1, avec une configuration RIP initiale recalculée. */
function outside({ p, r1 }: Lab, ip: string): void {
  r1.interfaces.push({ iface: 'Gi0/2', ip, description: '', nat: 'outside' });
  r1.interfaces[1].nat = 'inside';
  r1.nat = { pat: true, aclNumber: 1, sources: ['192.168.1.0/24'], statics: [] };
  r1.defaultRoute = '203.0.113.1';
  r1.rip = newRipConfig(p, r1);
}
/** Relie DSW1 (Gi0/1) à R1 (Gi0/2), lien décrit sur DSW1 seulement. */
function linkSwitch({ r1, sw }: Lab): void {
  r1.interfaces.push({ iface: 'Gi0/2', ip: '172.16.0.2/30', description: '' });
  sw.l3!.routedPorts[0].link = { deviceId: 'r1', iface: 'Gi0/2' };
}
const oneSided = warn('link-not-reciprocal', 'dsw1', 'l3.routedPorts[0].link');
/** Second lien entre R1 et R2, par Gi0/2. */
function secondLink({ r1, r2 }: Lab): void {
  r1.interfaces.push({ iface: 'Gi0/2', ip: '10.0.1.1/30', description: '', link: { deviceId: 'r2', iface: 'Gi0/2' } });
  r2.interfaces.push({ iface: 'Gi0/2', ip: '10.0.1.2/30', description: '', link: { deviceId: 'r1', iface: 'Gi0/2' } });
}
const mute = (iface: string) => [{ iface, passive: true }];

describe('contrôles RIP', () => {
  it('équipements valides : aucune alerte', () => {
    expect(check(() => {})).toEqual([]);
    expect(check((l) => outside(l, '203.0.113.2/30'))).toEqual([]);
  });

  it('sans rip : aucune alerte RIP', () => {
    expect(check(({ r1, r2, sw }) => { delete r1.rip; delete r2.rip; delete sw.l3!.rip; })).toEqual([]);
    expect(validateProject(validProject())).toEqual([]);
  });

  it('rip-no-network', () => {
    expect(check(({ sw }) => { sw.l3!.rip!.excluded = ['172.16.0.0']; })).toEqual([fail('rip-no-network', 'dsw1', 'l3.rip.excluded')]);
    expect(check(({ p, r1 }) => { p.devices = [r1]; r1.interfaces = []; })).toEqual([fail('rip-no-network', 'r1', 'rip.excluded')]);
  });

  it('rip-routing-off : seule alerte RIP du 3560 ; rien sur un 2960', () => {
    expect(check(({ sw }) => { sw.l3!.ipRouting = false; sw.l3!.rip!.defaultOriginate = true; sw.l3!.rip!.excluded = ['172.16.0.0']; }))
      .toEqual([warn('l3-routing-off-svis', 'dsw1', 'l3.ipRouting'), fail('rip-routing-off', 'dsw1', 'l3.rip')]);
    expect(check(({ sw }) => { sw.model = '2960-24TT'; })).toEqual([warn('l3-ignored', 'dsw1', 'l3')]);
  });

  it('rip-address-class : interface, port routé, administration, SVI et sous-interface', () => {
    expect(check(({ r1 }) => { r1.interfaces[1].ip = '240.0.0.1/24'; })).toEqual([warn('rip-address-class', 'r1', 'interfaces[1].ip')]);
    expect(check(({ sw }) => { sw.l3!.routedPorts[0].ip = '240.0.0.1/24'; })).toEqual([
      fail('rip-no-network', 'dsw1', 'l3.rip.excluded'), warn('rip-address-class', 'dsw1', 'l3.routedPorts[0].ip')]);
    const plan = (l: Lab) => {
      l.p.vlans = [{ id: 5, name: 'V5', network: '240.0.5.0/24', gateway: '240.0.5.1' }];
      l.sw.vlanIds = [5];
    };
    const rip = (mutate: (l: Lab) => void) => check((l) => { plan(l); mutate(l); }).filter(([code]) => String(code).startsWith('rip-'));
    expect(rip((l) => { l.sw.l3!.svis = [{ vlanId: 5, helperAddress: '' }]; })).toEqual([warn('rip-address-class', 'dsw1', 'vlans[0].gateway')]);
    expect(rip((l) => { l.sw.mgmt = { vlanId: 5, ip: '240.0.5.2/24', defaultGateway: '' }; })).toEqual([warn('rip-address-class', 'dsw1', 'mgmt.ip')]);
    expect(rip((l) => { l.r1.roas = { iface: 'Gi0/2', vlanIds: [5], helperAddress: '' }; })).toEqual([warn('rip-address-class', 'r1', 'vlans[0].gateway')]);
    expect(check(({ r1, p }) => { p.devices = [r1]; delete r1.interfaces[0].link; r1.interfaces[1].ip = '240.0.0.1/24'; delete r1.rip; })).toEqual([]);
  });

  it('rip-neighbor-off : sur celui qui n’a pas RIP, une alerte par paire', () => {
    expect(check(({ r2 }) => { delete r2.rip; })).toEqual([warn('rip-neighbor-off', 'r2', 'rip')]);
    expect(check((l) => { secondLink(l); delete l.r1.rip; })).toEqual([warn('rip-neighbor-off', 'r1', 'rip')]);
  });

  it('rip-neighbor-off : lien décrit d’un seul côté', () => {
    expect(check((l) => { linkSwitch(l); delete l.sw.l3!.rip; })).toEqual([oneSided, warn('rip-neighbor-off', 'dsw1', 'l3.rip')]);
    expect(check((l) => { linkSwitch(l); delete l.r1.rip; delete l.r2.rip; })).toEqual([oneSided, warn('rip-neighbor-off', 'r1', 'rip')]);
  });

  it('rip-neighbor-off : pas sur un 3560 sans routage IP', () => {
    expect(check((l) => { linkSwitch(l); l.sw.l3!.ipRouting = false; }))
      .toEqual([warn('l3-routing-off-svis', 'dsw1', 'l3.ipRouting'), oneSided, fail('rip-routing-off', 'dsw1', 'l3.rip')]);
    expect(check((l) => { linkSwitch(l); l.sw.l3!.ipRouting = false; delete l.sw.l3!.rip; }))
      .toEqual([warn('l3-routing-off-svis', 'dsw1', 'l3.ipRouting'), oneSided]);
  });

  it('bouts de lien : nom long refusé, parent ROAS adressé, outside du côté qui décrit', () => {
    // Le nom long n'est pas une saisie lisible : ce lien est signalé et ignoré, l'autre sens décrit suffit.
    const long = (l: Lab) => { l.r1.interfaces[0].link!.iface = 'GigabitEthernet0/0'; delete l.r2.rip; };
    const missing = fail('link-target-missing', 'r1', 'interfaces[0].link');
    expect(check(long)).toEqual([missing, warn('link-not-reciprocal', 'r2', 'interfaces[0].link'), warn('rip-neighbor-off', 'r2', 'rip')]);
    // Aucun lien lisible : le même réseau suffit à les rendre voisins.
    expect(check((l) => { long(l); delete l.r2.interfaces[0].link; })).toEqual([missing, warn('rip-neighbor-off', 'r2', 'rip')]);
    expect(check((l) => {
      delete l.r1.interfaces[0].link;
      delete l.r2.interfaces[0].link;
      l.r1.interfaces.push({ iface: 'Gi0/2', ip: '10.0.1.1/30', description: '' });
      l.r2.interfaces.push({ iface: 'Gi0/2', ip: '10.0.1.2/30', description: '' });
      l.r1.roas = { iface: 'Gi0/2', vlanIds: [], helperAddress: '', link: { deviceId: 'r2', iface: 'Gi0/2' } };
      delete l.r2.rip;
    }).filter(([code]) => String(code).startsWith('rip-'))).toEqual([warn('rip-neighbor-off', 'r2', 'rip')]);
    expect(check(({ r1, r2 }) => { delete r1.interfaces[0].link; delete r2.rip; r2.interfaces[0].nat = 'outside'; }))
      .toEqual([warn('link-not-reciprocal', 'r2', 'interfaces[0].link'), warn('nat-roles-without-nat', 'r2', 'nat')]);
  });

  it('liens ignorés : bout sans adresse, outside, parent ROAS et trunk', () => {
    expect(check(({ r2 }) => { delete r2.rip; r2.interfaces[0].ip = ''; })).toEqual([]);
    expect(check(({ r2 }) => { delete r2.rip; r2.interfaces[0].nat = 'outside'; })).toEqual([warn('nat-roles-without-nat', 'r2', 'nat')]);
    expect(check((l) => {
      l.p.vlans = [{ id: 5, name: 'V5', network: '192.168.5.0/24', gateway: '192.168.5.1' }];
      l.r1.roas = { iface: 'Gi0/2', vlanIds: [5], helperAddress: '', link: { deviceId: 'dsw1', iface: 'Gi0/2' } };
      l.sw.vlanIds = [5];
      l.sw.trunks = [{ iface: 'Gi0/2', allowedVlans: [5], nativeVlan: 1, link: { deviceId: 'r1', iface: 'Gi0/2' } }];
      delete l.sw.l3!.rip;
    })).toEqual([]);
  });

  it('rip-no-exchange : sur l’équipement muet (passive ou réseau décoché)', () => {
    expect(check(({ r2 }) => { r2.rip!.passive = mute('Gi0/0'); })).toEqual([warn('rip-no-exchange', 'r2', 'rip.passive')]);
    expect(check(({ r1 }) => { r1.rip!.excluded = ['10.0.0.0']; })).toEqual([warn('rip-no-exchange', 'r1', 'rip.excluded')]);
    expect(check(({ r1, r2 }) => { r1.rip!.excluded = ['10.0.0.0']; r2.rip!.passive = mute('Gi0/0'); }))
      .toEqual([warn('rip-no-exchange', 'r1', 'rip.excluded'), warn('rip-no-exchange', 'r2', 'rip.passive')]);
    expect(check((l) => { linkSwitch(l); l.sw.l3!.rip!.passive = mute('Gi0/1'); }))
      .toEqual([oneSided, warn('rip-no-exchange', 'dsw1', 'l3.rip.passive')]);
    const both = ({ r1, r2 }: Lab) => { r1.rip!.passive = mute('Gi0/0'); r2.rip!.passive = mute('Gi0/0'); };
    expect(check(both)).toEqual([warn('rip-no-exchange', 'r1', 'rip.passive'), warn('rip-no-exchange', 'r2', 'rip.passive')]);
    expect(text(both)).toContain('R2 : Gi0/0 est passive ; aucune route ne sera échangée en RIP avec R1.');
    expect(text(({ r2 }) => { r2.rip!.passive = mute('Gi0/0'); }))
      .toBe("R2 : Gi0/0 est passive ; R2 n'enverra pas ses routes à R1 en RIP (il reçoit encore les siennes).");
    const unticked = ({ r2 }: Lab) => { r2.rip!.excluded = ['10.0.0.0']; r2.rip!.passive = mute('Gi0/0'); };
    expect(check(unticked)).toEqual([warn('rip-no-exchange', 'r2', 'rip.excluded')]);
    expect(text(unticked)).toBe('R2 : Gi0/0 a un réseau non annoncé (10.0.0.0) et est passive ; aucune route ne sera échangée en RIP avec R1.');
    // Aucun réseau annoncé : rip-no-network suffit.
    expect(check(({ r2 }) => { r2.rip!.excluded = ['10.0.0.0', '192.168.2.0']; })).toEqual([fail('rip-no-network', 'r2', 'rip.excluded')]);
  });

  it('rip-no-exchange : chaque sens par un lien suffit', () => {
    expect(check((l) => { secondLink(l); l.r2.rip!.passive = mute('Gi0/0'); })).toEqual([]);
    expect(check((l) => { secondLink(l); l.r2.rip!.passive = mute('Gi0/0'); l.r1.rip!.passive = mute('Gi0/2'); })).toEqual([]);
    // Un lien non annoncé, l'autre passif : seul le sens bloqué est signalé, une fois.
    const mixed = (l: Lab) => {
      secondLink(l);
      l.r1.interfaces[2].ip = '172.20.0.1/30';
      l.r2.interfaces[2].ip = '172.20.0.2/30';
      l.r1.rip!.excluded = ['172.20.0.0'];
      l.r2.rip!.passive = mute('Gi0/0');
    };
    expect(check(mixed)).toEqual([warn('rip-no-exchange', 'r2', 'rip.passive')]);
    expect(text(mixed)).toContain('R2 : Gi0/0 est passive ;');
  });

  it('rip-no-exchange : bouts reliés dans deux réseaux différents', () => {
    const apart = ({ r2 }: Lab) => { r2.interfaces[0].ip = '10.0.2.2/30'; };
    expect(check(apart)).toEqual([warn('rip-no-exchange', 'r1', 'interfaces[0].ip')]);
    expect(text(apart)).toBe('R1 : Gi0/0 (10.0.0.1/30) et Gi0/0 de R2 (10.0.2.2/30) ne sont pas dans le même réseau ; aucune route ne sera échangée en RIP avec R2.');
    // Masques différents : RIP passe si chaque adresse est dans le réseau de l'autre, sinon non.
    expect(check(({ r2 }) => { r2.interfaces[0].ip = '10.0.0.2/29'; })).toEqual([]);
    expect(check(({ r2 }) => { r2.interfaces[0].ip = '10.0.0.6/29'; })).toEqual([warn('rip-no-exchange', 'r1', 'interfaces[0].ip')]);
    // Port routé.
    expect(check((l) => { linkSwitch(l); l.r1.interfaces[2].ip = '172.16.0.2/29'; })).toEqual([oneSided]);
    expect(check((l) => { linkSwitch(l); l.r1.interfaces[2].ip = '172.16.9.2/30'; }))
      .toEqual([oneSided, warn('rip-no-exchange', 'r1', 'interfaces[2].ip')]);
    // Même équipement signalé, quel que soit le côté qui décrit le lien.
    const described = (by: 'r1' | 'r2') => check((l) => { apart(l); delete l[by === 'r1' ? 'r2' : 'r1'].interfaces[0].link; })
      .filter(([code]) => code === 'rip-no-exchange');
    expect(described('r1')).toEqual([warn('rip-no-exchange', 'r1', 'interfaces[0].ip')]);
    expect(described('r2')).toEqual(described('r1'));
    // Un autre lien échange, ou une seule moitié passe ailleurs.
    expect(check((l) => { secondLink(l); apart(l); })).toEqual([]);
    expect(check((l) => { secondLink(l); apart(l); l.r2.rip!.passive = mute('Gi0/2'); })).toEqual([warn('rip-no-exchange', 'r2', 'rip.passive')]);
    // Autre lien en bon état mais muet : une alerte par cause, chacune sur son champ.
    expect(check((l) => { secondLink(l); apart(l); l.r1.rip!.passive = mute('Gi0/2'); l.r2.rip!.passive = mute('Gi0/2'); })).toEqual([
      warn('rip-no-exchange', 'r1', 'interfaces[0].ip'), warn('rip-no-exchange', 'r1', 'rip.passive'), warn('rip-no-exchange', 'r2', 'rip.passive')]);
    // Aucun réseau annoncé : rip-no-network suffit.
    expect(check((l) => { apart(l); l.r2.rip!.excluded = ['10.0.0.0', '192.168.2.0']; })).toEqual([fail('rip-no-network', 'r2', 'rip.excluded')]);
  });

  it('rip-no-exchange : un seul bout accepte les mises à jour de l’autre', () => {
    const ignored = [warn('rip-no-exchange', 'r1', 'interfaces[0].ip')];
    const ips = (a: string, b: string) => ({ r1, r2 }: Lab) => { r1.interfaces[0].ip = a; r2.interfaces[0].ip = b; };
    const far = ips('10.0.0.1/30', '10.0.0.6/29');
    expect(text(far)).toBe("R1 : 10.0.0.6/29 (Gi0/0 de R2) n'est pas une adresse utilisable dans le réseau 10.0.0.0/30 de Gi0/0 ; R1 n'utilisera pas les routes envoyées par R2 en RIP. Vérifie l'adresse et le masque des deux côtés.");
    // La cause (masques) est signalée à part, en plus de la conséquence en RIP.
    const lab = ripProject();
    far(lab);
    expect(validateProject(lab.p).map((a) => a.code)).toEqual(['link-mask-mismatch', 'rip-no-exchange']);
    // Sens inverse : l'alerte reste sur le réseau le plus petit.
    expect(check(ips('10.0.0.6/29', '10.0.0.1/30'))).toEqual([warn('rip-no-exchange', 'r2', 'interfaces[0].ip')]);
    // Adresse de diffusion ou de réseau de l'autre bout.
    expect(check(ips('10.0.0.1/30', '10.0.0.3/29'))).toEqual(ignored);
    expect(check(ips('10.0.0.9/29', '10.0.0.8/28'))).toEqual(ignored);
    // Bout passif en plus : chaque cause est signalée, sans nier le sens qui passe.
    const wideMute = (l: Lab) => { far(l); l.r2.rip!.passive = mute('Gi0/0'); };
    expect(check(wideMute)).toEqual([...ignored, warn('rip-no-exchange', 'r2', 'rip.passive')]);
    expect(text(wideMute)).toContain("R2 : Gi0/0 est passive ; R2 n'enverra pas ses routes à R1 en RIP");
    const narrowMute = (l: Lab) => { far(l); l.r1.rip!.passive = mute('Gi0/0'); };
    expect(check(narrowMute)).toEqual([...ignored, warn('rip-no-exchange', 'r1', 'rip.passive')]);
    // Masques différents qui passent, une passive : un seul sens manque.
    expect(check((l) => { ips('10.0.0.1/30', '10.0.0.2/29')(l); l.r2.rip!.passive = mute('Gi0/0'); }))
      .toEqual([warn('rip-no-exchange', 'r2', 'rip.passive')]);
    // Réseau non annoncé, ou deux bouts passifs : rien ne passe, chaque cause est dite.
    expect(check((l) => { far(l); l.r2.rip!.excluded = ['10.0.0.0']; })).toEqual([...ignored, warn('rip-no-exchange', 'r2', 'rip.excluded')]);
    expect(check((l) => { far(l); l.r1.rip!.passive = mute('Gi0/0'); l.r2.rip!.passive = mute('Gi0/0'); }))
      .toEqual([...ignored, warn('rip-no-exchange', 'r1', 'rip.passive'), warn('rip-no-exchange', 'r2', 'rip.passive')]);
    // Deux liens à sens unique opposés : chaque sens passe.
    expect(check((l) => { far(l); secondLink(l); l.r1.interfaces[2].ip = '10.0.1.6/29'; l.r2.interfaces[2].ip = '10.0.1.1/30'; })).toEqual([]);
    // L'autre sens passe par un second lien.
    expect(check((l) => { far(l); secondLink(l); l.r1.rip!.passive = mute('Gi0/2'); })).toEqual([]);
  });

  describe('voisins par un switch (même réseau, aucun lien direct)', () => {
    /** R1 et R2 reliés à SW2 (2960) ; SVI d'administration de SW2 dans le même réseau. */
    function viaSwitch({ p, r1, r2 }: Lab): void {
      const sw2 = newSwitch('2960-24TT');
      sw2.id = 'sw2';
      sw2.hostname = 'SW2';
      p.vlans = [{ id: 50, name: 'Transit', network: '10.0.0.0/29' }];
      sw2.vlanIds = [50];
      sw2.access = [{ ports: 'Fa0/1-2', vlanId: 50 }];
      sw2.mgmt = { vlanId: 50, ip: '10.0.0.5/29', defaultGateway: '' };
      Object.assign(sw2.security, { enableSecret: 'a1', consolePassword: 'b1', vtyPassword: 'c1' });
      p.devices.push(sw2);
      [r1, r2].forEach((r, k) => {
        r.interfaces[0].ip = `10.0.0.${k + 1}/29`;
        r.interfaces[0].link = { deviceId: 'sw2', iface: `Fa0/${k + 1}` };
      });
    }
    const rip = (mutate: (l: Lab) => void) => check((l) => { viaSwitch(l); mutate(l); }).filter(([code]) => String(code).startsWith('rip-'));
    const messages = (mutate: (l: Lab) => void) => {
      const lab = ripProject();
      viaSwitch(lab);
      mutate(lab);
      return validateProject(lab.p).filter((a) => a.code.startsWith('rip-')).map((a) => a.message);
    };
    const open = (...ifaces: string[]) => ifaces.map((iface) => ({ iface, passive: false }));
    const noEx = (id: string) => warn('rip-no-exchange', id, 'rip.passive');
    const bothOpen = ({ r1, r2 }: Lab) => { r1.rip!.passive = open('Gi0/0'); r2.rip!.passive = open('Gi0/0'); };

    it('passives par défaut : une alerte par routeur, avec le conseil ; actives : rien', () => {
      expect(rip(() => {})).toEqual([noEx('r1'), noEx('r2')]);
      expect(messages(() => {})[0]).toBe('R1 : Gi0/0 est passive ; aucune route ne sera échangée en RIP avec R2. Décoche « passive » sur Gi0/0.');
      expect(rip(bothOpen)).toEqual([]);
      expect(rip(({ r1 }) => { r1.rip!.passive = open('Gi0/0'); })).toEqual([noEx('r2')]);
    });

    it('réseau décoché : pas de conseil « passive » seul, champ rip.excluded', () => {
      const unticked = (l: Lab) => { bothOpen(l); l.r2.rip!.excluded = ['10.0.0.0']; };
      expect(rip(unticked)).toEqual([warn('rip-no-exchange', 'r2', 'rip.excluded')]);
      expect(messages(unticked)[0]).not.toContain('Décoche');
    });

    it('rip-neighbor-off', () => {
      expect(rip(({ r2 }) => { delete r2.rip; })).toEqual([warn('rip-neighbor-off', 'r2', 'rip')]);
    });

    it('la paire échange par un autre lien, ou hors du même réseau : rien', () => {
      expect(rip(secondLink)).toEqual([]);
      expect(rip(({ r2 }) => { r2.interfaces[0].ip = '10.0.8.2/29'; })).toEqual([]);
      expect(rip(({ r2 }) => { r2.interfaces[0].nat = 'outside'; })).toEqual([warn('rip-outside', 'r2', 'rip.excluded')]);
      expect(rip(({ r2 }) => { r2.interfaces[0].ip = '10.0.0.1/29'; })).toEqual([]);
      // Deux réseaux partagés : l'un des deux suffit.
      expect(rip(({ r1, r2 }) => {
        r1.interfaces.push({ iface: 'Gi0/2', ip: '10.0.9.1/30', description: '' });
        r2.interfaces.push({ iface: 'Gi0/2', ip: '10.0.9.2/30', description: '' });
      })).toEqual([]);
    });

    it('masques différents : voisins si chaque adresse est dans le réseau de l’autre', () => {
      const masks = ({ r2 }: Lab) => { r2.interfaces[0].ip = '10.0.0.2/30'; };
      expect(rip(masks)).toEqual([noEx('r1'), noEx('r2')]);
      expect(rip((l) => { masks(l); bothOpen(l); })).toEqual([]);
      expect(rip((l) => { masks(l); delete l.r2.rip; })).toEqual([warn('rip-neighbor-off', 'r2', 'rip')]);
      // Lien direct muet, échange par le réseau partagé.
      expect(rip((l) => { masks(l); bothOpen(l); secondLink(l); l.r1.rip!.passive.push(...mute('Gi0/2')); l.r2.rip!.passive.push(...mute('Gi0/2')); })).toEqual([]);
    });

    it('lien direct en défaut, échange par le switch : rien', () => {
      expect(rip((l) => { bothOpen(l); secondLink(l); l.r2.rip!.passive.push(...mute('Gi0/2')); l.r1.rip!.passive.push(...mute('Gi0/2')); })).toEqual([]);
    });

    it('un bout déjà relié directement à un autre équipement n’est pas sur ce réseau partagé', () => {
      expect(rip((l) => {
        bothOpen(l);
        linkSwitch(l);
        l.r2.interfaces.push({ iface: 'Gi0/2', ip: '172.16.0.2/30', description: '' });
        delete l.r2.rip;
        l.r1.interfaces[0].ip = '10.0.5.1/30';
      })).toEqual([]);
    });

    it('trois routeurs : une alerte par équipement et par cause', () => {
      const third = (l: Lab) => {
        const r3 = router(l.p, 'r3', '192.168.3.1/24', '10.0.0.3/29');
        r3.interfaces[0].link = { deviceId: 'sw2', iface: 'Fa0/3' };
        r3.rip = newRipConfig(l.p, r3);
        return r3;
      };
      expect(rip(third)).toEqual([noEx('r1'), noEx('r2'), noEx('r3')]);
      expect(messages(third)[0]).toContain('avec R2 et R3.');
      expect(rip((l) => { third(l); l.r2.rip!.passive = open('Gi0/0'); })).toEqual([noEx('r1'), noEx('r3')]);
      expect(rip((l) => { delete third(l).rip; bothOpen(l); })).toEqual([warn('rip-neighbor-off', 'r3', 'rip')]);
      expect(messages((l) => { delete third(l).rip; bothOpen(l); })[0]).toContain('relié à R1 et R2, qui utilisent RIP');
    });

    it('SVI et ROAS d’un VLAN de transit ; SVI d’administration d’un 3560 : pas un voisin', () => {
      const transit = (l: Lab) => {
        l.p.vlans = [{ id: 60, name: 'T', network: '10.0.6.0/29', gateway: '10.0.6.1' }];
        l.sw.vlanIds = [60];
        l.sw.l3!.svis = [{ vlanId: 60, helperAddress: '' }];
        l.r1.interfaces[0] = { iface: 'Gi0/0', ip: '10.0.6.2/29', description: '' };
        l.r2.interfaces[0].ip = '10.0.7.2/29';
      };
      expect(rip(transit)).toEqual([warn('rip-no-exchange', 'dsw1', 'l3.rip.passive')]);
      expect(rip((l) => { transit(l); l.sw.l3!.rip!.passive = open('Vlan60'); })).toEqual([]);
      expect(rip((l) => {
        transit(l);
        l.sw.l3!.svis = [];
        l.r2.roas = { iface: 'Gi0/2', vlanIds: [60], helperAddress: '' };
      })).toEqual([noEx('r2')]);
      const mgmt = (l: Lab) => {
        transit(l);
        l.sw.l3!.svis = [];
        l.sw.mgmt = { vlanId: 60, ip: '10.0.6.3/29', defaultGateway: '' };
      };
      expect(rip(mgmt)).toEqual([]);
      expect(rip((l) => { mgmt(l); delete l.sw.l3!.rip; })).toEqual([]);
    });
  });

  it('rip-static-wins : même réseau et même préfixe seulement', () => {
    const route = (network: string) => ({ network, nextHop: '10.0.0.2' });
    expect(check(({ r1 }) => { r1.staticRoutes = [route('192.168.0.0/16'), route('192.168.2.0/24'), route('0.0.0.0/0')]; }))
      .toEqual([warn('rip-static-wins', 'r1', 'staticRoutes[1].network')]);
    expect(check(({ sw }) => { sw.l3!.staticRoutes = [route('192.168.1.0/24')]; })).toEqual([warn('rip-static-wins', 'dsw1', 'l3.staticRoutes[0].network')]);
    expect(text(({ r1 }) => { r1.staticRoutes = [route('192.168.2.0/24')]; })).toContain('distance administrative 1 contre 120');
    expect(check(({ r1, r2 }) => { r1.staticRoutes = [route('192.168.2.0/24')]; r2.rip!.excluded = ['192.168.2.0']; })).toEqual([]);
    // Route non écrite, réseau directement connecté, équipement sans RIP : la statique ne l'emporte sur rien.
    expect(check(({ r1 }) => { r1.staticRoutes = [{ network: '192.168.2.0/24', nextHop: '' }]; })
      .filter(([code]) => code === 'rip-static-wins')).toEqual([]);
    expect(check(({ r1 }) => { r1.staticRoutes = [route('10.0.0.0/30')]; })).toEqual([]);
    expect(check(({ sw }) => { sw.l3!.staticRoutes = [route('192.168.1.0/24')]; delete sw.l3!.rip; })).toEqual([]);
  });

  it('rip-default-missing : une statique 0.0.0.0/0 compte', () => {
    expect(check(({ r1 }) => { r1.rip!.defaultOriginate = true; })).toEqual([warn('rip-default-missing', 'r1', 'rip.defaultOriginate')]);
    expect(check(({ sw }) => { sw.l3!.rip!.defaultOriginate = true; })).toEqual([warn('rip-default-missing', 'dsw1', 'l3.rip.defaultOriginate')]);
    expect(check(({ r1 }) => { r1.rip!.defaultOriginate = true; r1.staticRoutes = [{ network: '0.0.0.0/0', nextHop: '10.0.0.2' }]; })).toEqual([]);
  });

  it('rip-outside : active, ou réseau du FAI annoncé ; réseau partagé et passive accepté', () => {
    const ticked = (l: Lab) => { outside(l, '203.0.113.2/30'); l.r1.rip!.excluded = []; };
    const active = (l: Lab) => { ticked(l); l.r1.rip!.passive = [{ iface: 'Gi0/2', passive: false }]; };
    expect(check(active)).toEqual([warn('rip-outside', 'r1', 'rip.excluded')]);
    expect(text(active)).toContain('RIP parlerait au FAI');
    expect(check(ticked)).toEqual([warn('rip-outside', 'r1', 'rip.excluded')]);
    expect(text(ticked)).toContain('le réseau du FAI serait annoncé aux voisins');
    expect(text(active)).toContain('Décoche le réseau 203.0.113.0');
    expect(check((l) => outside(l, '10.9.0.2/30'))).toEqual([]);
    const shared = (l: Lab) => { outside(l, '10.9.0.2/30'); l.r1.rip!.passive = [{ iface: 'Gi0/2', passive: false }]; };
    expect(check(shared)).toEqual([warn('rip-outside', 'r1', 'rip.passive')]);
    expect(text(shared)).toContain('Rends-la passive');
    expect(text(shared)).not.toContain('écoche');
  });

  it('choix périmés et adresses disparues : ni ligne ni alerte', () => {
    const { p, r1 } = ripProject();
    const before = ripLines(p, r1);
    r1.interfaces.pop();
    r1.rip!.passive = mute('Gi9/9');
    r1.rip!.excluded = ['zz', '192.168.1.0'];
    expect(validateProject(p)).toEqual([]);
    expect(ripLines(p, r1)).toEqual(before.filter((l) => l !== ' network 192.168.1.0'));
  });
});
