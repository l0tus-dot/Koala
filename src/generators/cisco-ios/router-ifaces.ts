import { fullIfaceName, modelPorts } from '../../catalog/ports';
import { isHostAddress, networkOf, overlaps, parseCidr, parseIp } from '../../addressing/ip';
import type { Project, RouterDevice, Vlan } from '../../model/types';
import { ofDevice, ofDeviceAndPlan } from '../../model/memo';
import { isVlanId } from '../../model/vlan';

/* Interfaces et adresses du routeur, partagées par router.ts, l3.ts et acl.ts sans import circulaire. */

/** Nom complet d'une interface valide (un seul port, présent dans le modèle connu) ; null sinon. */
export function validIface(d: { model: string }, iface: string): string | null {
  const ports = modelPorts(d.model, iface);
  return ports?.length === 1 ? fullIfaceName(ports[0]) : null;
}

/** Adresse IP d'une interface ou sous-interface, telle qu'elle serait écrite. */
export type Subnet = {
  ip: number; prefix: number; what: string;
  /**
   * Interface physique : son index ; sous-interface ROAS : son VLAN ;
   * SVI d'administration, SVI de routage : son VLAN ; port routé : son index.
   */
  source: { kind: 'iface'; index: number } | { kind: 'roas'; vlanId: number }
    | { kind: 'mgmt'; vlanId: number } | { kind: 'svi'; vlanId: number } | { kind: 'routed'; index: number };
};

/** Identifiants des sous-interfaces ROAS, VLAN natif en dernier. */
export const roasIds = ofDevice((r: RouterDevice): { ids: number[]; nativeVlan: number | undefined } => {
  const roas = r.roas;
  if (!roas) return { ids: [], nativeVlan: undefined };
  const nativeVlan = isVlanId(roas.nativeVlan) ? roas.nativeVlan : undefined;
  const tagged = [...new Set(roas.vlanIds)].filter((id) => isVlanId(id) && id !== nativeVlan);
  return { ids: nativeVlan === undefined ? tagged : [...tagged, nativeVlan], nativeVlan };
});

/** Adresse de la sous-interface ou de la SVI d'un VLAN : la passerelle du plan avec le préfixe du réseau, si c'est une adresse d'hôte. */
export function vlanGateway(vlan: Vlan | undefined): { ip: number; prefix: number } | null {
  const cidr = vlan ? parseCidr(vlan.network) : null;
  const gw = vlan?.gateway ? parseIp(vlan.gateway) : null;
  return cidr && gw !== null && isHostAddress(gw, cidr.prefix)
    ? { ip: gw, prefix: cidr.prefix }
    : null;
}

/** Nom écrit de l'interface physique n° `index` ; null si elle est inconnue du modèle ou déjà saisie plus haut (« Gi0/1 », « gi0/1 ») : écrite une seule fois. */
export function writtenIfaceName(r: RouterDevice, index: number): string | null {
  const name = validIface(r, r.interfaces[index].iface);
  return name && r.interfaces.findIndex((x) => validIface(r, x.iface) === name) === index ? name : null;
}

/**
 * Adresses candidates du routeur, dans l'ordre d'écriture (interfaces physiques puis sous-interfaces ROAS) :
 * seulement les interfaces connues du modèle et les adresses d'hôte valides.
 */
export const routerSubnets = ofDeviceAndPlan((project: Project, r: RouterDevice): Subnet[] => {
  const out: Subnet[] = [];
  r.interfaces.forEach((i, index) => {
    const cidr = writtenIfaceName(r, index) ? parseCidr(i.ip) : null;
    if (cidr && isHostAddress(cidr.ip, cidr.prefix)) {
      out.push({ ...cidr, what: `l'interface ${i.iface}`, source: { kind: 'iface', index } });
    }
  });
  if (r.roas && validIface(r, r.roas.iface)) {
    for (const id of roasIds(r).ids) {
      const gw = vlanGateway(project.vlans.find((v) => v.id === id));
      if (gw) out.push({ ...gw, what: `la sous-interface du VLAN ${id}`, source: { kind: 'roas', vlanId: id } });
    }
  }
  return out;
});

/** Pour chaque adresse candidate, la première adresse déjà écrite qu'elle chevauche (l'IOS la refuserait). */
export function subnetConflicts(subnets: Subnet[]): Map<Subnet, Subnet> {
  const kept: Subnet[] = [];
  const conflicts = new Map<Subnet, Subnet>();
  const net = (s: Subnet) => ({ network: networkOf(s.ip, s.prefix), prefix: s.prefix });
  for (const s of subnets) {
    const other = kept.find((k) => overlaps(net(k), net(s)));
    if (other) conflicts.set(s, other);
    else kept.push(s);
  }
  return conflicts;
}

/** Candidates sans chevauchement avec une précédente. */
export function withoutConflicts(subnets: Subnet[]): Subnet[] {
  const conflicts = subnetConflicts(subnets);
  return subnets.filter((s) => !conflicts.has(s));
}

/** Adresses réellement écrites : candidates sans chevauchement avec une précédente. */
export const writtenSubnets = ofDeviceAndPlan((project: Project, r: RouterDevice): Subnet[] => {
  return withoutConflicts(routerSubnets(project, r));
});

/** VLAN des sous-interfaces ROAS réellement générées (native toujours, les autres si leur adresse est écrite). */
export function generatedRoasIds(r: RouterDevice, written: Subnet[]): number[] {
  if (!r.roas || !validIface(r, r.roas.iface)) return [];
  const { ids, nativeVlan } = roasIds(r);
  return ids.filter((id) => id === nativeVlan || written.some((x) => x.source.kind === 'roas' && x.source.vlanId === id));
}

/** VLAN des sous-interfaces ROAS générées, VLAN natif en dernier. */
export function roasSubInterfaces(project: Project, r: RouterDevice): number[] {
  return generatedRoasIds(r, writtenSubnets(project, r));
}

/** Numéro d'ACL standard (celle du NAT comprise) : entier de 1 à 99. */
export const natAclValid = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= 99;

/** Port TCP/UDP utilisable (NAT statique, règle d'ACL) : entier de 1 à 65535. */
export const validPort = (p: unknown): p is number => typeof p === 'number' && Number.isInteger(p) && p >= 1 && p <= 65535;

/** Numéro de l'ACL que le NAT écrit réellement (PAT actif, numéro valide, au moins une source lisible) ; null sinon. */
export function natAclWritten(r: RouterDevice): number | null {
  const nat = r.nat;
  if (!nat?.pat || !natAclValid(nat.aclNumber)) return null;
  return nat.sources.some((src) => parseCidr(src) !== null) ? nat.aclNumber : null;
}
