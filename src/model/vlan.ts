/** Numéro de VLAN utilisable dans une commande : entier de 1 à 4094. */
export function isVlanId(id: unknown): id is number {
  return typeof id === 'number' && Number.isInteger(id) && id >= 1 && id <= 4094;
}

/** VLAN qu'on peut créer ou choisir comme natif ou parking : 1 à 1001 ou 1006 à 4094 (1002 à 1005 sont réservés). */
export function isUsableVlanId(id: unknown): id is number {
  return isVlanId(id) && (id < 1002 || id > 1005);
}

/** VLAN qui existe toujours sur un switch (1, et les réservés 1002 à 1005) : jamais de bloc « vlan N ». */
export function isBuiltinVlan(id: number): boolean {
  return id === 1 || (id >= 1002 && id <= 1005);
}
