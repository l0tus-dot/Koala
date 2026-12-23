import type { Project } from '../model/types';
import { aclRules } from './rules/acl';
import { aclTrafficRules } from './rules/acl-traffic';
import { addressRules } from './rules/addresses';
import { dhcpRules } from './rules/dhcp';
import { deviceRules } from './rules/devices';
import { gatewayRules } from './rules/gateways';
import { hostRules } from './rules/hosts';
import { l3Rules } from './rules/l3';
import { linkRules } from './rules/links';
import { natRules } from './rules/nat';
import { planRules } from './rules/plan';
import { ripRules } from './rules/rip';
import { routeRules } from './rules/routes';
import { securityRules } from './rules/security';
import type { Alert } from './types';
import { warning } from './util';
import type { Rule } from './util';

export type { Alert, AlertCode } from './types';

const RULES: Rule[] = [
  ...planRules, ...deviceRules, ...l3Rules, ...addressRules, ...gatewayRules, ...linkRules, ...dhcpRules, ...securityRules, ...natRules, ...aclRules, ...aclTrafficRules, ...hostRules, ...ripRules, ...routeRules,
];

/** Alertes du projet. Une correction qui ferait naître une autre alerte n'est pas proposée. */
export function validateProject(p: Project): Alert[] {
  const list = check(p);
  const place = (a: Alert) => JSON.stringify([a.code, a.deviceId, a.field]);
  const count = (alerts: Alert[]) => {
    const n = new Map<string, number>();
    for (const a of alerts) n.set(place(a), (n.get(place(a)) ?? 0) + 1);
    return n;
  };
  const before = count(list);
  /** Plusieurs alertes proposent souvent la même correction : elle n'est essayée qu'une fois. */
  const tried = new Map<string, boolean>();
  for (const a of list) {
    if (!a.fix || a.fix.safe) continue;
    const key = JSON.stringify([a.code, a.deviceId, a.fix.label]);
    if (!tried.has(key)) {
      const copy = structuredClone(p);
      a.fix.apply(copy);
      tried.set(key, [...count(check(copy))].every(([k, n]) => n <= (before.get(k) ?? 0)));
    }
    if (!tried.get(key)) delete a.fix;
  }
  return list;
}

/**
 * Concatène tous les contrôles. Ne lève jamais : un contrôle qui plante est signalé par une alerte
 * « validation-internal » (et journalisé) sans empêcher les autres de s'exécuter.
 */
function check(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const rule of RULES) {
    try {
      // Pas de « push(...) » : au-delà de 100 000 alertes environ, la pile déborderait.
      for (const alert of rule.run(p)) out.push(alert);
    } catch (e) {
      console.error(`Contrôle « ${rule.name} » en échec`, e);
      out.push(warning('validation-internal',
        `Un contrôle interne (${rule.name}) n'a pas pu s'exécuter : vérifie la saisie et signale le problème.`));
    }
  }
  return out;
}
