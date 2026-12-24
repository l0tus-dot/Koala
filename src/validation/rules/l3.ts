import { formatIp, parseCidr, parseIp } from '../../addressing/ip';
import { isLayer3 } from '../../catalog/models';
import { modelPorts } from '../../catalog/ports';
import { l3Active, routeLines, routedPortSet, routedPorts, routingSviVlans, switchL3, writtenSvis } from '../../generators/cisco-ios/l3';
import { configuredTrunks, writtenAllowed } from '../../generators/cisco-ios/switch';
import { hasDefaultRoute, ripActive } from '../../generators/cisco-ios/rip';
import { validIface } from '../../generators/cisco-ios/router-ifaces';
import type { Project, SwitchDevice, SwitchL3 } from '../../model/types';
import { isVlanId } from '../../model/vlan';
import type { Alert } from '../types';
import { error, label, mgmtCidr, warning, writtenMgmtCidr } from '../util';
import type { Rule } from '../util';

/** Switchs dont la partie L3 est en vigueur (modèle de niveau 3 avec un `l3`). */
function l3Switches(p: Project): { sw: SwitchDevice; l3: SwitchL3 }[] {
  return p.devices.flatMap((d) => {
    const l3 = d.kind === 'switch' ? switchL3(d) : null;
    return d.kind === 'switch' && l3 ? [{ sw: d, l3 }] : [];
  });
}

function ignored(p: Project): Alert[] {
  return p.devices.flatMap((d) => d.kind === 'switch' && d.l3 && !isLayer3(d.model)
    ? [warning('l3-ignored',
      `${label(d)} : ce modèle est un switch de niveau 2 ; la configuration de niveau 3 (routage IP, SVI de routage, ports routés, routes, RIP, DHCP) est ignorée. Choisis un switch de niveau 3 ou retire-la.`,
      d.id, 'l3')]
    : []);
}

/** SVI de routage non écrites : VLAN absent du switch, doublon, ou VLAN sans passerelle lisible au plan. */
function svis(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const { sw, l3 } of l3Switches(p)) {
    const candidates = routingSviVlans(p, sw);
    const seen = new Set<number>();
    l3.svis.forEach((svi, i) => {
      const id = svi.vlanId;
      const field = `l3.svis[${i}].vlanId`;
      // Un numéro inutilisable est signalé par vlan-id-invalid.
      if (!isVlanId(id)) return;
      if (seen.has(id)) {
        out.push(error('l3-svi-duplicate', `${label(sw)} : la SVI de routage du VLAN ${id} est saisie deux fois ; seule la première est écrite.`, sw.id, field));
        return;
      }
      seen.add(id);
      if (!sw.vlanIds.includes(id)) {
        out.push(error('l3-svi-not-created',
          `${label(sw)} : la SVI de routage du VLAN ${id} vise un VLAN qui n'est pas créé sur ce switch ; elle ne sera pas écrite.`, sw.id, field));
      } else if (!candidates.includes(id)) {
        const why = p.vlans.some((v) => v.id === id) ? "n'a pas de passerelle utilisable dans le plan d'adressage" : "est absent du plan d'adressage";
        out.push(error('l3-svi-no-gateway',
          `${label(sw)} : le VLAN ${id} ${why} ; sa SVI de routage (dont l'adresse est la passerelle du VLAN) ne sera pas écrite.`, sw.id, field));
      }
    });
  }
  return out;
}

function sviMgmt(p: Project): Alert[] {
  return l3Switches(p).flatMap(({ sw }) => {
    const id = sw.mgmt?.vlanId;
    if (id === undefined || !routingSviVlans(p, sw).includes(id)) return [];
    const ip = mgmtCidr(sw);
    const admin = `l'adresse d'administration${ip ? ` ${formatIp(ip.ip)}` : ''} n'est pas écrite`;
    const gw = p.vlans.find((v) => v.id === id)?.gateway?.trim() ?? '';
    const instead = writtenSvis(p, sw).includes(id)
      ? `le VLAN ${id} reçoit la SVI de routage (passerelle ${gw}) à la place, qui sert aussi à l'administration.`
      : `la SVI de routage du VLAN ${id} n'est pas écrite non plus (chevauchement) : le VLAN ${id} n'a aucune adresse sur ce switch.`;
    return [error('l3-svi-mgmt',
      `${label(sw)} : le VLAN ${id} porte à la fois la SVI d'administration et une SVI de routage ; ${admin}, ${instead}`, sw.id, 'mgmt.vlanId')];
  });
}

/** Ports routés non écrits (inconnus, en double) ou retirés des ports d'accès et des trunks. */
function ports(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const { sw, l3 } of l3Switches(p)) {
    const written = routedPorts(sw);
    l3.routedPorts.forEach((rp, i) => {
      const field = `l3.routedPorts[${i}].iface`;
      if (!validIface(sw, rp.iface)) {
        out.push(error('l3-port-unknown', `${label(sw)} : le port routé « ${rp.iface} » n'existe pas sur ce modèle ; il ne sera pas écrit.`, sw.id, field));
      } else if (!written.some((w) => w.index === i)) {
        out.push(error('iface-used-twice', `${label(sw)} : le port routé ${rp.iface} est saisi deux fois ; seul le premier est écrit.`, sw.id, field));
      }
    });
    for (const { rp, index, port } of written) {
      const uses = [
        ...sw.access.flatMap((a) => modelPorts(sw.model, a.ports)?.includes(port) ? [`en accès (ports « ${a.ports} »)`] : []),
        ...sw.trunks.flatMap((t) => modelPorts(sw.model, t.iface)?.includes(port) ? ['en trunk'] : []),
      ];
      if (uses.length) {
        out.push(error('l3-port-conflict',
          `${label(sw)} : ${rp.iface} est à la fois port routé et ${uses.join(' et ')} ; il ne sera écrit qu'en port routé (no switchport).`,
          sw.id, `l3.routedPorts[${index}].iface`));
      }
    }
  }
  return out;
}

function routingOff(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const { sw, l3 } of l3Switches(p)) {
    if (l3.ipRouting) continue;
    if (routeLines(l3).length) {
      out.push(error('l3-routing-off',
        `${label(sw)} : le routage IP (ip routing) est décoché alors que des routes sont saisies : sans routage IP ces routes n'auraient aucun effet ; Koala ne les écrit pas.`,
        sw.id, 'l3.ipRouting'));
    }
    const written = writtenSvis(p, sw);
    // Un port routé sans adresse lisible n'a aucun réseau à router.
    const shown = [
      ...(written.length ? ['les SVI de routage écrites'] : []),
      ...(routedPorts(sw).some(({ rp }) => parseCidr(rp.ip)) ? ['les ports routés écrits'] : []),
    ];
    if (shown.length) {
      out.push(warning('l3-routing-off-svis',
        `${label(sw)} : le routage IP (ip routing) est décoché : ${shown.join(' et ')} ont une adresse, mais leurs réseaux (les VLANs compris) ne seront pas routés entre eux.`,
        sw.id, 'l3.ipRouting'));
    }
    for (const id of written) {
      const i = l3.svis.findIndex((x) => x.vlanId === id);
      if (parseIp(l3.svis[i].helperAddress) === null) continue;
      out.push(warning('l3-helper-routing-off',
        `${label(sw)} : la SVI du VLAN ${id} a une adresse de relais DHCP (ip helper-address), mais le routage IP est décoché : le relais DHCP demande le routage IP.`,
        sw.id, `l3.svis[${i}].helperAddress`));
    }
  }
  return out;
}

function mgmtGatewayIgnored(p: Project): Alert[] {
  return l3Switches(p).flatMap(({ sw }) => {
    const gw = sw.mgmt ? parseIp(sw.mgmt.defaultGateway) : null;
    if (!l3Active(sw) || gw === null) return [];
    // RIP actif : la route par défaut peut être apprise d'un voisin.
    const noRoute = !hasDefaultRoute(sw, p) && !ripActive(sw)
      ? " Or aucune route par défaut valide n'est saisie : le switch ne joindra pas les réseaux distants."
      : '';
    return [warning('l3-mgmt-gateway-ignored',
      `${label(sw)} : la passerelle par défaut d'administration ${formatIp(gw)} est ignorée : le routage IP est actif, c'est la route par défaut qui compte.${noRoute}`,
      sw.id, 'mgmt.defaultGateway')];
  });
}

/** SVI de routage écrite sans port actif dans son VLAN (accès ou trunk qui l'autorise) : elle reste down, le VLAN n'est pas routé. */
/** Le VLAN passe par un port du switch (accès non routé, ou trunk qui l'autorise) : sa SVI peut monter. */
function carried(sw: SwitchDevice, id: number): boolean {
  const routed = routedPortSet(sw);
  return sw.access.some((a) => a.vlanId === id && (modelPorts(sw.model, a.ports) ?? []).some((port) => !routed.has(port)))
    || configuredTrunks(sw).some(({ trunk }) => writtenAllowed(trunk).includes(id));
}

function sviDown(p: Project): Alert[] {
  return l3Switches(p).flatMap(({ sw, l3 }) => {
    return writtenSvis(p, sw).filter((id) => !carried(sw, id)).map((id) => warning('l3-svi-down',
      `${label(sw)} : la SVI du VLAN ${id} restera down : aucun port d'accès de ce switch n'est dans le VLAN ${id}, et aucun trunk ne l'autorise. Affecte-lui un port, ou autorise-le sur un trunk.`,
      sw.id, `l3.svis[${l3.svis.findIndex((s) => s.vlanId === id)}].vlanId`));
  });
}

/** SVI d'administration d'un switch qui ne route pas (sa seule adresse) : même règle, sinon il ne sera pas joignable à distance. */
function mgmtSviDown(p: Project): Alert[] {
  return p.devices.flatMap((sw) => sw.kind === 'switch' && !l3Active(sw) && sw.mgmt && writtenMgmtCidr(p, sw)
    // VLAN pas créé sur le switch : déjà signalé, c'est ce qu'il faut corriger d'abord.
    && sw.vlanIds.includes(sw.mgmt.vlanId) && !carried(sw, sw.mgmt.vlanId)
    // Trunk sans aucun VLAN coché : trunk-no-vlan le signale déjà, c'est la même cause.
    && !configuredTrunks(sw).some(({ trunk }) => trunk.allowedVlans.length === 0)
    ? [warning('mgmt-svi-down',
      `${label(sw)} : l'interface d'administration (VLAN ${sw.mgmt.vlanId}) restera down : aucun port d'accès de ce switch n'est dans ce VLAN, et aucun trunk ne l'autorise. Le switch ne sera pas joignable à distance. Autorise ce VLAN sur un trunk, ou affecte-lui un port.`,
      sw.id, 'mgmt.vlanId')]
    : []);
}

export const l3Rules: Rule[] = [
  { name: 'l3-ignored', run: ignored, each: true },
  { name: 'l3-svi', run: svis, each: true },
  { name: 'l3-svi-mgmt', run: sviMgmt, each: true },
  { name: 'l3-port', run: ports, each: true },
  { name: 'l3-routing-off', run: routingOff, each: true },
  { name: 'l3-mgmt-gateway-ignored', run: mgmtGatewayIgnored, each: true },
  { name: 'l3-svi-down', run: sviDown, each: true },
  { name: 'mgmt-svi-down', run: mgmtSviDown, each: true },
];
