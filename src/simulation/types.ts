import type { Subnet } from '../generators/cisco-ios/router-ifaces';

/* Contrat du test du réseau : un calcul sur la configuration écrite, sans Svelte et sans rien de src/ui. */

/** Câble entre deux équipements ; port : nom canonique (« Gi0/1 »). Le type Wire du schéma convient tel quel. */
export type Cable = { id: string; a: { id: string; port: string }; b: { id: string; port: string } };

/** Interface IP écrite d'un équipement. */
export type Iface = {
  device: string;
  /** Nom tel qu'une application d'ACL le désigne : « Gi0/1 », « Gi0/0.10 », « Vlan10 ». */
  name: string;
  ip: number;
  prefix: number;
  /** VLAN d'une SVI ou d'une sous-interface ; null pour un port routé. */
  vlan: number | null;
  /** Port physique ; null pour une SVI. */
  port: string | null;
  source: Subnet['source'];
  /** drawn : un câble ou une machine y est relié ; assumed : rien de dessiné, supposée en service ; down : elle ne peut pas servir. */
  state: 'drawn' | 'assumed' | 'down';
};

/** Passage par un équipement, et câble emprunté pour y arriver (absent au départ et depuis une machine). */
export type Hop = { device: string; cable?: string };

/** Ce qu'une machine ou une interface joint sans routage, dans son VLAN. */
export type Lan = {
  ifaces: { iface: Iface; path: Hop[]; sure: boolean }[];
  hosts: { id: string; path: Hop[]; sure: boolean }[];
  /** Endroits où le VLAN s'arrête alors qu'un câble continue. */
  stops: { device: string; cable: string; code: 'trunk-vlan' | 'vlan-missing'; text: string }[];
  /** Plusieurs chemins possibles entre switchs : STP choisit, Koala non. */
  loop: boolean;
};

/** Ligne de la table de routage, prochain saut déjà résolu jusqu'à l'interface de sortie. */
export type Route = {
  ip: number;
  prefix: number;
  from: 'C' | 'S' | 'R';
  /** Adresse à joindre dans le réseau de sortie ; null : la destination elle-même. */
  via: number | null;
  iface: Iface;
  metric: number;
  /** false : dépend d'un comportement que Packet Tracer n'a pas encore montré. */
  sure: boolean;
};

export type Service = { protocol: 'icmp' | 'tcp' | 'udp'; port: number | null };
export type End = { kind: 'host'; id: string } | { kind: 'ip'; ip: number } | { kind: 'internet' };
export type Flow = Service & { from: End; to: End };

/** at : id de l'équipement ou de la machine, null hors du projet ; cable : emprunté pour y arriver. */
export type Step = { at: string | null; cable?: string; text: string };
export type Stop = {
  /** rule : une ACL ; isolation : aucun routage prévu ; nat : aucune traduction ; fault : panne ou oubli. */
  kind: 'rule' | 'isolation' | 'nat' | 'fault';
  way: 'out' | 'back';
  at: string | null;
  code: string;
  text: string;
  /** Champ à ouvrir sur l'équipement, écrit comme celui d'une alerte. */
  path?: string;
};
type Walked = { out: Step[]; back: Step[]; notes: string[] };
export type Trace = Walked & (
  /** leaves : le paquet sort du projet, rien n'est promis au-delà. */
  | { verdict: 'pass'; leaves: boolean }
  | { verdict: 'blocked'; stop: Stop }
  | { verdict: 'unknown'; why: string }
);
