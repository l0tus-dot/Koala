import { during, ofDeviceAndPlan } from '../model/memo';
import type { Device, Project } from '../model/types';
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

export const RULES: Rule[] = [
  ...planRules, ...deviceRules, ...l3Rules, ...addressRules, ...gatewayRules, ...linkRules, ...dhcpRules, ...securityRules, ...natRules, ...aclRules, ...aclTrafficRules, ...hostRules, ...ripRules, ...routeRules,
];

/** Alertes du projet, prêtes à montrer. Une correction qui ferait naître une autre alerte n'est pas proposée. */
export const validateProject = (p: Project): Alert[] => during(p, () => testFixes(p, check(p)));

/** Ces alertes du projet (check), sans les corrections qui en feraient naître une autre. Long : chaque correction demande de revoir tout le projet. */
export const testFixes = (p: Project, list: Alert[]): Alert[] => during(p, () => {
  const place = (a: Alert) => `${a.code}\n${a.deviceId ?? ''}\n${a.field ?? ''}`;
  const count = (alerts: Alert[]) => {
    const n = new Map<string, number>();
    for (const a of alerts) n.set(place(a), (n.get(place(a)) ?? 0) + 1);
    return n;
  };
  let before: Map<string, number> | undefined;
  /** Plusieurs alertes proposent souvent la même correction : elle n'est essayée qu'une fois. */
  const tried = new Map<string, boolean>();
  return list.map((a) => {
    if (!a.fix || a.fix.safe) return a;
    const key = JSON.stringify([a.code, a.deviceId, a.fix.label]);
    if (!tried.has(key)) {
      // Une correction ne touche qu'à l'équipement de son alerte : les autres sont partagés, avec ce qu'on en sait déjà.
      const copy = { ...p, devices: p.devices.map((d) => (d.id === a.deviceId ? structuredClone(d) : d)) };
      a.fix.apply(copy);
      const known = (before ??= count(list));
      tried.set(key, [...count(check(copy))].every(([k, n]) => n <= (known.get(k) ?? 0)));
    }
    if (tried.get(key)) return a;
    // Copie : l'alerte gardée pour cet équipement servira encore, et sa correction pourra redevenir bonne.
    const { fix: _, ...bare } = a;
    return bare;
  });
});

type Own = { rule: Rule; alerts: Alert[] | null };

/** Alertes des contrôles qui regardent cet équipement à part, contrôle par contrôle ; null : celui-ci a planté. */
const ownAlerts = ofDeviceAndPlan((p: Project, d: Device): Own[] => {
  const alone = { ...p, devices: [d] };
  const out: Own[] = [];
  for (const rule of RULES) {
    if (!rule.each) continue;
    let alerts: Alert[] | null = null;
    try {
      alerts = rule.run(alone);
    } catch { /* repris en entier par check, qui le signale */ }
    if (alerts?.length !== 0) out.push({ rule, alerts });
  }
  return out;
}, (p) => [p.mode]);

/**
 * Concatène tous les contrôles, dans l'ordre, corrections pas encore essayées (testFixes). Ne lève jamais : un contrôle qui plante est signalé par une alerte
 * « validation-internal » (et journalisé) sans empêcher les autres de s'exécuter.
 */
export const check = (p: Project): Alert[] => during(p, () => {
  const own = new Map<Rule, Alert[]>();
  const failed = new Set<Rule>();
  for (const d of p.devices) {
    for (const { rule, alerts } of ownAlerts(p, d)) {
      if (!alerts) failed.add(rule);
      else if (!own.has(rule)) own.set(rule, [...alerts]);
      else for (const a of alerts) own.get(rule)!.push(a);
    }
  }
  const out: Alert[] = [];
  for (const rule of RULES) {
    try {
      // Pas de « push(...) » : au-delà de 100 000 alertes environ, la pile déborderait.
      for (const alert of rule.each && !failed.has(rule) ? own.get(rule) ?? [] : rule.run(p)) out.push(alert);
    } catch (e) {
      console.error(`Contrôle « ${rule.name} » en échec`, e);
      out.push(warning('validation-internal',
        `Un contrôle interne (${rule.name}) n'a pas pu s'exécuter : vérifie la saisie et signale le problème.`));
    }
  }
  return out;
});
