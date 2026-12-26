/* Résultats attendus, déduits à la main de la configuration écrite, avant le moteur et sans lui. */

export type Expected = {
  /** Nom de la machine de départ, tel qu'il est dans le projet. */
  from: string;
  /** Nom de la machine d'arrivée, ou adresse IP. */
  to: string;
  protocol: 'icmp' | 'tcp' | 'udp';
  /** Port de destination ; null pour un ping. */
  port: number | null;
  verdict: 'pass' | 'blocked' | 'unknown';
  /** Bloqué par une ACL (rule), faute de routage entre ces réseaux (isolation), ou par un défaut (fault). */
  kind?: 'rule' | 'isolation' | 'fault';
  /** Arrêté à l'aller ou au retour. */
  way?: 'out' | 'back';
  /** Nom de l'équipement qui arrête le paquet. */
  at?: string;
  /** Le paquet sort par l'interface NAT outside ou vers un FAI que le projet ne dessine pas. */
  leaves?: true;
  /** Raison en une phrase, avec la ligne de configuration qui décide. */
  why: string;
};
