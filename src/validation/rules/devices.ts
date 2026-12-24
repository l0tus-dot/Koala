import { formatIp, inNetwork, isHostAddress, parseCidr, parseIp } from '../../addressing/ip';
import { getModel } from '../../catalog/models';
import { modelPorts } from '../../catalog/ports';
import { REMARK_MAX, deviceAcls, ruleText } from '../../generators/cisco-ios/acl';
import { l3Active, routingSviVlans, switchL3 } from '../../generators/cisco-ios/l3';
import { createdVlans, isExtendedVlan, namedVlans, parkVlan } from '../../generators/cisco-ios/switch';
import { TEXT_MAX, toHostname, toIosText } from '../../generators/sanitize';
import type { Device, DhcpPool, Project } from '../../model/types';
import { isUsableVlanId, isVlanId } from '../../model/vlan';
import type { Alert } from '../types';
import { addressOwners, checkIp, enumerate, error, label, planIds, vlanNo, warning, writtenMgmtCidr } from '../util';
import type { Rule } from '../util';
import { aclName } from './acl';

/** Porteur de routes et de pools DHCP : routeur ou partie L3 d'un 3560. */
type L3Carrier = { staticRoutes: { network: string; nextHop: string }[]; defaultRoute: string; dhcp: DhcpPool[] };

function ipInvalid(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const d of p.devices) {
    const who = label(d);
    const check = (v: string | undefined, kind: 'ip' | 'cidr', field: string, what: string): void =>
      checkIp(out, who, d.id, v, kind, field, what);
    if (d.kind === 'switch') {
      if (d.mgmt) {
        check(d.mgmt.ip, 'cidr', 'mgmt.ip', "l'adresse d'administration");
        check(d.mgmt.defaultGateway, 'ip', 'mgmt.defaultGateway', "la passerelle par défaut d'administration");
      }
      const l3 = switchL3(d);
      if (!l3) continue;
      l3.svis.forEach((svi, i) => check(svi.helperAddress, 'ip', `l3.svis[${i}].helperAddress`, `l'adresse du serveur DHCP (helper) de la SVI du VLAN ${vlanNo(svi.vlanId)}`));
      l3.routedPorts.forEach((rp, i) => check(rp.ip, 'cidr', `l3.routedPorts[${i}].ip`, `l'adresse du port routé ${rp.iface}`));
      checkRoutesAndPools(check, l3, 'l3.');
      continue;
    }
    d.interfaces.forEach((itf, i) => check(itf.ip, 'cidr', `interfaces[${i}].ip`, `l'adresse de l'interface ${itf.iface}`));
    if (d.roas) check(d.roas.helperAddress, 'ip', 'roas.helperAddress', "l'adresse du serveur DHCP (helper)");
    checkRoutesAndPools(check, d, '');
  }
  return out;
}

type Check = (v: string | undefined, kind: 'ip' | 'cidr', field: string, what: string) => void;

/** Routes et pools DHCP d'un routeur ou d'un 3560 (champs préfixés par `base`). */
function checkRoutesAndPools(check: Check, r: L3Carrier, base: string): void {
  r.staticRoutes.forEach((route, i) => {
    check(route.network, 'cidr', `${base}staticRoutes[${i}].network`, `le réseau de la route statique ${i + 1}`);
    check(route.nextHop, 'ip', `${base}staticRoutes[${i}].nextHop`, `le prochain saut de la route statique ${i + 1}`);
  });
  check(r.defaultRoute, 'ip', `${base}defaultRoute`, 'la route par défaut');
  r.dhcp.forEach((pool, i) => {
    check(pool.dns, 'ip', `${base}dhcp[${i}].dns`, `le serveur DNS du pool VLAN ${vlanNo(pool.vlanId)}`);
    pool.excluded.forEach((e, j) => {
      check(e.from, 'ip', `${base}dhcp[${i}].excluded[${j}].from`, `le début de l'exclusion ${j + 1} du pool VLAN ${vlanNo(pool.vlanId)}`);
      check(e.to, 'ip', `${base}dhcp[${i}].excluded[${j}].to`, `la fin de l'exclusion ${j + 1} du pool VLAN ${vlanNo(pool.vlanId)}`);
    });
  });
}

/** Bannière, descriptions et remarques d'ACL écrites d'un équipement ; `max` : longueur écrite. */
function textsOf(d: Device): { text: string; where: string; field: string; max: number }[] {
  const descriptions = d.kind === 'switch'
    ? (switchL3(d)?.routedPorts ?? []).map((rp, i) => ({ text: rp.description, where: `la description du port routé ${rp.iface}`, field: `l3.routedPorts[${i}].description` }))
    : d.interfaces.map((itf, i) => ({ text: itf.description, where: `la description de ${itf.iface}`, field: `interfaces[${i}].description` }));
  const written = new Set(deviceAcls(d).map(({ acl }) => acl));
  const remarks = (d.acls ?? []).flatMap((a, i) => a.rules.flatMap((rule, k) => written.has(a) && ruleText(a, rule) !== null
    ? [{ text: rule.remark ?? '', where: `la remarque de la règle ${k + 1} de ${aclName(a)}`, field: `acls[${i}].rules[${k}].remark`, max: REMARK_MAX }]
    : []));
  return [...[{ text: d.motd, where: 'la bannière', field: 'motd' }, ...descriptions].map((t) => ({ ...t, max: TEXT_MAX })), ...remarks];
}

/** « ? » retiré de la bannière ou d'une description : il déclencherait l'aide de l'IOS. */
function textQuestionMark(p: Project): Alert[] {
  return p.devices.flatMap((d) => textsOf(d).filter((t) => t.text.includes('?')).map((t) => warning('text-question-mark',
    `${label(d)} : dans ${t.where}, le « ? » sera retiré : collé dans l'IOS, il afficherait l'aide au lieu du texte.`, d.id, t.field)));
}

/** Texte coupé à l'écriture. */
function textTooLong(p: Project): Alert[] {
  return p.devices.flatMap((d) => textsOf(d).filter((t) => toIosText(t.text).length > t.max).map((t) => warning('text-too-long',
    `${label(d)} : ${t.where} est trop longue (${toIosText(t.text).length} caractères) ; seuls les ${t.max} premiers seront écrits.`, d.id, t.field)));
}

function hostnameInvalid(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    if (!d.hostname.trim()) {
      return [warning('hostname-invalid', "Un équipement n'a pas de nom : la commande « hostname » sera omise.", d.id, 'hostname')];
    }
    const written = toHostname(d.hostname);
    if (written === d.hostname.trim()) return [];
    const rule = 'un hostname commence par une lettre et ne contient que lettres, chiffres et tirets (63 caractères max).';
    return written
      ? [warning('hostname-invalid', `${label(d)} : le nom sera écrit « ${written} » : ${rule}`, d.id, 'hostname')]
      : [error('hostname-invalid', `${label(d)} : le nom ne sera pas écrit (commande « hostname » omise) : ${rule}`, d.id, 'hostname')];
  });
}

/** Noms écrits identiques (l'IOS garde la casse, mais deux noms qui ne diffèrent que par elle se confondent). */
function hostnameDuplicate(p: Project): Alert[] {
  const groups = new Map<string, Device[]>();
  for (const d of p.devices) {
    const name = toHostname(d.hostname).toLowerCase();
    if (name) groups.set(name, [...(groups.get(name) ?? []), d]);
  }
  return [...groups.values()].filter((list) => list.length > 1).map((list) => warning('hostname-duplicate',
    `Plusieurs équipements portent le même nom « ${toHostname(list[1].hostname)} » : donne un nom différent à chacun pour les reconnaître.`, list[1].id, 'hostname'));
}

/** Interfaces d'un équipement, avec leur champ et le texte à afficher. */
type Slot = { spec: string; field: string; what: string; single: boolean };

function slotsOf(d: Device): Slot[] {
  if (d.kind === 'switch') {
    return [
      ...d.access.map((a, i): Slot => ({ spec: a.ports, field: `access[${i}].ports`, what: `les ports d'accès « ${a.ports} »`, single: false })),
      ...d.trunks.map((t, i): Slot => ({ spec: t.iface, field: `trunks[${i}].iface`, what: `l'interface trunk « ${t.iface} »`, single: true })),
    ];
  }
  return [
    ...d.interfaces.map((x, i): Slot => ({ spec: x.iface, field: `interfaces[${i}].iface`, what: `l'interface « ${x.iface} »`, single: true })),
    ...(d.roas ? [{ spec: d.roas.iface, field: 'roas.iface', what: `l'interface ROAS « ${d.roas.iface} »`, single: true }] : []),
  ];
}

function usablePorts(d: Device, s: Slot): readonly string[] | null {
  const ports = modelPorts(d.model, s.spec);
  return ports && (!s.single || ports.length === 1) ? ports : null;
}

const modelKnown = (d: Device): boolean => getModel(d.model)?.kind === d.kind;

function modelUnknown(p: Project): Alert[] {
  return p.devices.filter((d) => !modelKnown(d)).map((d) => error('model-unknown',
    `${label(d)} : le modèle ${d.model.trim() ? `« ${d.model} »` : 'vide ou illisible'} n'est pas un ${d.kind === 'switch' ? 'switch' : 'routeur'} connu de Koala, qui ne peut pas vérifier ses interfaces ; choisis un modèle dans la liste.`,
    d.id, 'model'));
}

function ifaceUnknown(p: Project): Alert[] {
  // Modèle inconnu : déjà signalé, ses interfaces ne veulent rien dire.
  return p.devices.filter(modelKnown).flatMap((d) => slotsOf(d)
    .filter((s) => !usablePorts(d, s))
    .map((s) => error('iface-unknown', `${label(d)} : ${s.what} n'existe pas sur ce modèle.`, d.id, s.field)));
}

function ifaceUsedTwice(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const d of p.devices) {
    const first = new Map<string, string>();
    const reported = new Set<string>();
    for (const s of slotsOf(d)) {
      for (const port of usablePorts(d, s) ?? []) {
        const before = first.get(port);
        if (before === undefined) first.set(port, s.what);
        else if (!reported.has(port)) {
          reported.add(port);
          out.push(error('iface-used-twice',
            `${label(d)} : l'interface ${port} est utilisée plusieurs fois${before === s.what ? '' : ` (${before} et ${s.what})`}.`, d.id, s.field));
        }
      }
    }
  }
  return out;
}

function vlanNotInPlan(p: Project): Alert[] {
  const plan = planIds(p);
  const out: Alert[] = [];
  for (const d of p.devices) {
    const who = label(d);
    const missing = (id: number, field: string, text: string): void => {
      // Le VLAN 1 existe toujours : il n'a pas besoin d'être au plan.
      if (isVlanId(id) && id !== 1 && !plan.has(id)) out.push(error('vlan-not-in-plan', `${who} : ${text} le VLAN ${id}, absent du plan d'adressage.`, d.id, field));
    };
    if (d.kind === 'switch') {
      d.access.forEach((a, i) => missing(a.vlanId, `access[${i}].vlanId`, `les ports « ${a.ports} » sont dans`));
      d.trunks.forEach((t, i) => {
        for (const id of new Set(t.allowedVlans)) missing(id, `trunks[${i}].allowedVlans`, `le trunk ${t.iface} autorise`);
      });
      if (d.mgmt) missing(d.mgmt.vlanId, 'mgmt.vlanId', "l'administration utilise");
      // Natif ou parking : créé quand même ; VLAN utilisé ci-dessus : déjà signalé.
      const created = createdVlans(p, d);
      const used = new Set([...d.access.map((a) => a.vlanId), ...d.trunks.flatMap((t) => t.allowedVlans), d.mgmt?.vlanId, ...(switchL3(d)?.svis ?? []).map((s) => s.vlanId)]);
      const lost = [...new Set(d.vlanIds)].filter((id) => isUsableVlanId(id) && id !== 1 && !plan.has(id) && !created.includes(id) && !used.has(id));
      if (lost.length) {
        out.push(warning('vlan-not-in-plan',
          `${who} : la liste des VLANs contient ${lost.length > 1 ? 'les VLAN' : 'le VLAN'} ${enumerate(lost.map(String))}, ${lost.length > 1 ? 'absents' : 'absent'} du plan d'adressage : ${lost.length > 1 ? 'ils ne seront pas créés' : 'il ne sera pas créé'}.`,
          d.id, 'vlanIds'));
      }
    } else if (d.roas) {
      for (const id of new Set(d.roas.vlanIds)) missing(id, 'roas.vlanIds', 'le ROAS dessert');
    }
  }
  return out;
}

function vlanNotOnSwitch(p: Project): Alert[] {
  const plan = planIds(p);
  const out: Alert[] = [];
  for (const d of p.devices) {
    if (d.kind !== 'switch') continue;
    const created = createdVlans(p, d);
    const missing = (id: number, field: string, text: string): void => {
      // Le VLAN 1 existe toujours sur un switch ; le parking crée aussi le sien.
      if (isVlanId(id) && id !== 1 && plan.has(id) && !d.vlanIds.includes(id) && !created.includes(id)) {
        out.push(error('vlan-not-on-switch', `${label(d)} : ${text} le VLAN ${id}, qui n'est pas créé sur ce switch.`, d.id, field, isUsableVlanId(id) ? {
          label: `Créer le VLAN ${id} sur ${label(d)}`,
          apply: (q) => {
            const s = q.devices.find((x) => x.id === d.id);
            if (s?.kind === 'switch' && !s.vlanIds.includes(id)) s.vlanIds.push(id);
          },
        } : undefined));
      }
    };
    d.access.forEach((a, i) => missing(a.vlanId, `access[${i}].vlanId`, `les ports « ${a.ports} » sont dans`));
    d.trunks.forEach((t, i) => {
      missing(t.nativeVlan, `trunks[${i}].nativeVlan`, `le trunk ${t.iface} a pour VLAN natif`);
      for (const id of new Set(t.allowedVlans)) missing(id, `trunks[${i}].allowedVlans`, `le trunk ${t.iface} autorise`);
    });
    if (d.mgmt) missing(d.mgmt.vlanId, 'mgmt.vlanId', "l'administration utilise");
  }
  return out;
}

/** Adresse d'administration hors du réseau (plan) de son VLAN, ou dedans mais avec un autre masque. */
function mgmtIpOutsideVlan(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const ip = d.kind === 'switch' ? writtenMgmtCidr(p, d) : null;
    const vlan = d.kind === 'switch' && d.mgmt ? p.vlans.find((v) => v.id === d.mgmt!.vlanId) : undefined;
    const net = vlan?.network.trim() ? parseCidr(vlan.network) : null;
    // Adresse refusée, donc non écrite : ip-not-host.
    if (!ip || !vlan || !net || !isHostAddress(ip.ip, ip.prefix)) return [];
    if (!inNetwork(ip.ip, net.ip, net.prefix)) return [warning('mgmt-ip-outside-vlan',
      `${label(d)} : l'adresse d'administration ${formatIp(ip.ip)} n'est pas dans le réseau du VLAN ${vlanNo(vlan.id)} (${vlan.network.trim()}).`, d.id, 'mgmt.ip')];
    // Avec le masque du plan, l'adresse peut devenir celle du réseau ou de diffusion : ne pas la conseiller.
    const advice = isHostAddress(ip.ip, net.prefix) ? ` : écris ${formatIp(ip.ip)}/${net.prefix}.`
      : net.prefix >= 1 && net.prefix <= 30 ? ` : avec /${net.prefix}, cette adresse est réservée, choisis-en une autre du VLAN.` : '.';
    return ip.prefix !== net.prefix
      ? [warning('mgmt-mask-mismatch',
        `${label(d)} : l'adresse d'administration ${formatIp(ip.ip)}/${ip.prefix} n'a pas le masque du VLAN ${vlanNo(vlan.id)} (${vlan.network.trim()})${advice}`, d.id, 'mgmt.ip')]
      : [];
  });
}

/** VLAN des ports inutilisés qui sert aussi à autre chose ; natif d'un trunk, il ne porte pas de poste : admis. */
function parkVlanUsed(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const id = d.kind === 'switch' ? parkVlan(d) : null;
    if (d.kind !== 'switch' || id === null) return [];
    const uses = [
      ...(d.access.some((a) => a.vlanId === id) ? ["ports d'accès"] : []),
      ...(d.mgmt?.vlanId === id ? ['administration'] : []),
      ...(p.vlans.some((v) => v.id === id && v.network.trim()) ? ['réseau au plan'] : []),
    ];
    return uses.length ? [warning('park-vlan-used',
      `${label(d)} : le VLAN ${id} des ports inutilisés sert aussi (${uses.join(', ')}) : choisis un VLAN réservé aux ports inutilisés, par exemple 999.`,
      d.id, 'parkUnused.vlanId')] : [];
  });
}

/** Noms de VLAN identiques sur un même switch, noms donnés par l'IOS compris ; entre VLAN du plan, une seule alerte pour tout le projet. */
function vlanNameDuplicate(p: Project): Alert[] {
  const out = new Map<string, Alert>();
  for (const d of p.devices) {
    if (d.kind !== 'switch') continue;
    const groups = new Map<string, ReturnType<typeof namedVlans>>();
    for (const v of namedVlans(p, d)) groups.set(v.name, [...(groups.get(v.name) ?? []), v]);
    for (const [name, list] of groups) {
      if (list.length < 2) continue;
      const ids = list.map((v) => v.id);
      // Au plus un nom « auto » par groupe, en tête : celui-là ne vient pas de l'utilisateur.
      const [auto, named] = list[0].source === 'auto' ? [list[0], ids.slice(1)] : [null, ids];
      const same = `les VLAN ${enumerate(ids.map(String))} ${auto ? 'auront' : 'seront écrits avec'} le même nom (« ${name} ») : l'IOS refuse deux VLAN du même nom sur un switch`;
      const text = auto
        ? `${same}, et donne lui-même ce nom au VLAN ${auto.id}. Donne un autre nom ${named.length > 1 ? 'aux' : 'au'} VLAN ${enumerate(named.map(String))}.`
        : `${same}. Donne un nom différent à chacun.`;
      const last = list[list.length - 1];
      const key = ids.join(',');
      if (last.source === 'plan') {
        out.set(key, warning('vlan-name-duplicate', text.replace('les', 'Les'), undefined, `vlans[${p.vlans.findIndex((v) => v.id === last.id)}].name`));
      } else {
        out.set(`${d.id}|${key}`, warning('vlan-name-duplicate', `${label(d)} : ${text}`, d.id, last.source === 'park' ? 'parkUnused.name' : 'trunks'));
      }
    }
  }
  return [...out.values()];
}

/** Administration sans adresse ; sur un VLAN de SVI de routage, rien n'est écrit (l3-svi-mgmt). */
function mgmtNoIp(p: Project): Alert[] {
  return p.devices.flatMap((d) => d.kind === 'switch' && d.mgmt && !d.mgmt.ip.trim() && isUsableVlanId(d.mgmt.vlanId) && !routingSviVlans(p, d).includes(d.mgmt.vlanId)
    ? [warning('mgmt-no-ip',
      `${label(d)} : l'administration n'a pas d'adresse : « interface vlan ${d.mgmt.vlanId} » sera écrite sans adresse, et ne permettra pas d'administrer le switch à distance.`, d.id, 'mgmt.ip')]
    : []);
}

/** VLAN étendus créés sur un switch : il passera en mode VTP transparent. */
function vlanExtended(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const ids = d.kind === 'switch' ? createdVlans(p, d).filter(isExtendedVlan) : [];
    return ids.length
      ? [warning('vlan-extended',
        `${label(d)} : ${ids.length > 1 ? 'les VLAN' : 'le VLAN'} ${ids.join(', ')} ${ids.length > 1 ? 'sont des VLAN étendus' : 'est un VLAN étendu'} (1006 à 4094) : le switch passera en mode VTP transparent (« vtp mode transparent »), indispensable pour les créer.`,
        d.id, 'vlanIds')]
      : [];
  });
}

function mgmtGatewayOutside(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const ip = d.kind === 'switch' ? writtenMgmtCidr(p, d) : null;
    // Routage actif : la passerelle d'administration est ignorée (l3-mgmt-gateway-ignored).
    const gw = d.kind === 'switch' && !l3Active(d) && d.mgmt?.defaultGateway.trim() ? parseIp(d.mgmt.defaultGateway) : null;
    if (!ip || gw === null) return [];
    if (inNetwork(gw, ip.ip, ip.prefix)) {
      // Dans le réseau, mais pas l'adresse d'un autre équipement : le switch n'aura aucun routeur vers lequel sortir.
      // Adresse aussi portée par un autre équipement : ip-duplicate le dit déjà.
      if (addressOwners(p).get(gw)?.some((o) => o !== d)) return [];
      const why = gw === ip.ip ? "c'est l'adresse du switch lui-même" : !isHostAddress(gw, ip.prefix) ? "c'est l'adresse du réseau ou de diffusion" : '';
      return why ? [error('mgmt-gateway-invalid',
        `${label(d)} : la passerelle par défaut ${formatIp(gw)} ne mène à aucun routeur (${why}). Mets l'adresse du routeur de ce VLAN.`, d.id, 'mgmt.defaultGateway')] : [];
    }
    // La bonne valeur est au plan : on la donne, si l'adresse est bien dans ce VLAN.
    const vlan = d.kind === 'switch' ? p.vlans.find((v) => v.id === d.mgmt!.vlanId) : undefined;
    const net = vlan ? parseCidr(vlan.network) : null;
    const right = vlan?.gateway ? parseIp(vlan.gateway) : null;
    const known = vlan && net && right !== null && right !== ip.ip && isHostAddress(right, net.prefix)
      && inNetwork(ip.ip, net.ip, net.prefix) && inNetwork(right, net.ip, net.prefix);
    if (known && gw === right) return [error('mgmt-gateway-outside',
      `${label(d)} : la passerelle par défaut ${formatIp(gw)} est bien celle du VLAN ${vlanNo(vlan.id)}, mais le masque /${ip.prefix} de l'adresse d'administration la met hors du réseau : il faut /${net.prefix}.`, d.id, 'mgmt.ip')];
    const hint = known ? ` La passerelle du VLAN ${vlanNo(vlan.id)} est ${formatIp(right)}.` : '';
    return [error('mgmt-gateway-outside',
      `${label(d)} : la passerelle par défaut ${formatIp(gw)} n'est pas dans le réseau de l'adresse d'administration.${hint}`, d.id, 'mgmt.defaultGateway')];
  });
}

/**
 * Numéros de VLAN inutilisables (vide, non entier, hors 1 à 4094) saisis sur les équipements ;
 * VLAN natif et parking : 1002 à 1005 (réservés) refusés aussi.
 */
function vlanIdInvalid(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const d of p.devices) {
    const check = (ids: (number | undefined)[], field: string, text: string, usable = false): void => {
      const i = ids.findIndex((id) => !(usable ? isUsableVlanId(id) : isVlanId(id)));
      if (i >= 0) {
        const bad = ids[i];
        const shown = typeof bad === 'number' && !Number.isNaN(bad) ? `« ${bad} »` : 'vide ou illisible';
        const range = usable ? 'entre 1 et 4094, hors 1002 à 1005 (réservés)' : 'entre 1 et 4094';
        out.push(error('vlan-id-invalid',
          `${label(d)} : ${text} a un numéro de VLAN ${shown} : il faut un entier ${range}.`, d.id, field));
      }
    };
    if (d.kind === 'switch') {
      check(d.vlanIds, 'vlanIds', 'la liste des VLANs du switch');
      d.access.forEach((a, i) => check([a.vlanId], `access[${i}].vlanId`, `les ports d'accès « ${a.ports} »`));
      d.trunks.forEach((t, i) => {
        check([t.nativeVlan], `trunks[${i}].nativeVlan`, `le VLAN natif du trunk ${t.iface}`, true);
        check(t.allowedVlans, `trunks[${i}].allowedVlans`, `la liste des VLANs autorisés du trunk ${t.iface}`);
      });
      if (d.parkUnused) check([d.parkUnused.vlanId], 'parkUnused.vlanId', 'le VLAN des ports inutilisés', true);
      if (d.mgmt) check([d.mgmt.vlanId], 'mgmt.vlanId', "le VLAN d'administration", true);
      const l3 = switchL3(d);
      l3?.svis.forEach((svi, i) => check([svi.vlanId], `l3.svis[${i}].vlanId`, `la SVI de routage ${i + 1}`));
      l3?.dhcp.forEach((pool, i) => check([pool.vlanId], `l3.dhcp[${i}].vlanId`, `le pool DHCP ${i + 1}`));
    } else {
      if (d.roas) {
        check(d.roas.vlanIds, 'roas.vlanIds', 'la liste des VLANs du ROAS');
        if (d.roas.nativeVlan !== undefined) check([d.roas.nativeVlan], 'roas.nativeVlan', 'le VLAN natif du ROAS', true);
      }
      d.dhcp.forEach((pool, i) => check([pool.vlanId], `dhcp[${i}].vlanId`, `le pool DHCP ${i + 1}`));
    }
  }
  return out;
}

export const deviceRules: Rule[] = [
  { name: 'ip-invalid (équipements)', run: ipInvalid, each: true },
  { name: 'hostname-invalid', run: hostnameInvalid, each: true },
  { name: 'hostname-duplicate', run: hostnameDuplicate },
  { name: 'text-question-mark', run: textQuestionMark, each: true },
  { name: 'model-unknown', run: modelUnknown, each: true },
  { name: 'text-too-long', run: textTooLong, each: true },
  { name: 'iface-unknown', run: ifaceUnknown, each: true },
  { name: 'iface-used-twice', run: ifaceUsedTwice, each: true },
  { name: 'vlan-id-invalid (équipements)', run: vlanIdInvalid, each: true },
  { name: 'vlan-not-in-plan', run: vlanNotInPlan, each: true },
  { name: 'vlan-not-on-switch', run: vlanNotOnSwitch, each: true },
  { name: 'mgmt-gateway-outside', run: mgmtGatewayOutside },
  { name: 'mgmt-ip-outside-vlan', run: mgmtIpOutsideVlan, each: true },
  { name: 'park-vlan-used', run: parkVlanUsed, each: true },
  { name: 'vlan-name-duplicate', run: vlanNameDuplicate },
  { name: 'mgmt-no-ip', run: mgmtNoIp, each: true },
  { name: 'vlan-extended', run: vlanExtended, each: true },
];
