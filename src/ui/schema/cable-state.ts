import { formatIp, networkOf, parseCidr } from '../../addressing/ip';
import { createdVlans, parkVlan } from '../../generators/cisco-ios/switch';
import { deviceOf } from '../../model/memo';
import type { Project } from '../../model/types';
import { isBuiltinVlan } from '../../model/vlan';
import { endpoint } from '../../validation/rules/links';
import type { AlertCode } from '../../validation/types';
import { deviceName } from '../devices';
import { shownVlans, type End, type Wire } from './wires';

/** passes : ce qui passe sur le câble, '' si rien n'est sûr ; blocks : ce qui l'empêche. */
export type CableState = { passes: string; blocks: string[] };

const vlans = (ids: number[]): string => `VLAN ${ids.join(', ')}`;

/** État d'une liaison, d'après ce que la configuration écrit aux deux bouts. said : alertes déjà affichées à côté, à ne pas répéter. */
export function cableState(p: Project, w: Wire, said: AlertCode[] = []): CableState {
  const ends = [w.a, w.b].map((e) => ({ ...e, d: deviceOf(p, e.id)! }));
  const name = (e: (typeof ends)[number]) => deviceName(e.d);
  const at = (e: End & (typeof ends)[number]) => `${e.port} de ${name(e)}`;

  if (w.kind === 'partial') {
    const off = ends.filter((e) => e.port && e.mode === 'free');
    return { passes: '', blocks: off.map((e) => (e.d.kind === 'router' || parkVlan(e.d) !== null ? `${at(e)} est éteint` : `${at(e)} n’a aucun réglage`)) };
  }
  if (w.kind === 'routed') {
    const nets = ends.map((e) => parseCidr(e.ip));
    const [x, y] = nets.map((c) => c && `${formatIp(networkOf(c.ip, c.prefix))}/${c.prefix}`);
    // Adresses de deux réseaux différents, ou la même aux deux bouts : une alerte le dit déjà.
    return { passes: x && x === y && nets[0]!.ip !== nets[1]!.ip ? `réseau ${x}` : '', blocks: ends.filter((e) => !e.ip.trim()).map((e) => `${at(e)} n’a pas d’adresse IP`) };
  }
  if (w.kind === 'access') return { passes: w.vlans.length ? vlans(w.vlans) : '', blocks: [] };

  const [x, y] = ends.map((e) => ({ ...e, ...endpoint(e.d, e.port)! }));
  const natives = [x.native, y.native];
  const lacks = (e: typeof x, v: number) => e.d.kind === 'switch' && !isBuiltinVlan(v) && !createdVlans(p, e.d).includes(v) && !e.d.access.some((a) => a.vlanId === v);
  const blocks: string[] = [];
  const agreed = x.native === y.native;
  if (!agreed && !said.includes('link-native-mismatch')) blocks.push(`VLAN natif différent : ${x.native} sur ${name(x)}, ${y.native} sur ${name(y)}`);
  for (const [e, other] of [[x, y], [y, x]]) {
    const refused = other.written.filter((v) => !e.written.includes(v) && !natives.includes(v));
    if (refused.length && !said.includes('trunk-no-vlan') && !said.includes('link-roas-vlan-missing')) blocks.push(`${vlans(refused)} : non autorisé${refused.length > 1 ? 's' : ''} sur ${name(e)}`);
    const gone = w.vlans.filter((v) => lacks(e, v));
    if (gone.length && !said.includes('vlan-not-on-switch')) blocks.push(`${vlans(gone)} : absent${gone.length > 1 ? 's' : ''} de ${name(e)}`);
  }
  const ids = shownVlans({ ...w, vlans: w.vlans.filter((v) => !lacks(x, v) && !lacks(y, v) && (agreed || !natives.includes(v))) });
  return { passes: ids.length ? vlans(ids) : '', blocks };
}
