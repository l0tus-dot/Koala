# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- Étudiants de BTS SIO en TP de réseau : ils préparent la configuration d'un switch ou d'un routeur Cisco, puis la collent dans Packet Tracer ou sur le vrai matériel.
- Professionnels, pour des projets réels : la même configuration commentée sert à préparer des équipements Cisco IOS en dehors de l'école.

## Product Purpose
Un formulaire produit une configuration Cisco IOS commentée et prête à coller : plan d'adressage (VLAN, VLSM), switchs, routeurs, ACL, NAT, DHCP, routage. Réussir, c'est une configuration acceptée du premier coup par Packet Tracer **et** par un IOS réel, et comprise grâce à ses commentaires.

## Positioning
Outil local et hors ligne : rien n'est envoyé, mots de passe compris. Chaque bloc de commandes est expliqué en français, et des alertes signalent les erreurs avant le collage.

## Operating Context
- Utilisé à côté de Packet Tracer ou d'une console série : on copie un bloc ou une configuration entière, puis on la colle.
- Les postes et serveurs dessinés sur le schéma n'ont pas de configuration Cisco : Koala calcule le masque, la passerelle et la plage du DHCP, à écrire ou à vérifier dans « IP Configuration ».
- Projets enregistrés en fichiers .json, rouverts plus tard ; un brouillon est gardé dans le navigateur.
- PWA installable et fichier HTML unique (utilisable sans connexion, sur un poste de salle de TP).

## Capabilities and Constraints
- Svelte 5 + Vite + TypeScript ; tests vitest.
- Hors ligne : aucune ressource distante (polices et images embarquées) ; la CSP interdit le réseau.
- Thèmes clair et sombre suivant le système.
- Les blocs de commandes générés restent commentés ; une configuration doit être acceptée par Packet Tracer et par un IOS réel.

## Brand Commitments
- Le nom **Koala** est gardé. Le logo actuel (dossier `design/logo/`) peut être retouché.

## Evidence on Hand
- Exemples de configurations : `docs/exemples/`.
- Aucun témoignage, chiffre ou client réel : n'en inventer aucun.

## Product Principles
1. La configuration juste avant tout : une commande refusée par l'équipement est un échec.
2. Expliquer, pas seulement générer : chaque bloc se comprend.
3. Local et discret : aucune donnée ne quitte le poste.
4. Prévenir avant de coller : les erreurs se voient dans le formulaire.

## Accessibility & Inclusion
WCAG 2.2 AA : contrastes, focus visible, clavier complet, réduction des animations respectée.
