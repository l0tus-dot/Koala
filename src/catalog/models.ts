export type DeviceModel = {
  key: string; label: string; kind: 'switch' | 'router'; interfaces: string[]; vtyRange: '0 4' | '0 15';
};

const seq = (prefix: string, from: number, to: number): string[] =>
  Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}`);

export const MODELS: DeviceModel[] = [
  { key: '2960-24TT', label: 'Switch Cisco 2960-24TT', kind: 'switch', interfaces: [...seq('Fa0/', 1, 24), ...seq('Gi0/', 1, 2)], vtyRange: '0 15' },
  { key: '1941', label: 'Routeur Cisco 1941', kind: 'router', interfaces: seq('Gi0/', 0, 1), vtyRange: '0 4' },
  { key: '2911', label: 'Routeur Cisco 2911', kind: 'router', interfaces: seq('Gi0/', 0, 2), vtyRange: '0 4' },
  { key: '4321', label: 'Routeur Cisco 4321', kind: 'router', interfaces: seq('Gi0/0/', 0, 1), vtyRange: '0 4' },
];

export function getModel(key: string): DeviceModel | undefined {
  return MODELS.find((m) => m.key === key);
}
