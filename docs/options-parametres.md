# Options possibles pour la page « Paramètres »

Liste établie le 13/12/2026. Les numéros sont ceux de la proposition d'origine.

**Déjà en place (24)** : 2, 3, 8, 9, 10, 15, 23, 26, 31, 32, 33, 46 à 52, 55, 56, 57, 59, 65, 67.

**En réserve (43)** : les tableaux ci-dessous. Pour en ajouter, il suffit de donner les numéros, par exemple « ajoute 1, 7 et 16 ».

Techniquement : une entrée dans `src/ui/settings-list.ts`, puis lire `settings.<identifiant>` là où l'option agit. La page, l'enregistrement, la recherche, la réinitialisation, l'export et l'import suivent tout seuls.

## Menu et navigation

| N° | Option et effet | Contrôle | Défaut | Effort | Fichiers |
|---|---|---|---|---|---|
| 1 | Position du menu : à gauche ou à droite | Liste | Gauche | Moyen | Workspace, PaneSplitter |
| 4 | Détails sous chaque équipement : modèle, état | 2 interrupteurs | Affichés | Faible | DeviceList |
| 5 | Traits de couleur des VLAN dans le menu | Interrupteur | Affichés | Faible | Workspace |
| 6 | Rappel « Alt + ↑/↓ » sous la liste | Interrupteur | Affiché | Faible | DeviceList |
| 7 | Ordre de Plan, Configurations et Équipements | Glisser-déposer et boutons ↑ ↓ | Ordre actuel | Moyen | Workspace |
| 11 | Ordre des catégories d'un équipement (SSH, VLAN, ACL…) | Glisser-déposer et boutons ↑ ↓ | Ordre actuel | Moyen | devices, SectionNav |
| 12 | Masquer des catégories. Une catégorie remplie ou en erreur doit rester visible | Cases | Toutes visibles | Moyen | devices, SectionNav, setting-index |
| 13 | Catégorie ouverte en premier : automatique ou Général | Liste | Automatique | Faible | devices, DeviceForm |
| 14 | Style des catégories : icône et texte, ou texte seul | Liste | Icône et texte | Faible | SectionNav |

## Apparence

| N° | Option et effet | Contrôle | Défaut | Effort | Fichiers |
|---|---|---|---|---|---|
| 16 | Couleur principale : vert sapin et quelques teintes vérifiées | Pastilles | Vert sapin | Moyen | theme |
| 17 | Couleur du menu : vert ou neutre | Liste | Vert | Faible | theme |
| 18 | Couleurs des VLAN : fibre, adaptées au daltonisme, ou aucune | Liste | Fibre | Moyen | theme, fibres |
| 19 | Police de l'interface, parmi celles du PC | Liste | Système | Faible | theme |
| 20 | Police de la configuration | Liste | Actuelle | Faible | DeviceConfig |
| 21 | Espacement : compact, normal, aéré. Plus de 280 espacements écrits en dur à reprendre d'abord | Liste | Normal | Élevé | theme et presque tous les écrans |
| 22 | Coins : droits, normaux, arrondis. Une quarantaine de valeurs à centraliser d'abord | Liste | Normaux | Moyen | theme et divers écrans |

Les options 16 à 18 devront céder la place au contraste renforcé (32) quand il est activé.

## Contenu et disposition

| N° | Option et effet | Contrôle | Défaut | Effort | Fichiers |
|---|---|---|---|---|---|
| 24 | Largeur du formulaire (se règle déjà en glissant son bord) | Curseur | Automatique | Faible | panes, Workspace |
| 25 | Façade cliquable de l'équipement | Interrupteur | Affichée | Faible | DeviceForm |
| 27 | Délai avant la bulle d'un VLAN. Dépend de 26 | Curseur | 0,5 s | Faible | bubble.ts (VLAN_BUBBLE_DELAY) |
| 28 | Plage, masque et diffusion sous chaque VLAN du plan | Interrupteur | Affichés | Faible | PlanPanel, PlanVlanList |
| 29 | Boutons d'aide ronds | Interrupteur | Affichés | Faible | HelpTip |
| 30 | Phrases d'aide grises. Séparer d'abord les conseils des consignes importantes (19 fichiers) | Interrupteur | Affichées | Moyen | formulaires |

## Accessibilité

| N° | Option et effet | Contrôle | Défaut | Effort | Fichiers |
|---|---|---|---|---|---|
| 34 | Cadre du champ actif plus épais | Interrupteur | Désactivé | Faible | theme |
| 35 | Grands boutons, même à la souris | Interrupteur | Écran tactile seulement | Faible | theme |
| 36 | Lettres et lignes plus espacées | Interrupteur | Désactivé | Moyen | theme |

## Nombres, alertes et raccourcis

| N° | Option et effet | Contrôle | Défaut | Effort | Fichiers |
|---|---|---|---|---|---|
| 37 | Grands nombres : 65 534 ou 65534 | Liste | Avec espace | Faible | VlanDetails |
| 38 | Liste des alertes ouverte d'office à l'ouverture d'un projet | Interrupteur | Fermée | Faible | state, AlertBanner |
| 39 | Afficher les avertissements, ou les erreurs seulement | Liste | Tout | Moyen | state, devices |
| 40 | Nouvelle alerte : en quittant le champ, ou pendant la frappe | Liste | En quittant le champ | Faible | state |
| 41 | Confirmer avant de copier ou télécharger avec des erreurs | Interrupteur | Activé | Faible | config-export |
| 42 | Raccourci Alt + ↑/↓ entre équipements | Interrupteur | Activé | Faible | Workspace |
| 43 | Nouveaux raccourcis : enregistrer, ouvrir, copier | Interrupteur | Désactivé | Moyen | App, ProjectBar |
| 44 | Choisir soi-même les touches. Dépend de 42 et 43 | Saisie de touches | Touches d'origine | Élevé | Nouveau module |
| 45 | Verrouiller la largeur des colonnes | Interrupteur | Libre | Faible | PaneSplitter |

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
