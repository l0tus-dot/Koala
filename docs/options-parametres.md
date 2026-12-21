# Options possibles pour la page « Paramètres »

Liste établie le 13/12/2026. Les numéros sont ceux de la proposition d'origine.

**Déjà en place (24)** : 2, 3, 8, 9, 10, 15, 23, 26, 31, 32, 33, 46 à 52, 55, 56, 57, 59, 65, 67.

**En réserve (15)** : les tableaux ci-dessous. Pour en ajouter, il suffit de donner les numéros, par exemple « ajoute 58 et 62 ». Le 22/12/2026, 28 idées de pure présentation (police, coins, couleurs, ordre des menus…) ont été retirées : elles n'aident pas un TP. Elles restent dans l'historique git.

Techniquement : une entrée dans `src/ui/settings-list.ts`, puis lire `settings.<identifiant>` là où l'option agit. La page, l'enregistrement, la recherche, la réinitialisation, l'export et l'import suivent tout seuls.

## Menu et navigation

| N° | Option et effet | Contrôle | Défaut | Effort | Fichiers |
|---|---|---|---|---|---|
| 12 | Masquer des catégories. Une catégorie remplie ou en erreur doit rester visible | Cases | Toutes visibles | Moyen | devices, SectionNav, setting-index |

## Apparence

| N° | Option et effet | Contrôle | Défaut | Effort | Fichiers |
|---|---|---|---|---|---|
| 18 | Couleurs des VLAN : fibre, adaptées au daltonisme, ou aucune | Liste | Fibre | Moyen | theme, fibres |

L'option 18 devra céder la place au contraste renforcé (32) quand il est activé.

## Contenu et disposition

| N° | Option et effet | Contrôle | Défaut | Effort | Fichiers |
|---|---|---|---|---|---|
| 30 | Phrases d'aide grises. Séparer d'abord les conseils des consignes importantes (19 fichiers) | Interrupteur | Affichées | Moyen | formulaires |

## Accessibilité

| N° | Option et effet | Contrôle | Défaut | Effort | Fichiers |
|---|---|---|---|---|---|
| 35 | Grands boutons, même à la souris | Interrupteur | Écran tactile seulement | Faible | theme |
| 36 | Lettres et lignes plus espacées | Interrupteur | Désactivé | Moyen | theme |

## Nombres, alertes et raccourcis

| N° | Option et effet | Contrôle | Défaut | Effort | Fichiers |
|---|---|---|---|---|---|
| 39 | Afficher les avertissements, ou les erreurs seulement | Liste | Tout | Moyen | state, devices |

## Configuration générée

| N° | Option et effet | Contrôle | Défaut | Effort | Fichiers |
|---|---|---|---|---|---|
| 53 | Blocs exclus d'office. Sans le bloc de base, SSH échoue | Cases | Aucun | Moyen | output-prefs, ConfigsPanel |
| 54 | Nom des fichiers : équipement seul, avec le projet, ou avec la date | Liste | Équipement | Faible | config-export, ConfigsPanel |

## Valeurs de départ des nouveaux éléments

| N° | Option et effet | Contrôle | Défaut | Effort | Fichiers |
|---|---|---|---|---|---|
| 58 | Bannière | Champ texte | Vide | Faible | state (`createDevice`) |
| 60 | SSH : activé, domaine, utilisateur, taille de clé | Groupe de champs | Désactivé, lab.local, admin, 2048 | Moyen | state (`createDevice`) |
| 61 | VLAN des ports inutilisés : numéro et nom | Nombre et texte | 999, Inutilises | Faible | SwitchFields |
| 62 | VLAN natif d'un nouveau trunk | Nombre | 1 | Faible | ports |
| 63 | Passerelle de l'assistant VLSM : première ou dernière adresse | Liste | Dernière | Faible | state |
| 64 | Adresses réservées au début d'un pool DHCP (maximum) | Curseur | 10 | Faible | router, DhcpPools |

## Confidentialité et données

| N° | Option et effet | Contrôle | Défaut | Effort | Fichiers |
|---|---|---|---|---|---|
| 66 | Garder le projet automatiquement dans ce navigateur. Désactivé, « Au lancement : dernier projet » (10) n'a plus rien à reprendre | Interrupteur | Activé | Moyen | state, draft |
