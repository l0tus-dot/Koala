import { formatIp, inNetwork, isPrivateIp, networkOf, overlaps, parseCidr, parseIp } from '../../addressing/ip';
import { l3WrittenSubnets } from '../../generators/cisco-ios/l3';
import { natAclValid, natAclWritten, natOutsideIface, natSourceCandidates, staticLine, validPort, writtenSubnets } from '../../generators/cisco-ios/router';
import { hasDefaultRoute, ripActive } from '../../generators/cisco-ios/rip';
import type { NatConfig, Project, RouterDevice } from '../../model/types';
import type { Alert } from '../types';
import { enumerate, error, isPrivateNet, label, unknownPrivateNet, warning } from '../util';
import type { Rule } from '../util';

type Nat = { r: RouterDevice; nat: NatConfig };

/** Routeurs qui portent une configuration NAT. */
function natRouters(p: Project): Nat[] {
  return p.devices.flatMap((r) => r.kind === 'router' && r.nat ? [{ r, nat: r.nat }] : []);
}

/** Le NAT sert à quelque chose : PAT activé ou au moins un NAT statique. */
const used = (n: Nat): boolean => n.nat.pat || n.nat.statics.length > 0;

const outsideIndexes = (r: RouterDevice): number[] =>
  r.interfaces.flatMap((i, k) => i.nat === 'outside' ? [k] : []);

/** Une interface inside, ou des sous-interfaces ROAS inside dont au moins une reçoit une adresse (sinon « ip nat inside » n'est pas écrit). */
const hasInside = (p: Project, r: RouterDevice): boolean =>
  r.interfaces.some((i) => i.nat === 'inside')
  || (r.roas?.natInside === true && writtenSubnets(p, r).some((s) => s.source.kind === 'roas'));

/** Adresse de l'interface outside retenue par le générateur ; null si illisible. */
function outsideIp(r: RouterDevice): number | null {
  const outside = natOutsideIface(r);
  return outside ? parseCidr(outside.ip)?.ip ?? null : null;
}

function noOutside(p: Project): Alert[] {
  return natRouters(p).filter((n) => used(n) && outsideIndexes(n.r).length === 0).map(({ r }) => error('nat-no-outside',
    `${label(r)} : le NAT n'a pas d'interface « outside ». Choisis l'interface côté Internet dans le champ NAT des interfaces.`, r.id, 'nat'));
}

function manyOutside(p: Project): Alert[] {
  return natRouters(p).flatMap(({ r, nat }) => {
    const outs = outsideIndexes(r);
    return nat.pat && outs.length > 1 ? [error('nat-many-outside',
      `${label(r)} : le PAT ne peut utiliser qu'une interface « outside », or ${outs.length} sont marquées. Garde seulement celle qui porte le PAT.`,
      r.id, `interfaces[${outs[1]}].nat`)] : [];
  });
}

function noInside(p: Project): Alert[] {
  return natRouters(p).filter((n) => used(n) && !hasInside(p, n.r)).map(({ r }) => error('nat-no-inside',
    `${label(r)} : le NAT n'a pas d'interface « inside ». Marque l'interface (ou les sous-interfaces ROAS) côté réseau local.`, r.id, 'nat'));
}

function outsideNoIp(p: Project): Alert[] {
  return natRouters(p).filter(used).flatMap(({ r }) => outsideIndexes(r)
    .filter((k) => r.interfaces[k].ip.trim() === '')
    .map((k) => error('nat-outside-no-ip',
      `${label(r)} : l'interface outside ${r.interfaces[k].iface} n'a pas d'adresse IP ; le NAT ne peut pas fonctionner sans elle.`,
      r.id, `interfaces[${k}].ip`)));
}

function noSources(p: Project): Alert[] {
  return natRouters(p).filter((n) => n.nat.pat && n.nat.sources.length === 0).map(({ r }) => error('nat-no-sources',
    `${label(r)} : le PAT n'a aucun réseau source, donc aucune ACL ni ligne de NAT ne sera écrite. Ajoute au moins un réseau.`, r.id, 'nat.sources'));
}

function sources(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const { r, nat } of natRouters(p)) {
    if (!nat.pat) continue;
    nat.sources.forEach((src, i) => {
      const field = `nat.sources[${i}]`;
      const who = `${label(r)} : la source NAT ${i + 1}`;
      const c = parseCidr(src);
      if (!c) {
        out.push(error('nat-source-invalid', `${who} « ${src} » est illisible (attendu : 192.168.10.0/24).`, r.id, field));
        return;
      }
      const net = networkOf(c.ip, c.prefix);
      if (net !== c.ip) {
        out.push(warning('nat-source-misaligned',
          `${who} « ${src} » n'est pas une adresse réseau ; l'ACL utilisera ${formatIp(net)}/${c.prefix}.`, r.id, field));
      }
      if (!isPrivateNet(c.ip, c.prefix)) {
        out.push(warning('nat-source-public',
          `${who} (${formatIp(net)}/${c.prefix}) ${isPrivateIp(net) ? 'déborde des adresses privées' : "n'est pas une adresse privée"} (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16) ; on ne traduit normalement que des réseaux privés.`, r.id, field));
      }
    });
  }
  return out;
}

/** Source privée qui ne correspond plus à aucun réseau (plan renuméroté…) ; équipement seul en RIP : les réseaux appris sont inconnus. */
function sourceUnknown(p: Project): Alert[] {
  const unknown = unknownPrivateNet(p);
  return natRouters(p).filter(({ r, nat }) => nat.pat && !(p.mode === 'single' && ripActive(r))).flatMap(({ r, nat }) => nat.sources.flatMap((src, i) => {
    const c = parseCidr(src);
    return c && unknown(c.ip, c.prefix) ? [warning('nat-source-unknown',
      `${label(r)} : la source NAT ${i + 1} (${formatIp(networkOf(c.ip, c.prefix))}/${c.prefix}) ne correspond à aucun réseau connu du projet (plan, interfaces, routes statiques) ; vérifie qu'elle est encore juste.`,
      r.id, `nat.sources[${i}]`)] : [];
  }));
}

/** Réseaux inside privés de postes hors des sources du PAT ; un lien entre équipements (/30, réseau partagé avec un autre) n'est pas un réseau de postes. */
function insideNotTranslated(p: Project): Alert[] {
  return natRouters(p).flatMap(({ r, nat }) => {
    const srcs = nat.sources.map(parseCidr);
    // Source illisible, ACL non écrite, pas d'outside : déjà signalés.
    if (natAclWritten(r) === null || srcs.includes(null) || !natOutsideIface(r)) return [];
    const nets = writtenSubnets(p, r).filter((s) => {
      const inside = s.source.kind === 'iface' ? r.interfaces[s.source.index].nat === 'inside' : r.roas?.natInside === true;
      return inside && s.prefix < 30 && isPrivateNet(s.ip, s.prefix) && !srcs.some((c) => c && overlaps({ network: c.ip, prefix: c.prefix }, { network: s.ip, prefix: s.prefix }))
        && !p.devices.some((d) => d !== r && l3WrittenSubnets(p, d).some((o) => o.source.kind !== 'mgmt' && inNetwork(o.ip, s.ip, s.prefix)));
    });
    if (nets.length === 0) return [];
    const many = nets.length > 1;
    return [warning('nat-inside-not-translated',
      `${label(r)} : ${enumerate(nets.map((s) => `${formatIp(networkOf(s.ip, s.prefix))}/${s.prefix} (${s.what})`))} ${many ? 'sont côté inside mais absents' : 'est côté inside mais absent'} des sources du PAT : ${many ? 'leurs' : 'ses'} postes ne sortiront pas vers Internet. Coche-${many ? 'les' : 'le'} dans les réseaux à traduire.`,
      r.id, 'nat.sources')];
  });
}

function aclNumber(p: Project): Alert[] {
  return natRouters(p).filter(({ nat }) => nat.pat && !natAclValid(nat.aclNumber))
    .map(({ r, nat }) => error('nat-acl-number',
      `${label(r)} : le numéro d'ACL du NAT (${Number.isFinite(nat.aclNumber) ? nat.aclNumber : 'vide'}) doit être un entier de 1 à 99 (ACL standard) ; l'ACL ne sera pas écrite.`, r.id, 'nat.aclNumber'));
}

function staticPorts(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const { r, nat } of natRouters(p)) {
    nat.statics.forEach((s, i) => {
      const who = `${label(r)} : le NAT statique ${i + 1}`;
      let why: string | null = null;
      if (s.protocol !== 'ip' && s.protocol !== 'tcp' && s.protocol !== 'udp') {
        why = 'protocole inconnu (attendu : ip, tcp ou udp)';
      } else if (s.protocol === 'tcp' || s.protocol === 'udp') {
        if (s.localPort === null || s.publicPort === null) {
          why = `en ${s.protocol.toUpperCase()}, il faut le port local et le port public (${s.localPort === null && s.publicPort === null ? "aucun n'est" : 'un seul est'} renseigné)`;
        } else if (!validPort(s.localPort) || !validPort(s.publicPort)) {
          why = 'les ports doivent être des entiers de 1 à 65535';
        }
      }
      if (why) out.push(error('nat-static-ports', `${who} est incohérent : ${why}. La ligne ne sera pas écrite.`, r.id, `nat.statics[${i}]`));
    });
  }
  return out;
}

function staticIps(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const { r, nat } of natRouters(p)) {
    nat.statics.forEach((s, i) => {
      const who = `${label(r)} : le NAT statique ${i + 1}`;
      if (parseIp(s.localIp) === null) {
        out.push(error('nat-static-ip', `${who} a une IP locale « ${s.localIp} » illisible.`, r.id, `nat.statics[${i}].localIp`));
      }
      if (parseIp(s.publicIp) === null) {
        out.push(error('nat-static-ip', `${who} a une IP publique « ${s.publicIp} » illisible.`, r.id, `nat.statics[${i}].publicIp`));
      }
    });
  }
  return out;
}

function staticLocalUnknown(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const { r, nat } of natRouters(p)) {
    const nets = natSourceCandidates(p, r).flatMap((c) => parseCidr(c) ?? []);
    nat.statics.forEach((s, i) => {
      const ip = parseIp(s.localIp);
      if (ip === null || nets.some((n) => inNetwork(ip, n.ip, n.prefix))) return;
      out.push(warning('nat-static-local-unknown',
        `${label(r)} : l'IP locale ${s.localIp} du NAT statique ${i + 1} n'est dans aucun réseau connu (interfaces inside, VLAN du plan) ; vérifie-la.`,
        r.id, `nat.statics[${i}].localIp`));
    });
  }
  return out;
}

function staticStealsPat(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const { r, nat } of natRouters(p)) {
    const own = nat.pat ? outsideIp(r) : null;
    if (own === null) continue;
    nat.statics.forEach((s, i) => {
      if (s.protocol === 'ip' && parseIp(s.publicIp) === own) {
        out.push(error('nat-static-steals-pat',
          `${label(r)} : le NAT statique ${i + 1} (ip) utilise ${s.publicIp}, l'adresse de l'interface outside : il capterait tout le trafic du PAT. Utilise une autre adresse publique, ou un NAT statique tcp/udp avec ports.`,
          r.id, `nat.statics[${i}].publicIp`));
      }
    });
  }
  return out;
}

function noDefaultRoute(p: Project): Alert[] {
  // Une saisie non vide mais illisible est déjà signalée par ip-invalid.
  return natRouters(p).filter(({ r, nat }) => nat.pat && !r.defaultRoute.trim() && !hasDefaultRoute(r, p)).map(({ r }) => warning('nat-no-default-route',
    `${label(r)} : le PAT n'a pas de route par défaut ; le trafic traduit ne saura pas sortir vers Internet.`, r.id, 'defaultRoute'));
}

function staticDuplicate(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const { r, nat } of natRouters(p)) {
    const seen = new Map<string, number>();
    nat.statics.forEach((s, i) => {
      const ip = parseIp(s.publicIp);
      if (ip === null || staticLine(s) === null) return;
      const port = s.protocol === 'ip' ? '' : String(s.publicPort);
      const key = `${s.protocol}|${ip}|${port}`;
      const first = seen.get(key);
      if (first === undefined) { seen.set(key, i); return; }
      out.push(error('nat-static-duplicate',
        `${label(r)} : le NAT statique ${i + 1} reprend la même adresse publique (${s.publicIp}${port ? `:${port}` : ''}, ${s.protocol}) que le ${first + 1}.`,
        r.id, `nat.statics[${i}]`));
    });
  }
  return out;
}

/** Deux statiques sur la même IP locale : l'IOS refuse la seconde (« similar static entry already exists »). */
function staticLocalDuplicate(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const { r, nat } of natRouters(p)) {
    // Seules les statiques écrites sont comparées.
    const keys = nat.statics.map((s) => {
      const ip = parseIp(s.localIp);
      if (ip === null || staticLine(s) === null) return null;
      return { ip, protocol: s.protocol, port: s.protocol === 'ip' ? null : s.localPort };
    });
    keys.forEach((k, i) => {
      if (!k) return;
      const first = keys.findIndex((o, j) => j < i && o !== null && o.ip === k.ip
        && (o.protocol === 'ip' || k.protocol === 'ip' || (o.protocol === k.protocol && o.port === k.port)));
      if (first < 0) return;
      const s = nat.statics[i];
      out.push(error('nat-static-local-duplicate',
        `${label(r)} : le NAT statique ${i + 1} reprend la même adresse locale (${s.localIp}${k.port === null ? '' : `:${k.port}`}, ${s.protocol}) que le ${first + 1} ; l'IOS le refuserait (« similar static entry already exists »).`,
        r.id, `nat.statics[${i}].localIp`));
    });
  }
  return out;
}

/** Rôles inside/outside posés alors que le NAT est désactivé ou ne traduit rien. */
function rolesWithoutNat(p: Project): Alert[] {
  return p.devices.flatMap((r) => {
    if (r.kind !== 'router' || !(r.interfaces.some((i) => i.nat) || r.roas?.natInside === true)) return [];
    if (r.nat && used({ r, nat: r.nat })) return [];
    const why = r.nat ? 'ne traduit rien' : "n'est pas activé";
    return [warning('nat-roles-without-nat',
      `${label(r)} : des interfaces ont un rôle NAT, mais le NAT ${why} : les lignes « ip nat inside/outside » seront écrites sans traduction.`,
      r.id, 'nat')];
  });
}

function empty(p: Project): Alert[] {
  return natRouters(p).filter((n) => !used(n)).map(({ r }) => warning('nat-empty',
    `${label(r)} : NAT activé sans PAT ni NAT statique : rien ne sera traduit.`, r.id, 'nat'));
}

export const natRules: Rule[] = [
  { name: 'nat-roles-without-nat', run: rolesWithoutNat, each: true },
  { name: 'nat-empty', run: empty, each: true },
  { name: 'nat-no-outside', run: noOutside, each: true },
  { name: 'nat-many-outside', run: manyOutside, each: true },
  { name: 'nat-no-inside', run: noInside, each: true },
  { name: 'nat-outside-no-ip', run: outsideNoIp, each: true },
  { name: 'nat-no-sources', run: noSources, each: true },
  { name: 'nat-sources', run: sources, each: true },
  { name: 'nat-source-unknown', run: sourceUnknown },
  { name: 'nat-inside-not-translated', run: insideNotTranslated },
  { name: 'nat-acl-number', run: aclNumber, each: true },
  { name: 'nat-static-ports', run: staticPorts, each: true },
  { name: 'nat-static-ip', run: staticIps, each: true },
  { name: 'nat-static-local-unknown', run: staticLocalUnknown, each: true },
  { name: 'nat-static-steals-pat', run: staticStealsPat, each: true },
  { name: 'nat-no-default-route', run: noDefaultRoute, each: true },
  { name: 'nat-static-duplicate', run: staticDuplicate, each: true },
  { name: 'nat-static-local-duplicate', run: staticLocalDuplicate, each: true },
];
