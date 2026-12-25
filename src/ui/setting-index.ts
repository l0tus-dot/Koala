import { expandPortSpec } from '../catalog/ports';
import { getModel, MODELS } from '../catalog/models';
import type { Device } from '../model/types';
import { SECTION_TITLES, type SectionKey } from './devices';
import type { Finder } from './settings-search';

/**
 * Réglages proposés par la recherche : [libellé du champ, autres mots qui y mènent (commandes Cisco, synonymes)].
 * Le libellé est celui du formulaire : il sert aussi à retrouver le champ une fois la catégorie ouverte.
 */
export const SETTINGS: Record<SectionKey, [label: string, words?: string][]> = {
  general: [['Nom (hostname)', 'nom equipement'], ['Bannière (MOTD)', 'banner message accueil'], ['Modèle', `changer ${MODELS.map((m) => m.key.split('-')[0]).join(' ')} niveau 3`],
    ['Désactiver la résolution DNS des commandes', 'no ip domain-lookup'], ['Messages de console synchronisés', 'logging synchronous'],
    ['Enregistrer la configuration', 'write memory copy running-config startup-config sauvegarde']],
  passwords: [['Activer les mots de passe', 'securite'], ['Mot de passe enable', 'enable secret privilegie'], ['Mot de passe console', 'line con 0 login'],
    ['Mot de passe VTY', 'telnet line vty'], ['Chiffrer les mots de passe', 'service password-encryption']],
  ssh: [['Activer SSH', 'connexion distance'], ['Nom de domaine', 'ip domain-name'], ['Taille de la clé RSA', 'crypto key modulus 1024 2048'],
    ['Utilisateur SSH', 'username compte'], ["Mot de passe de l'utilisateur SSH", 'username secret']],
  vlans: [['VLANs créés', 'creer ajouter vlan database name']],
  access: [["Ports d'accès", 'switchport mode access vlan ports interface']],
  trunks: [['Trunks', 'switchport mode trunk'], ['VLAN natif', 'native 802.1q'], ['VLANs autorisés', 'allowed vlan'], ['Équipement relié', 'lien cable']],
  mgmt: [['Donner une adresse IP au switch', 'interface vlan administration svi'], ["VLAN d'administration", 'management'], ['Adresse IP/CIDR', 'ip address masque'],
    ['Passerelle par défaut', 'default-gateway']],
  park: [['Ranger les ports inutilisés', 'shutdown eteindre parking'], ['VLAN des ports inutilisés', '999'], ['Nom de ce VLAN']],
  interfaces: [['Interface', 'ip address gigabitethernet'], ['Description'], ['NAT', 'inside outside role'], ['Équipement relié', 'lien cable']],
  roas: [['Activer le router-on-a-stick', 'sous-interfaces dot1q encapsulation inter-vlan'], ['VLAN natif', 'native'],
    ['Serveur DHCP (helper)', 'ip helper-address relais'], ['Sous-interfaces côté LAN', 'nat inside'], ['VLANs du ROAS', 'sous-interfaces']],
  routing: [['Activer le routage IP', 'ip routing niveau 3'], ['SVI de routage', 'interface vlan passerelle inter-vlan'],
    ['Serveur DHCP (helper)', 'ip helper-address relais'], ['Ports routés', 'no switchport']],
  routes: [['Route statique', 'ip route prochain saut next hop reseau'], ['Route par défaut', '0.0.0.0 passerelle dernier recours']],
  rip: [['Activer RIPv2', 'router rip routage dynamique'], ['Réseaux annoncés', 'network'], ['Interfaces passives', 'passive-interface'],
    ['Annoncer la route par défaut', 'default-information originate']],
  dhcp: [['Pool DHCP', 'ip dhcp pool distribution adresses'], ['DNS', 'dns-server'], ['Domaine', 'domain-name'], ['Adresses exclues', 'excluded-address exclusion']],
  acl: [['ACL', 'access-list filtrage regle permit deny'], ['Appliquer une ACL', 'ip access-group interface sens in out'], ['ACL sur les lignes VTY', 'access-class telnet ssh']],
  nat: [['Activer le NAT', 'ip nat translation'], ['PAT', 'overload surcharge partager adresse'], ["Numéro de l'ACL de NAT", 'access-list'],
    ['Réseau à traduire', 'source inside'], ['NAT statique', 'redirection port ip publique']],
};

export type Found = { key: SectionKey; label: string; where: string } | { ports: string[] };

/** Pour comparer : sans accents ni majuscules, apostrophe droite. */
export const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'").toLowerCase();

/** Texte découpé pour surligner les mots cherchés, sans tenir compte des accents ni des majuscules. query : les mots, ou la règle qui les situe. */
export function markParts(text: string, query: string | Finder): { text: string; hit: boolean }[] {
  const chars = [...text];
  // Chaque lettre comparée, avec la place de la lettre affichée dont elle vient.
  const flat = chars.flatMap((c, i) => plain(c).split('').map((p) => ({ p, i })));
  const line = flat.map((f) => f.p).join('');
  const on = new Set<number>();
  const anywhere: Finder = () => plain(query as string).split(/\s+/).filter(Boolean).flatMap((w) => {
    const out: [number, number][] = [];
    for (let at = line.indexOf(w); at >= 0; at = line.indexOf(w, at + w.length)) out.push([at, at + w.length]);
    return out;
  });
  for (const [from, to] of (typeof query === 'string' ? anywhere : query)(line)) for (let k = from; k < to; k++) on.add(flat[k].i);
  // Accent écrit à part (« e » suivi de son accent) : il suit sa lettre.
  chars.forEach((c, i) => plain(c) === '' && on.has(i - 1) && on.add(i));
  const out: { text: string; hit: boolean }[] = [];
  chars.forEach((c, i) => {
    const last = out.at(-1);
    if (last?.hit === on.has(i)) last.text += c;
    else out.push({ text: c, hit: on.has(i) });
  });
  return out;
}

/** Réglages de l'équipement qui contiennent tous les mots cherchés, ceux dont le libellé commence ainsi d'abord ; 8 au plus. */
export function findSettings(d: Device, shown: SectionKey[], query: string): Found[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const ports = expandPortSpec(query)?.filter((p) => getModel(d.model)?.interfaces.includes(p)) ?? [];
  const hits = shown.flatMap((key) => {
    const where = SECTION_TITLES[key];
    return SETTINGS[key].filter(([label, extra]) => words.every((w) => plain(`${label} ${where} ${extra ?? ''}`).includes(w)))
      .map(([label]) => ({ key, label, where }));
  });
  const rank = (h: { label: string }) => (words.every((w) => plain(h.label).includes(w)) ? 0 : 1);
  // Une plage (« Fa0/1-12 ») se règle d'un coup sur un switch ; un routeur se règle port par port.
  const face = ports.length ? [{ ports: d.kind === 'switch' ? ports : ports.slice(0, 1) }] : [];
  return [...face, ...hits.sort((a, b) => rank(a) - rank(b))].slice(0, 8);
}

/** Met le focus sur le réglage qui porte ce libellé ; champ absent (option éteinte, liste vide) : premier contrôle de la catégorie, et rend false. */
export function focusSetting(panel: HTMLElement, label: string): boolean {
  // Les vrais libellés d'abord : un .field-label entoure souvent le <label> du champ.
  const name = ['label, legend, .sub-title, button', '.field-label, .excl-title'].flatMap((q) => [...panel.querySelectorAll<HTMLElement>(q)])
    .find((x) => (x.textContent ?? '').trim().replace(/^\+ /, '').startsWith(label));
  const controls = 'input:not(:disabled), select, button:not(.help-btn, .icon-btn, .remove)';
  const target = name instanceof HTMLButtonElement ? name
    : name instanceof HTMLLabelElement ? name.control
    : name?.closest('fieldset, [role="group"], .stack, .excl, .section')?.querySelector<HTMLElement>(controls);
  // Un champ replié ne prend pas le focus : sa partie s'ouvre d'abord.
  const fold = target?.closest('details');
  if (fold) fold.open = true;
  const el = target ?? panel.querySelector<HTMLElement>(controls);
  // Groupe de boutons radio : sur l'option choisie, comme avec la touche Tab.
  const on = el instanceof HTMLInputElement && el.type === 'radio' ? panel.querySelector<HTMLElement>(`input[name="${el.name}"]:checked`) : null;
  (on ?? el)?.focus();
  return !!target;
}
