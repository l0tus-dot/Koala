import type { Project } from '../model/types';
import { dhcpRules } from './rules/dhcp';
import { deviceRules } from './rules/devices';
import { gatewayRules } from './rules/gateways';
import { linkRules } from './rules/links';
import { planRules } from './rules/plan';
import { securityRules } from './rules/security';
import type { Alert } from './types';

export type { Alert, AlertCode } from './types';

const RULES: ((p: Project) => Alert[])[] = [
  planRules, deviceRules, gatewayRules, linkRules, dhcpRules, securityRules,
];

/** Concatène toutes les règles. Ne lève jamais : une famille de règles qui échoue sur une saisie inattendue est ignorée. */
export function validateProject(p: Project): Alert[] {
  const out: Alert[] = [];
  for (const rule of RULES) {
    try {
      out.push(...rule(p));
    } catch {
      // saisie inexploitable : les autres contrôles restent affichés
    }
  }
  return out;
}
