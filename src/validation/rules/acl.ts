import { formatIp, networkOf, parseCidr } from '../../addressing/ip';
import { aclRef, aclShortRef, aclTargets, addrText, deviceAcls, inRange, ruleText, writtenAsExtended } from '../../generators/cisco-ios/acl';
import { natAclWritten, validPort } from '../../generators/cisco-ios/router-ifaces';
import { isLayer3 } from '../../catalog/models';
import type { Acl, AclAddr, AclBinding, Device, Project, RouterDevice } from '../../model/types';
import { shadowedBy, swallows } from '../acl-match';
import type { Alert } from '../types';
import { error, label, unknownPrivateNet, warning } from '../util';
import type { Rule } from '../util';

const aclsOf = (d: Device): Acl[] => d.acls ?? [];
const routerOf = (d: Device): RouterDevice | null => (d.kind === 'router' ? d : null);
/** Applications sur interface que le générateur lit : celles d'un routeur ou d'un switch de niveau 3 (ignorées sur un 2960). */
export const bindingsOf = (d: Device): AclBinding[] => (d.kind === 'router' || isLayer3(d.model) ? d.aclBindings ?? [] : []);

/** « l'ACL 10 », « l'ACL « ADMIN » », « l'ACL sans numéro » : l'ACL telle que l'élève l'a saisie (comme dans le formulaire). */
export function aclName(a: Acl): string {
  const ref = aclShortRef(a);
  return a.naming === 'named' && a.name.trim() ? `l'ACL « ${ref} »` : `l'ACL ${ref}`;
}

/** Règles que le générateur écrit réellement. */
const written = (a: Acl) => a.rules.filter((r) => ruleText(a, r) !== null);
/** Interface d'une application, entre guillemets si demandé ; vide (fichier abîmé) : dite non indiquée. */
const NO_IFACE = 'une interface non indiquée';
const ifaceText = (iface: string, quoted = false): string => (!iface.trim() ? NO_IFACE : quoted ? `« ${iface} »` : iface);
const bindingWhere = (iface: string, direction: string): string =>
  direction === '' ? ifaceText(iface) : `${ifaceText(iface)} en ${direction === 'out' ? 'sortie' : 'entrée'}`;
const indexOfAcl = (d: Device, a: Acl): number => aclsOf(d).indexOf(a);

/** Parcourt chaque ACL de chaque équipement. */
function eachAcl(p: Project, fn: (d: Device, a: Acl, i: number) => Alert[]): Alert[] {
  return p.devices.flatMap((d) => aclsOf(d).flatMap((a, i) => fn(d, a, i)));
}

function numberRange(p: Project): Alert[] {
  return eachAcl(p, (d, a, i) => {
    if (a.naming === 'named' || inRange(a, a.number)) return [];
    const range = a.type === 'extended' ? '100 à 199 (ACL étendue)' : a.type === 'standard' ? '1 à 99 (ACL standard)' : '1 à 199';
    return [error('acl-number-range',
      `${label(d)} : le numéro de ${aclName(a)} doit être un entier de ${range} ; l'ACL ne sera pas écrite.`, d.id, `acls[${i}].number`)];
  });
}

function typeInvalid(p: Project): Alert[] {
  return eachAcl(p, (d, a, i) => {
    if (a.type !== '') return [];
    // 2960 : numérotée 100 à 199, elle serait écrite comme une étendue, que ce switch n'écrit pas (comme acl-switch-extended).
    const l2Extended = d.kind === 'switch' && !isLayer3(d.model) && writtenAsExtended(a) && inRange(a, a.number);
    const end = l2Extended
      ? ` ; elle porte un numéro d'ACL étendue, que ce switch n'écrit pas : ni l'ACL ni son « access-class » ne seront écrits. Choisis « standard » et un numéro de 1 à 99 : les lignes VTY ne sont pas filtrées tant que l'ACL n'est pas écrite.`
      : `${deviceAcls(d).some((w) => w.acl === a) ? ', seulement un refus de tout' : ''}. Choisis son type.`;
    return [error('acl-type-invalid',
      `${label(d)} : le type de ${aclName(a)} est illisible (ni standard ni étendue) ; par sécurité, Koala n'écrit aucune de ses règles${end}`,
      d.id, `acls[${i}].type`)];
  });
}

function nameInvalid(p: Project): Alert[] {
  return eachAcl(p, (d, a, i) => {
    if (a.naming !== 'named' || aclRef(a) !== null) return [];
    return [error('acl-name-invalid',
      `${label(d)} : ${aclName(a)} n'a pas de nom utilisable (il doit commencer par une lettre une fois nettoyé) ; l'ACL ne sera pas écrite.`,
      d.id, `acls[${i}].name`)];
  });
}

function nameChanged(p: Project): Alert[] {
  return eachAcl(p, (d, a, i) => {
    const ref = a.naming === 'named' ? aclRef(a) : null;
    if (ref === null || ref === a.name) return [];
    return [warning('acl-name-changed',
      `${label(d)} : le nom « ${a.name} » sera écrit « ${ref} » (espaces, accents et caractères spéciaux ne sont pas acceptés par l'IOS).`,
      d.id, `acls[${i}].name`)];
  });
}

function duplicate(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const seen = new Map<string, Acl>();
    return deviceAcls(d).flatMap(({ acl, ref }) => {
      const first = seen.get(ref);
      if (first === undefined) { seen.set(ref, acl); return []; }
      // Un numéro se redéfinit ; un nom au type illisible s'écrit en standard.
      const why = acl.naming !== 'named' || (first.type || 'standard') === (acl.type || 'standard') ? 'la seconde écraserait la première' : "l'IOS refusera la seconde (même nom, type différent)";
      return [error('acl-duplicate',
        `${label(d)} : ${aclName(acl)} porte la même référence (${ref}) que ${aclName(first)} ; ${why}.`,
        d.id, `acls[${indexOfAcl(d, acl)}]`)];
    });
  });
}

function natConflict(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const r = routerOf(d);
    const nat = r ? natAclWritten(r) : null;
    if (!r || nat === null) return [];
    return aclsOf(r).flatMap((a, i) => a.naming !== 'named' && aclRef(a) !== null && a.number === nat
      ? [error('acl-nat-conflict',
        `${label(r)} : ${aclName(a)} a le même numéro que l'ACL du NAT (${nat}) ; l'ACL du NAT est écrite, celle-ci ne le sera pas. Change l'un des deux numéros.`,
        r.id, `acls[${i}].number`)] : []);
  });
}

type Use = { acl: Acl; where: string; field: string };

/** ACL écrites qui sont réellement appliquées : interfaces valides (routeur, switch de niveau 3) et lignes VTY. */
function appliedUses(p: Project, d: Device): Use[] {
  const writtenIds = new Set(deviceAcls(d).map(({ acl }) => acl.id));
  const uses: Use[] = [];
  const targets = new Set(aclTargets(p, d));
  bindingsOf(d).forEach((b, j) => {
    const acl = aclsOf(d).find((a) => a.id === b.aclId);
    if (acl && writtenIds.has(acl.id) && targets.has(b.iface) && (b.direction === 'in' || b.direction === 'out')) {
      uses.push({ acl, where: `l'interface ${bindingWhere(b.iface, b.direction)}`, field: `aclBindings[${j}]` });
    }
  });
  const vty = vtyAclOf(d);
  if (vty && writtenIds.has(vty.id)) uses.push({ acl: vty, where: 'les lignes VTY', field: 'vtyAcl' });
  return uses;
}

/** ACL des lignes VTY, si elle existe. */
function vtyAclOf(d: Device): Acl | undefined {
  return d.vtyAcl ? aclsOf(d).find((a) => a.id === d.vtyAcl) : undefined;
}

function empty(p: Project): Alert[] {
  return p.devices.flatMap((d) => appliedUses(p, d).filter((u) => u.acl.type !== '' && written(u.acl).length === 0).map((u) => error('acl-empty',
    `${label(d)} : ${aclName(u.acl)} est appliquée sur ${u.where} mais n'a aucune règle écrite : aucun effet, tout passe.`, d.id, u.field)));
}

/** Écrite, avec au moins une règle écrite, mais aucune n'est un permit. */
const onlyDeny = (d: Device, a: Acl): boolean => {
  if (!deviceAcls(d).some((w) => w.acl === a)) return false;
  const rules = written(a);
  return rules.length > 0 && !rules.some((r) => r.action === 'permit');
};

function noPermit(p: Project): Alert[] {
  // Appliquée seulement aux VTY : acl-vty-no-permit s'en charge ; appliquée nulle part : acl-unused.
  return p.devices.flatMap((d) => appliedUses(p, d)
    .filter((u) => u.field.startsWith('aclBindings') && onlyDeny(d, u.acl))
    .filter((u, i, all) => all.findIndex((o) => o.acl === u.acl) === i)
    .map((u) => warning('acl-no-permit',
      `${label(d)} : ${aclName(u.acl)} n'a aucune règle « permit » : tout sera bloqué (deny implicite).`, d.id, `acls[${indexOfAcl(d, u.acl)}]`)));
}

/** Adresses d'une règle que le générateur lit : la destination seulement pour une ACL étendue, aucune si le type est illisible. */
function addrsOf(a: Acl, k: number): { key: 'src' | 'dst'; text: string; addr: AclAddr }[] {
  if (a.type === '') return [];
  const rule = a.rules[k];
  const out: { key: 'src' | 'dst'; text: string; addr: AclAddr }[] = [{ key: 'src', text: 'source', addr: rule.src }];
  if (a.type === 'extended') out.push({ key: 'dst', text: 'destination', addr: rule.dst });
  return out;
}

/** Fin du message d'une règle retirée. */
const dropped = (action: string): string => `la règle ne sera pas écrite${action === 'deny'
  ? " ; sans ce « deny », le filtrage devient plus permissif : ce qu'il refusait peut passer." : '.'}`;

function addrInvalid(p: Project): Alert[] {
  return eachAcl(p, (d, a, i) => a.rules.flatMap((_, k) => addrsOf(a, k)
    .filter(({ addr }) => addrText(addr) === null)
    .map(({ key, text, addr }) => {
      const value = addr.kind === 'host' ? addr.ip : addr.kind === 'net' ? addr.cidr : '';
      const hint = addr.kind === 'net' ? ' (attendu : 192.168.10.0/24)' : '';
      return error('acl-addr-invalid',
        `${label(d)} : la règle ${k + 1} de ${aclName(a)} a une ${text} ${value.trim() ? `« ${value} » illisible` : 'vide ou illisible'}${hint} ; ${dropped(a.rules[k].action)}`,
        d.id, `acls[${i}].rules[${k}].${key}`);
    })));
}

function addrMisaligned(p: Project): Alert[] {
  return eachAcl(p, (d, a, i) => a.rules.flatMap((_, k) => addrsOf(a, k).flatMap(({ key, text, addr }) => {
    if (addr.kind !== 'net') return [];
    const c = parseCidr(addr.cidr);
    if (!c) return [];
    const net = networkOf(c.ip, c.prefix);
    if (net === c.ip) return [];
    return [warning('acl-addr-misaligned',
      `${label(d)} : la ${text} « ${addr.cidr} » de la règle ${k + 1} de ${aclName(a)} n'est pas une adresse réseau ; écris ${formatIp(net)}/${c.prefix}. Koala écrit le réseau corrigé.`,
      d.id, `acls[${i}].rules[${k}].${key}`)];
  })));
}

/** Blocs privés entiers (RFC 1918) : filtrage général, pas un réseau du projet. */
const PRIVATE_BLOCKS = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'];

/** Réseau privé d'une règle écrite qui ne correspond plus à aucun réseau ; en équipement seul, les autres réseaux sont inconnus. */
function netUnknown(p: Project): Alert[] {
  if (p.mode === 'single') return [];
  const unknown = unknownPrivateNet(p);
  return eachAcl(p, (d, a, i) => (deviceAcls(d).some((w) => w.acl === a) ? a.rules : []).flatMap((rule, k) => addrsOf(a, k).flatMap(({ key, text, addr }) => {
    const c = addr.kind === 'net' && ruleText(a, rule) !== null ? parseCidr(addr.cidr) : null;
    const shown = c && `${formatIp(networkOf(c.ip, c.prefix))}/${c.prefix}`;
    return c && shown && !PRIVATE_BLOCKS.includes(shown) && unknown(c.ip, c.prefix) ? [warning('acl-net-unknown',
      `${label(d)} : la ${text} ${shown} de la règle ${k + 1} de ${aclName(a)} ne correspond à aucun réseau connu du projet (plan, interfaces, routes statiques) ; vérifie qu'elle est encore juste.`,
      d.id, `acls[${i}].rules[${k}].${key}`)] : [];
  })));
}

function portInvalid(p: Project): Alert[] {
  return eachAcl(p, (d, a, i) => a.type !== 'extended' ? [] : a.rules.flatMap((r, k) => {
    if (r.port === null || r.port === undefined) return [];
    const tcpUdp = r.protocol === 'tcp' || r.protocol === 'udp';
    if (tcpUdp && validPort(r.port)) return [];
    const why = tcpUdp
      ? `le port ${r.port ? r.port : 'est vide ou illisible, il'} doit être un entier de 1 à 65535`
      : `un port n'existe qu'avec tcp ou udp, pas avec ${r.protocol}`;
    return [error('acl-port-invalid',
      `${label(d)} : la règle ${k + 1} de ${aclName(a)} est incohérente : ${why} ; ${dropped(r.action)}`, d.id, `acls[${i}].rules[${k}].port`)];
  }));
}

/** Règle d'une ACL écrite qui ne décidera jamais rien : une règle au-dessus d'elle vise déjà tout ce qu'elle vise. */
function ruleShadowed(p: Project): Alert[] {
  return eachAcl(p, (d, a, i) => (deviceAcls(d).some((w) => w.acl === a) ? a.rules : []).flatMap((r, k) => {
    const j = shadowedBy(a, k);
    if (j === null) return [];
    const [n, by] = [`la règle ${k + 1}`, `la règle ${j + 1}`];
    const end = swallows(a, r, a.rules[j]) ? `(${a.rules[j].action}) vise exactement le même trafic et décide avant elle. Supprime l'une des deux.`
      : `(${a.rules[j].action}) décide avant elle. Remonte ${n} au-dessus de ${by}.`;
    return [warning('acl-rule-shadowed', `${label(d)} : ${n} de ${aclName(a)} ${a.rules[j].action === r.action
      ? `est inutile : ${by}, au-dessus, couvre déjà tout ce qu'elle vise.`
      : `(${r.action}) ne s'appliquera jamais : ${by} ${end}`}`,
      d.id, `acls[${i}].rules[${k}]`)];
  }));
}

function bindingMissing(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const exists = (id: string) => aclsOf(d).some((a) => a.id === id);
    const out: Alert[] = [];
    bindingsOf(d).forEach((b, j) => {
      if (exists(b.aclId)) return;
      out.push(error('acl-binding-missing',
        // ACL vide : fichier abîmé, l'application n'a jamais désigné d'ACL.
        `${label(d)} : l'application sur ${bindingWhere(b.iface, b.direction)} ${b.aclId ? "désigne une ACL qui n'existe plus" : 'ne désigne aucune ACL'} ; aucune ligne « ip access-group » ne sera écrite.`,
        d.id, `aclBindings[${j}].aclId`));
    });
    if (d.vtyAcl && !exists(d.vtyAcl)) {
      out.push(error('acl-binding-missing',
        // Supprimer une ACL retire aussi vtyAcl : une ACL introuvable vient d'un fichier (supprimée ou illisible).
        `${label(d)} : les lignes VTY désignent une ACL introuvable ; aucune ligne « access-class » ne sera écrite. Choisis une ACL ou « aucune ».`, d.id, 'vtyAcl'));
    }
    return out;
  });
}

function ifaceUnknown(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const targets = new Set(aclTargets(p, d));
    const hint = d.kind === 'router' ? 'VLAN du ROAS sans passerelle valable ?' : 'SVI de routage ou port routé non écrit ?';
    return bindingsOf(d).flatMap((b, j) => targets.has(b.iface) ? [] : [error('acl-iface-unknown', b.iface.trim()
      ? `${label(d)} : une ACL est appliquée sur « ${b.iface} », une interface qui n'existe pas ou n'est pas générée (${hint}) ; la ligne ne sera pas écrite.`
      : `${label(d)} : une ACL est appliquée sur ${NO_IFACE} ; choisis l'interface. La ligne ne sera pas écrite.`,
      d.id, `aclBindings[${j}].iface`)]);
  });
}

function bindingDirection(p: Project): Alert[] {
  return p.devices.flatMap((d) => bindingsOf(d).flatMap((b, j) => b.direction === 'in' || b.direction === 'out' ? [] : [error('acl-binding-direction',
    `${label(d)} : l'application d'ACL sur ${ifaceText(b.iface, true)} n'a pas de sens lisible ; choisis in (entrée) ou out (sortie). La ligne « ip access-group » ne sera pas écrite.`,
    d.id, `aclBindings[${j}].direction`)]));
}

function bindingDuplicate(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const seen = new Map<string, number>();
    const writtenIds = new Set(deviceAcls(d).map(({ acl }) => acl.id));
    return bindingsOf(d).flatMap((b, j) => {
      if ((b.direction !== 'in' && b.direction !== 'out') || !writtenIds.has(b.aclId)) return [];
      const key = `${b.iface}|${b.direction}`;
      const first = seen.get(key);
      if (first === undefined) { seen.set(key, j); return []; }
      return [error('acl-binding-duplicate',
        `${label(d)} : deux ACL sont appliquées sur ${bindingWhere(b.iface, b.direction)} (applications ${first + 1} et ${j + 1}) ; l'IOS ne garde que la dernière.`,
        d.id, `aclBindings[${j}]`)];
    });
  });
}

function vtyExtended(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    // Sur un 2960, l'ACL étendue n'est pas écrite (acl-switch-extended) : deviceAcls l'écarte.
    const a = vtyAclOf(d);
    return a?.type === 'extended' && deviceAcls(d).some((w) => w.acl === a) ? [warning('acl-vty-extended',
      `${label(d)} : les lignes VTY utilisent ${aclName(a)}, une ACL étendue ; une ACL standard (source seulement) suffit et se lit mieux.`, d.id, 'vtyAcl')] : [];
  });
}

function vtyNoPermit(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const a = vtyAclOf(d);
    return a && onlyDeny(d, a) ? [warning('acl-vty-no-permit',
      `${label(d)} : ${aclName(a)}, appliquée aux lignes VTY, n'a aucune règle « permit » : plus personne ne pourra se connecter à distance.`, d.id, 'vtyAcl')] : [];
  });
}

/** ACL étendue sur un switch de niveau 2 (le 3560 les écrit). */
function switchExtended(p: Project): Alert[] {
  return p.devices.flatMap((d) => d.kind !== 'switch' || isLayer3(d.model) ? [] : aclsOf(d).flatMap((a, i) => a.type === 'extended'
    ? [error('acl-switch-extended',
      `${label(d)} : ${aclName(a)} est étendue ; le switch ne gère que les ACL standard pour les lignes VTY, elle ne sera pas écrite.`, d.id, `acls[${i}].type`)] : []));
}

function unused(p: Project): Alert[] {
  return p.devices.flatMap((d) => {
    const used = new Set<string>(bindingsOf(d).map((b) => b.aclId));
    if (d.vtyAcl) used.add(d.vtyAcl);
    return deviceAcls(d).filter(({ acl }) => !used.has(acl.id)).map(({ acl }) => warning('acl-unused',
      `${label(d)} : ${aclName(acl)} est définie mais appliquée nulle part ; elle n'a aucun effet.`, d.id, `acls[${indexOfAcl(d, acl)}]`));
  });
}

/** Applications sur interface d'un 2960 : le générateur les ignore (ni SVI de routage ni port routé). */
function bindingsIgnored(p: Project): Alert[] {
  return p.devices.flatMap((d) => d.kind === 'switch' && !isLayer3(d.model) && d.aclBindings?.length
    ? [warning('acl-bindings-ignored',
      `${label(d)} : les applications d'ACL sur interface sont ignorées : un switch de niveau 2 n'a ni SVI de routage ni port routé, seules les lignes VTY reçoivent une ACL.`,
      d.id, 'aclBindings')]
    : []);
}

export const aclRules: Rule[] = [
  { name: 'acl-number-range', run: numberRange, each: true },
  { name: 'acl-type-invalid', run: typeInvalid, each: true },
  { name: 'acl-name-invalid', run: nameInvalid, each: true },
  { name: 'acl-name-changed', run: nameChanged, each: true },
  { name: 'acl-duplicate', run: duplicate, each: true },
  { name: 'acl-nat-conflict', run: natConflict, each: true },
  { name: 'acl-empty', run: empty, each: true },
  { name: 'acl-no-permit', run: noPermit, each: true },
  { name: 'acl-addr-invalid', run: addrInvalid, each: true },
  { name: 'acl-addr-misaligned', run: addrMisaligned, each: true },
  { name: 'acl-net-unknown', run: netUnknown },
  { name: 'acl-port-invalid', run: portInvalid, each: true },
  { name: 'acl-rule-shadowed', run: ruleShadowed, each: true },
  { name: 'acl-binding-missing', run: bindingMissing, each: true },
  { name: 'acl-iface-unknown', run: ifaceUnknown, each: true },
  { name: 'acl-binding-direction', run: bindingDirection, each: true },
  { name: 'acl-binding-duplicate', run: bindingDuplicate, each: true },
  { name: 'acl-vty-extended', run: vtyExtended, each: true },
  { name: 'acl-vty-no-permit', run: vtyNoPermit, each: true },
  { name: 'acl-switch-extended', run: switchExtended, each: true },
  { name: 'acl-bindings-ignored', run: bindingsIgnored, each: true },
  { name: 'acl-unused', run: unused, each: true },
];
