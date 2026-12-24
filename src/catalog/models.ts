export type DeviceModel = {
  key: string; label: string; kind: 'switch' | 'router'; interfaces: string[]; vtyRange: '0 4' | '0 15';
  layer: 2 | 3;   // 3 : switch de niveau 3 (routage IP, SVI, ports routés)
  uplinks?: string[]; // ports de liaison d'un switch ; les autres sont en façade
  packetTracer?: string; // à faire dans Packet Tracer avant de coller
  trunkEncapsulation?: true; // connaît aussi l'ISL : 802.1Q se choisit avant le mode trunk (refusé par un 3650)
};

const seq = (prefix: string, from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}`);

export const MODELS: DeviceModel[] = [
  { key: '2960-24TT', label: 'Switch Cisco 2960-24TT', kind: 'switch', interfaces: [...seq('Fa0/', 1, 24), ...seq('Gi0/', 1, 2)], vtyRange: '0 15', layer: 2, uplinks: seq('Gi0/', 1, 2) },
  { key: '3560-24PS', label: 'Switch Cisco 3560-24PS (niveau 3)', kind: 'switch', interfaces: [...seq('Fa0/', 1, 24), ...seq('Gi0/', 1, 2)], vtyRange: '0 15', layer: 3, uplinks: seq('Gi0/', 1, 2), trunkEncapsulation: true },
  { key: '3650-24PS', label: 'Switch Cisco 3650-24PS (niveau 3)', kind: 'switch', interfaces: [...seq('Gi1/0/', 1, 24), ...seq('Gi1/1/', 1, 4)], vtyRange: '0 15', layer: 3, uplinks: seq('Gi1/1/', 1, 4),
    packetTracer: 'Dans Packet Tracer, le 3650 arrive éteint : glisse d’abord AC-POWER-SUPPLY dans un emplacement libre (onglet Physical). Pour brancher un câble cuivre sur Gi1/1/1 à Gi1/1/4, ajoute-y un module GLC-T.' },
  { key: '1941', label: 'Routeur Cisco 1941', kind: 'router', interfaces: seq('Gi0/', 0, 1), vtyRange: '0 4', layer: 2 },
  { key: '2911', label: 'Routeur Cisco 2911', kind: 'router', interfaces: seq('Gi0/', 0, 2), vtyRange: '0 4', layer: 2 },
  { key: '4321', label: 'Routeur Cisco 4321', kind: 'router', interfaces: seq('Gi0/0/', 0, 1), vtyRange: '0 4', layer: 2 },
  { key: '4331', label: 'Routeur Cisco 4331', kind: 'router', interfaces: seq('Gi0/0/', 0, 2), vtyRange: '0 4', layer: 2 },
];

const byKey = new Map(MODELS.map((m) => [m.key, m]));

export function getModel(key: string): DeviceModel | undefined {
  return byKey.get(key);
}

/** Vrai pour un switch de niveau 3 ; faux pour un modèle de niveau 2 ou inconnu. */
export function isLayer3(modelKey: string): boolean {
  return getModel(modelKey)?.layer === 3;
}

/** Vrai pour un port de liaison (vers un autre switch ou un routeur), d'après le catalogue. */
export function isUplink(modelKey: string, port: string): boolean {
  return !!getModel(modelKey)?.uplinks?.includes(port);
}

/** Exemples de saisie pour ce modèle : une plage et un port seul, pris en façade. */
export function portExample(modelKey: string): [string, string] {
  const model = getModel(modelKey) ?? MODELS[0];
  const front = model.interfaces.filter((p) => !isUplink(model.key, p));
  return [`${front[0]}-10`, front[4]];
}
