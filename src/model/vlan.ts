/** Numéro de VLAN utilisable dans une commande : entier de 1 à 4094. */
export function isVlanId(id: unknown): id is number {
  return typeof id === 'number' && Number.isInteger(id) && id >= 1 && id <= 4094;
}
