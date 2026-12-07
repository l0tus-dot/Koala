# Notes de version

## 1.0.0 (décembre 2026)

Première version complète de Koala, le générateur de configurations Cisco IOS commentées pour les TP de BTS SIO.

### Ce que Koala sait configurer

- **Équipements** : switchs 2960-24TT et 3560-24PS (niveau 3), routeurs 1941, 2911 et 4321.
- **Base et sécurité** : nom, bannière, mots de passe enable, console et VTY (désactivables pour une maquette), chiffrement, SSH version 2 avec compte local.
- **Switchs** : VLAN, ports d'accès, trunks (VLAN autorisés et natif), VLAN d'administration, ports inutilisés parqués et éteints.
- **Routage** : router-on-a-stick, interfaces de routeur, switch de niveau 3 (SVI, ports routés), routes statiques et route par défaut, RIP version 2.
- **Services** : pools DHCP avec exclusions, relais DHCP, NAT (PAT et traductions statiques), ACL standard et étendues (interfaces et lignes VTY).
- **Plan d'adressage** : tableau des VLAN et assistant de découpage VLSM.

### Ce qui aide l'élève

- Chaque bloc de commandes est expliqué ; les commentaires se masquent d'un clic.
- Plus de quatre-vingts contrôles signalent ce qui manque ou ce qui coince (adresses, liens entre équipements, VLAN, DHCP, NAT, ACL, RIP, mots de passe), en erreur ou en avertissement.
- Une erreur s'affiche quand on quitte le champ, pas pendant la frappe.
- Supprimer un équipement, un VLAN ou une ACL demande une confirmation ; copier une configuration qui contient des erreurs aussi.

### Fonctionnement

- **Hors ligne** : un fichier HTML unique à ouvrir d'un double-clic, ou une application installable (PWA) qui prévient quand une nouvelle version est prête.
- **Rien n'est envoyé**, mots de passe compris ; le navigateur l'interdit lui-même (règle de sécurité du contenu).
- Le travail en cours est gardé automatiquement, sans les mots de passe ; les projets s'enregistrent en `.json` (avec les mots de passe si on le demande).
- Utilisable au clavier et avec un lecteur d'écran, en thème clair ou sombre selon le réglage de l'ordinateur, sur ordinateur comme sur téléphone.

### Vérifications

- Plus de 1 000 tests automatiques, dont 21 configurations de référence comparées à l'identique.
- 16 de ces configurations ont été collées dans Packet Tracer 9.0.1 sans aucune ligne refusée, avec des tests de bout en bout : DHCP, pings, routage (certains restent à faire, voir `tests/reference/PT-CHECK.md`).
- Restent à vérifier à la main : les 5 configurations `sans-mots-de-passe` et `options` dans Packet Tracer (dont le routeur 4321, jamais essayé), les connexions SSH et Telnet avec mot de passe, un passage dans Packet Tracer 8.x si l'école l'utilise, et un passage sur un équipement Cisco réel.
