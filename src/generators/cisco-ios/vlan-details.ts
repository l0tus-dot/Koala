import { networkInfo } from '../../addressing/ip';
import type { Vlan } from '../../model/types';
import type { Block } from '../types';

/** Commentaires décrivant le réseau d'un VLAN ; seules des valeurs analysées y entrent, jamais le texte saisi. */
function detailLines(v: Vlan): string[] {
  const n = networkInfo(v.network, v.gateway);
  if (!n) return [];
  const gateway = n.hosts < n.usable;
  return [
    `! VLAN ${v.id} : ${n.network}`,
    `! Masque     : ${n.mask}`,
    `! Plage      : ${n.first} à ${n.last}`,
    `! Adresses   : ${n.usable}${gateway ? `, dont ${n.hosts} pour les postes` : ''}`,
    ...(gateway ? [`! Passerelle : ${v.gateway!.trim()}`] : []),
    `! Diffusion  : ${n.broadcast}`,
  ];
}

/** Détails à écrire au-dessus d'une ligne : vide si elle ne crée pas un VLAN du plan au réseau utilisable. */
function detailsAbove(line: string, vlans: Vlan[]): string[] {
  const v = vlans.find((x) => line === `vlan ${x.id}`);
  return v ? detailLines(v) : [];
}

/**
 * Option « Détails des VLAN » : commentaires ajoutés au-dessus de chaque « vlan N ». Pas dans le bloc des ports inutilisés :
 * ce VLAN-là sert de parking, le réseau du plan qui porterait le même numéro n'y a pas de sens.
 */
export const withVlanDetails = (blocks: Block[], vlans: Vlan[]): Block[] =>
  blocks.map((b) => b.id === 'unused' ? b : { ...b, lines: b.lines.flatMap((line) => [...detailsAbove(line, vlans), line]) });

/** L'option aurait un effet sur ces blocs (déjà détaillés ou non). */
export const canDetailVlans = (blocks: Block[], vlans: Vlan[]): boolean =>
  blocks.some((b) => b.id !== 'unused' && b.lines.some((line) => detailsAbove(line, vlans).length > 0));
