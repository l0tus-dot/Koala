import type { Project } from '../model/types';
import { aclRules } from './rules/acl';
import { aclTrafficRules } from './rules/acl-traffic';
import { addressRules } from './rules/addresses';
import { dhcpRules } from './rules/dhcp';
import { deviceRules } from './rules/devices';
import { gatewayRules } from './rules/gateways';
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
  ...planRules, ...deviceRules, ...l3Rules, ...addressRules, ...gatewayRules, ...linkRules, ...dhcpRules, ...securityRules, ...natRules, ...aclRules, ...aclTrafficRules, ...ripRules, ...routeRules,
];

/**
 * Concatène tous les contrôles. Ne lève jamais : un contrôle qui plante est signalé par une alerte
 * « validation-internal » (et journalisé) sans empêcher les autres de s'exécuter.
 */
export function validateProject(p: Project): Alert[] {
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
