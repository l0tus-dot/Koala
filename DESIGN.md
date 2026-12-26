---
name: Koala
description: Générateur de configurations Cisco IOS commentées, local et hors ligne, où chaque VLAN est un brin de fibre de couleur.
colors:
  rail-sapin: "#2f5d50"
  rail-sapin-dark: "#1c3830"
  rail-ink: "#ffffff"
  rail-muted: "#cfe3dc"
  rail-plate: "#ffffff"
  rail-plate-ink: "#2f5d50"
  rail-plate-muted: "#3e5f55"
  accent: "#2f5d50"
  accent-dark: "#8cc7b5"
  bg: "#f5f7f8"
  bg-dark: "#12161a"
  surface: "#ffffff"
  surface-dark: "#1a2026"
  text: "#151a1f"
  text-dark: "#e7ecf0"
  muted: "#5a6672"
  muted-dark: "#9aa6b2"
  border: "#dce2e6"
  border-dark: "#2c353e"
  field-border: "#7d8696"
  field-border-dark: "#737c8e"
  fiber-1-bleu: "#0072ce"
  fiber-2-orange: "#c25e00"
  fiber-3-violet: "#7a4fb5"
  fiber-4-brun: "#8b5a2b"
  fiber-5-rose: "#d6487e"
  fiber-6-ardoise: "#5f6b76"
  fiber-7-jaune: "#8f7000"
  fiber-8-noir: "#1d2330"
  ok: "#1d6b34"
  ok-bg: "#e6f4ea"
  warn: "#8a4b00"
  warn-bg: "#fff4d6"
  danger: "#b3261e"
  danger-bg: "#fdecea"
  switch-tint: "#0b7285"
  router-tint: "{colors.text}"
typography:
  brand:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.2rem"
    fontWeight: 700
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
  title:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.15rem"
    fontWeight: 600
  body:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 600
    letterSpacing: "0.04em"
  hint:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.85rem"
    fontWeight: 400
  port:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    fontFeature: "tnum"
  code:
    fontFamily: "ui-monospace, 'Cascadia Mono', Consolas, monospace"
    fontSize: "0.85rem"
    fontWeight: 400
rounded:
  strand: "2px"
  port: "4px"
  control: "6px"
  group: "8px"
  pill: "999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1rem"
  xl: "1.25rem"
  2xl: "2rem"
components:
  button:
    backgroundColor: "color-mix(in srgb, {colors.accent} 13%, {colors.surface})"
    textColor: "{colors.text}"
    rounded: "4px"
    padding: "0.5rem 1rem"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.surface}"
    rounded: "4px"
    padding: "0.6rem 1.3rem"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "0.4rem 0.6rem"
  rail:
    backgroundColor: "{colors.rail-sapin}"
    textColor: "{colors.rail-ink}"
    padding: "1rem 0.75rem"
  rail-item-current:
    backgroundColor: "{colors.rail-plate}"
    textColor: "{colors.rail-plate-ink}"
    rounded: "{rounded.control}"
    padding: "0.45rem 0.6rem"
  port:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.muted}"
    typography: "{typography.port}"
    rounded: "{rounded.port}"
  code-block:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.text}"
    typography: "{typography.code}"
    rounded: "{rounded.control}"
  badge-ok:
    backgroundColor: "{colors.ok-bg}"
    textColor: "{colors.ok}"
    rounded: "{rounded.pill}"
    padding: "0.05rem 0.5rem"
---

# Design System: Koala

## Overview

**Creative North Star: "La baie de brassage bien tenue"**

Koala est un outil de travail posé à côté de Packet Tracer ou d'une console série. Son monde est celui du câblage réseau propre : le code couleur TIA-598 des fibres optiques et des cordons de brassage. Chaque VLAN du plan d'adressage reçoit un brin de couleur, et ce brin le suit partout : ligne du plan, port du switch, ligne de port d'accès, ligne de configuration générée. L'étudiant suit la couleur du VLAN 20 du plan jusqu'à `switchport access vlan 20`.

Le reste se tient en retrait : neutres froids en clair comme en sombre, aplats sans dégradé, densité d'outil. Un rail vert sapin plein tient la gauche (plan d'adressage, équipements, ajout de switch ou routeur), le formulaire occupe le centre, la configuration générée la droite. La hiérarchie se fait par la graisse et la casse, pas par la couleur. Pas de terminal, pas de costume d'outil de hacker.

Tout est local : police système, aucune ressource distante, l'outil fonctionne hors ligne (PWA et fichier HTML unique).

**Key Characteristics:**
- Rail vert sapin plein à gauche, sélection en plaque claire.
- Un brin de couleur par VLAN, toujours doublé de l'ID du VLAN écrit.
- Façade cliquable de l'équipement en tête du formulaire, puis navigation par catégories à icônes.
- Neutres froids, aplats, hiérarchie par graisse et casse.
- Police système, chiffres tabulaires pour les numéros de port, aucune ressource distante.

## Colors

Neutres froids, un seul vert (le sapin) et huit brins de fibre qui ne servent qu'à désigner un VLAN.

### Primary
- **Vert sapin du rail** (rail-sapin, sombre rail-sapin-dark) : fond plein de la barre latérale. Il porte aussi l'accent (boutons principaux, focus, cases cochées, marque « Koala ») ; en thème sombre l'accent s'éclaircit en vert d'eau pâle (accent-dark) pour rester lisible sur fond sombre.
- **Plaque claire** (rail-plate, texte rail-plate-ink) : l'élément affiché dans le rail (équipement ou plan d'adressage) devient une plaque claire au texte vert sapin, bordée d'un trait doublé. En sombre : plaque #cfe8df, texte #1c3830.

### Secondary
- **Brins de fibre** (fiber-1 à fiber-8 : bleu, orange, violet, brun, rose, ardoise, jaune, noir) : un par VLAN, dans l'ordre du plan, au-delà de 8 la série recommence. Ordre TIA-598 sans vert ni aqua. Orange et jaune sont assombris en clair pour atteindre 3:1. Chaque brin a sa valeur sombre dans `theme.css` (#4c9bea, #f29a3d, #a784db, #b98557, #ec7aa6, #95a3af, #e8c440, #e6e9ef).

### Tertiary
- **Teintes d'équipement** (switch-tint sarcelle, router-tint à la couleur du texte, pour ne pas imiter le brin violet) : seulement dans le pictogramme du type d'équipement et, pour la sarcelle, les noms d'interface dans la configuration. Sur le rail elles passent à la couleur du texte.
- **États** (ok, warn, danger et leurs fonds pâles) : alertes, pastilles d'état, erreurs de champ. Le vert `ok` est le seul autre vert admis.

### Neutral
- **Fond de page** (bg / bg-dark) : fond de l'application, des blocs de code et du panneau de ports.
- **Surface** (surface / surface-dark) : formulaire, colonne de configuration, cases de port.
- **Encre** (text / text-dark) et **gris d'aide** (muted / muted-dark) : texte, aides, libellés, numéros de ligne.
- **Filet** (border / border-dark) : séparations et cadres de groupe. **Bordure de champ** (field-border) : contour des champs, 3:1 sur fond et surface.

### Named Rules
**The Green Belongs To The Rail Rule.** Le vert est réservé au rail (et à l'accent qui en découle) et aux succès. Aucun brin, aucune coloration de code, aucune décoration n'est verte ou aqua.

**The Strand Is Always Labelled Rule.** Un brin ne porte jamais seul l'information : l'ID du VLAN est écrit à côté ou dessous (sous le brin du port, dans la cellule ID du plan, dans la commande de la ligne). La couleur aide à suivre, le texte fait foi.

**The Strand Hues Are Spent Rule.** Les teintes des brins ne servent qu'aux VLAN. La coloration de la configuration générée reste hors de ces teintes : mots-clés en encre et en graisse 600, adresses en encre, commentaires en gris italique, seules les interfaces gardent la sarcelle.

## Typography

**Display Font:** police système (system-ui, -apple-system, Segoe UI, Roboto, sans-serif)
**Body Font:** la même
**Label/Mono Font:** ui-monospace, Cascadia Mono, Consolas (configuration générée uniquement)

**Character:** une seule famille système, sans police embarquée ni chargée ; la voix vient de la graisse (400, 600, 700) et de la casse, pas de la taille.

### Hierarchy
- **Brand** (700, 1.2rem, -0.01em) : le symbole et le nom « Koala » dans la barre du projet, couleur d'accent.
- **Headline** (600, 1.25rem) : titre du plan d'adressage.
- **Title** (600, 1.15rem, 1.05rem en étroit) : nom de l'équipement en tête du formulaire.
- **Body** (400, 1rem, interligne 1.45) : champs, libellés, texte courant.
- **Label** (600, 0.8rem, capitales, 0.04em, gris d'aide) : titres de colonne (« Équipements ») et en-têtes de tableau (sans capitales).
- **Hint** (400, 0.85rem ; 0.78rem pour les mentions secondaires) : aides, modèle d'équipement, notes.
- **Port** (600, 0.75rem, chiffres tabulaires) : numéros de port ; ID sous le brin en 0.68rem.
- **Code** (monospace, 0.85rem ; 0.78rem ou 1rem au choix de l'utilisateur) : configuration générée.

### Named Rules
**The Tabular Figures Rule.** Les numéros qui s'alignent en colonnes (ports, ID de VLAN) utilisent les chiffres tabulaires (`font-variant-numeric: tabular-nums`).

**The System Font Rule.** Aucune police distante ni embarquée : la pile système suffit et garde l'outil hors ligne.

## Layout

Trois colonnes, chacune avec son propre défilement : rail (13 à 16rem), formulaire (au moins 22rem, 2fr), configuration (au moins 22rem, 1fr). La configuration reste visible pendant la saisie. Vue plan : le plan remplace formulaire et configuration. À partir de 111rem (1776px), la colonne du formulaire s'arrête au formulaire (62rem ; 52rem et 1.35fr sans « Ajustement à la place disponible ») et à ses deux marges, qui passent de 1.25 à 2.5rem, et la configuration prend le reste, contenu limité à 60rem : pas de vide entre les deux. Les seuils sont en rem, pour suivre la taille de police du navigateur. Vers 71.875rem (1150px) le rail passe à 13.5rem ; sous 56.25rem (900px) les zones s'empilent (rail, formulaire, configuration) et la page défile d'un bloc, avec un lien de retour au formulaire.

Deux séparateurs (invisibles au repos, trait d'accent au survol, au focus et pendant le réglage) règlent la largeur du rail (13 à 24rem) et du formulaire (au moins 20rem) ; la configuration prend le reste, jamais moins de 18rem. Formulaire réglé à la main : les contenus remplissent leur zone (plus de limite à 62 et 60rem) et la marge reste à 1.25rem. Double-clic ou Entrée : largeur automatique. Le réglage est retenu dans le navigateur ; en écran étroit, les séparateurs disparaissent.

Densité d'outil : zones à 1rem 1.25rem de marge, groupes de champs à 0.6rem 0.8rem, lignes répétées (ports, trunks, routes) en grille auto-fit de colonnes d'au moins 8.5rem. Le rail, le plan et le panneau de ports s'adaptent à leur propre largeur (requêtes de conteneur), pas à la fenêtre. Texte du plan limité à 60rem.

Cibles d'au moins 24px, 44px sur écran tactile. Exception : les séparateurs (20px, 32px au doigt), limités aux marges pour ne couvrir aucun bouton ; et les ports de la façade à 320px de large (32 à 40px de large, 47px de haut).

### Named Rules
**The Fixed Columns Rule.** La configuration générée a sa colonne et son défilement à elle ; elle ne passe sous le formulaire qu'en écran étroit, ou si les Paramètres la placent dessous ou la masquent.

## Elevation & Depth

Plat. Aucune ombre portée : la profondeur vient du contraste des aplats (rail plein, surface blanche, fond gris froid) et des filets d'1px. Les seules `box-shadow` sont des traits intérieurs : le trait doublé de la plaque sélectionnée (`inset 0 0 0 1px`) et le brin en marge (`inset 4px 0 0`).

### Named Rules
**The Flat Plates Rule.** Aplats sans dégradé ni ombre. Les motifs du contenu sont fonctionnels : brin rayé du trunk, brin hachuré du port éteint.

**The Background Nature Rule.** Seule exception : les décorations (`Decor.svelte`, paramètre « Décorations »). Gravées ou découpées dans la couleur du fond, en bas à droite, au pied du rail et à côté du titre ; toujours derrière le contenu, sans animation, absentes sur écran étroit et en contraste renforcé. Si l'œil les voit avant le contenu, elles sont trop fortes.

## Shapes

Coins légers et réguliers : 2px pour les brins, 4px pour les cases de port, 4px pour les boutons, 6px pour champs, blocs de code et plaques, 8px pour les groupes de champs, pastille entière pour les badges d'état. Les brins sont des barres : 4px de large en marge des lignes (plan, ports d'accès, configuration), 6px de haut sous les numéros de port.

## Components

### Inputs / Fields
- **Style :** surface, bordure de champ (3:1), 6px, 0.4rem 0.6rem. Libellé toujours visible au-dessus ou à côté.
- **Focus :** anneau d'accent de 3px.
- **Erreur / avertissement :** encart pleine largeur sous le champ, fond danger ou warn pâle, 6px, 0.85rem.

### Navigation (rail vert sapin)
- **Style :** fond sapin plein ; le rail redéfinit pour lui-même les variables du thème (texte clair, filets et survols translucides, focus clair), ses composants n'ont rien à savoir.
- **Repos :** vues et cartes sans cadre ni fond ; survol en filet et fond translucides.
- **Affiché :** plaque claire, texte sapin, trait doublé (2px) : une forme pleine, pas une simple teinte. En couleurs forcées, un contour Highlight la remplace.
- **Vues (Plan d'adressage, Schéma, Configurations, Tests) :** en tête du rail. De l'une à l'autre, la plaque claire glisse (`slidePlate`).
- **Écran étroit (sous 900 px) :** les quatre vues sur une ligne, les équipements en grille ; le travail choisi vient à l'écran s'il est trop bas.
- **Dock (réglage « Disposition des boutons ») :** la même navigation dans une rangée centrée en bas, qui ne recouvre rien. Sous 900 px de large (et si la fenêtre fait au moins 700 px de haut), elle est fixée en bas ; « Équipements » ouvre la liste au-dessus.
- **État d'un équipement :** un signe (`StateMark`) : coche, ou triangle avec le nombre ; rien quand il n'y a rien à dire. Le détail est dans l'infobulle et lu par les lecteurs d'écran.

### Barre du projet : le surligneur (signature)
Les actions sont des mots en gras, sans boîte (`MarkerButton`). Un trait de surligneur vert pâle, au tracé irrégulier, les marque comme dans un cours.

- **Survol, focus, ouvert (`aria-expanded`) :** le trait se tire de gauche à droite (`--motion-base`). Focus : l'anneau d'accent en plus.
- **Ordre :** sortir du projet (Accueil, Ouvrir), le projet (nom, Enregistrer, alertes), l'application (Paramètres, au bout). Variante « menu Koala » : Accueil, Ouvrir et Paramètres sous le nom Koala.
- **Hauteur fixe :** une alerte qui arrive ne fait pas bouger la barre, et la liste des alertes s'ouvre par-dessus la page (filet, sans ombre). Échap, un clic à côté ou le focus qui sort la referme (`dismiss`).
- **Action en attente (`main`, une seule : « Enregistrer ») :** surlignée et marquée d'un point tant que le projet a changé depuis son dernier enregistrement, au repos sinon ; son infobulle le dit aussi. Le survol repasse une seconde couche, plus soutenue.
- **Appui :** seconde couche et descente d'1px.
- **« Afficher les alertes » :** plus petit, souligné au repos pour se distinguer du résumé à sa gauche.
- **Couleurs :** `--marker` et `--marker-2`, reprises par les choix des Paramètres. Animations réduites : mêmes états, sans mouvement.

Les boutons du contenu gardent le style « Boutons ».

### Façade (signature)
Entrée du formulaire d'un switch comme d'un routeur : un bouton par port, dans l'état que la configuration écrit. Un clic ouvre ses réglages à la place de la catégorie ; Maj, Ctrl ou « Plusieurs ports » en choisissent plusieurs, flèches au clavier. Choisi : contour de 3px et fond teinté, plus `aria-pressed`. Erreur : triangle dans le coin du port. Légende limitée aux signes présents. Blocs de 12 ports sur deux rangées comme un 2960 (l'un sous l'autre si la zone est étroite), uplinks Gi à part ; un routeur écrit l'adresse IP sous chaque interface. Chaque case : numéro en haut, brin au milieu, marque dessous (ID du VLAN, T trunk, R port routé, × rangé éteint). Port libre : brin en pointillés et numéro en gris ; trunk : brin rayé encre ; port routé : brin creux ; port éteint : brin hachuré. Chaque case est lue en entier par les lecteurs d'écran.

### Navigation par catégories
Onglets verticaux à icônes (tuiles sur une à deux colonnes sous 42rem), une seule catégorie dans la page. À droite de chaque nom : coche (configuré), rond (vide), nombre et triangle (erreurs, avertissements), lus aussi par les lecteurs d'écran. Ouverte : plaque pleine accent. Au-dessus, la recherche d'un réglage par son nom ou sa commande Cisco. Aucune section dépliante dans le formulaire.

### Menus et recherches

Une seule famille, deux styles au choix (Paramètres, `data-fields`), réunis à la fin de `theme.css`. « Phrase », par défaut : mots d'accent soulignés de pointillés ; une règle d'ACL se lit d'une traite. « Surligneur » : un trait sous le champ, le surligneur derrière ce qui est actif. Les menus restent de vrais `<select>` (`appearance: base-select`, liste du système ailleurs), avec le brin du VLAN devant son nom. Les recherches passent par `SearchField` : touche « / », Échap ou ✕ pour effacer, mots trouvés marqués, jamais de loupe.

### Boutons
Une famille, dix rôles, tout dans `theme.css`. **La nature de l'action donne la forme, son importance le remplissage, le contexte la taille, sa fréquence la discrétion.** Geste commun au survol : un trait qui passe de gauche à droite. Pour un bouton nouveau, chercher son rôle dans ce tableau ; un composant ne redéfinit ni marge intérieure ni taille de texte.

| Rôle | Classe | Forme, puis survol | Exemples |
|---|---|---|---|
| Décider : l'étape que l'écran attend, **une seule par écran** | `primary` | plaque sapin pleine ; le surligneur la recouvre | Copier, Calculer, Suivant, Tout télécharger |
| Produire autre chose | aucune | plaque pâle ; trait sapin au pied | Télécharger .txt, Assistant VLSM, Exporter |
| Agir sur une ligne ou un bloc | `quiet` | mot souligné ; surligné | Copier un bloc, Remettre, Afficher, Utiliser |
| Aller ailleurs, sans rien modifier | `go`, et `back` pour revenir | mot et pointe ; la pointe avance | Modifier, Revenir au projet, Passer en projet complet |
| Ajouter | `add`, avec `<span class="plus">+</span>` | pointillés à la place de la ligne qui va arriver ; trait plein et fond vert | + VLAN, + Règle. Dans le menu vert (+ Switch, + Routeur) : `rail-add`, pointillés simples sans pastille |
| Retirer | `remove` | mot gris ; raturé en rouge, et sa ligne se teinte | Retirer, Supprimer, Tout rétablir, Tout effacer |
| Détruire | `danger` | plaque rouge, seulement dans une confirmation, **avec le nom de l'objet** | Supprimer SW1 |
| Renoncer | `cancel` | mot gris ; fond gris | Annuler, Garder, Passer, Fermer l'assistant |
| Basculer | attribut `aria-pressed` | case ; pleine et fond surligné si actif | Plusieurs ports, Explications, Détails des réseaux |
| Outil au carré | `icon-btn` (32px) | icône grise sans cadre ; fond surligné. `aria-label` répété en `title` | Monter, Descendre, Fermer |

- **Taille :** `small` à la hauteur d'un champ (34px) ; au doigt, 44px au moins.
- **États :** focus en anneau d'accent de 3px décalé de 2px ; appui d'1px vers le bas et teinte plus foncée ; désactivé à 50 %, sans survol. Aucune action n'attend le réseau : pas d'état de chargement.
- Les boutons de la barre du projet gardent leur surligneur (`MarkerButton`). Cartes, onglets, ports et plaques du rail sont de la navigation, pas des boutons d'action.
- Un libellé long ne va pas dans la grille `.entry`, qui le coince dans une colonne : `.actions`.

### Choix accolés
Deux à quatre options courtes (modèle, usage d'un port, rôle NAT, taille de clé) : boutons radio accolés dans un cadre de 8px, surligné et gras pour l'option choisie (la plaque pleine est réservée à « Décider »). Au-delà, ou si les libellés sont longs, une liste.

### Brin en marge
Barre de 4px à gauche de la ligne (`inset 4px 0 0`) : cellule ID du plan, ligne de port d'accès, ligne de configuration. Sur la configuration, la strophe entière (ligne de tête et lignes indentées) prend le brin du VLAN qu'elle cite seul ; commentaires et trunks n'en ont pas. Le brin est continu d'une ligne à l'autre et ne change pas le texte copié.

### Bulle de détails d'un VLAN
Au survol ou au focus clavier de tout ce qui représente un VLAN dans le formulaire (attribut `data-vlan`) : nom, réseau, adresses, plage, passerelle, masque, diffusion. Fond surface, bordure de champ, brin du VLAN à gauche, sans ombre ; au-dessus de l'élément. Un nouveau contrôle qui montre un VLAN porte `data-vlan`.

### Options de la configuration
Une seule ligne repliable « Options » (filet, 6px, flèche de dépliage) qui rappelle les options changées. Deux groupes : ce qui change le texte copié, ce qui ne change que l'écran. Une nouvelle option va dans l'un des deux, jamais en bouton à part ; une option sans effet sur l'équipement affiché n'apparaît pas.

La page « Configurations » (barre de gauche, projet complet) reprend ce panneau avec deux groupes de plus : les blocs à inclure partout (pastilles ; à moitié pleine quand le bloc est exclu sur une partie seulement des équipements qui l'ont) et le nombre de fichiers. Les équipements y sont côte à côte sur grand écran, repliés à l'arrivée dès qu'il y en a plusieurs ; copier et télécharger restent visibles. « Tout télécharger » n'existe que là.

### Page « Paramètres »
Trois zones : rail vert des catégories (avec le nombre de réglages changés), réglages, puis l'aperçu et la liste des changements. Une catégorie à la fois ; une recherche montre les réponses de toutes.

**Un réglage est une phrase.** Deux niveaux nets : son nom, grand et gras, sur sa ligne ; dessous, une phrase grise que le choix termine (« Koala s'affiche **en sombre** »). Chaque choix porte un trait de surligneur à main levée, gris s'il est libre, vert et gras s'il est pris : jamais d'interrupteur, les deux issues d'un oui ou non sont écrites. Curseur appliqué en relâchant ; vignettes pour les décorations.

**L'aperçu** (`SettingsPreview.svelte`) est Koala en miniature, dessiné avec les réglages en cours : la zone que change le réglage survolé ou au focus est entourée, et sa valeur comparée à celle d'origine. Très grand écran : aperçu et changements côte à côte. Sous 68rem : l'aperçu se réduit et reste collé en haut, les changements passent à la fin.

**Rétablir** revient toujours à la valeur d'origine, et la nomme : « Remettre « comme l'ordinateur » » sous un réglage changé, « Remettre » dans la liste. « Annuler » suit chaque remise et disparaît dès qu'un autre réglage change. « Tout rétablir » liste ce qui va changer avant de le faire.

Une option nouvelle s'ajoute dans `settings-list.ts` avec sa phrase (`say`, et `on` / `off` pour un oui ou non) ; la page en découle.

Thème : `data-theme` sur la page, toujours posé (clair ou sombre). `data-contrast='high'` : textes à 7:1, bordures de champ à 4,5:1. La taille du texte change la taille de la racine et décale d'autant les seuils « écran étroit ».

### Bloc de configuration
Case « Inclure » (sans mot visible), titre du bloc, « Copier » discret, explication repliable, puis le code sur fond `bg`, filet, 6px. Numéros de ligne en CSS (hors du texte copié). Bloc exclu : estompé, titre barré, trait pointillé à gauche.

### Schéma du réseau
Le réseau dessiné et modifiable (`src/ui/schema/`). C'est une projection du projet : rien n'y est stocké à part, sauf la place (`pos`) et la zone d'un équipement. Toute modification passe par `edit()`, donc par l'historique et l'enregistrement.
- **Équipement** : plaque de 200 × 80, switch en boîtier, routeur en galet. La forme et le pictogramme disent le type. Nom de plus de 13 caractères : deux lignes, à la place du modèle.
- **Câble** : gaine à brins pour un trunk (un brin par VLAN, quatre au plus), un seul brin pour un port d'accès, deux traits pour un câble routé, pointillé s'il est incomplet. Les VLAN sont écrits dessus ; à plusieurs entre deux équipements, les câbles s'écartent et les étiquettes du bord se mettent à côté.
- **Calques**, du fond vers le dessus : cadres des zones, câbles et étiquettes de VLAN, équipements, noms des zones. L'ordre est défini une seule fois, en tête du style de `SchemaCanvas.svelte` (`--layer-*`).
- **Zones** : contour vert continu de 2px, fond à peine teinté ; seul le nom, posé sur le contour, reçoit la souris et choisit le groupe. `zones.ts` place noms et étiquettes ensemble : ils ne se recouvrent pas tant qu'il reste de la place. Survol : fond plus marqué et nom surligné ; choisie : nom plein et contour doublé.
- **Niveaux de détail** (`data-lod`) : de loin, formes, câbles et noms de zones ; plus près, noms et alertes ; au plus près, modèle, fonctions, VLAN et ports. Au-delà de six câbles, les ports d'un équipement n'apparaissent que sur le câble regardé.
- **Regarder** : survol ou choix mettent en avant les câbles concernés, le reste s'estompe (le contenu, pas le fond). Un équipement isolé n'estompe rien.
- **Tirer un câble** : les arrivées possibles prennent un contour pointillé ; la bulle nomme les deux équipements, ou dit pourquoi c'est refusé. Lâché dans le vide, il propose l'équipement à créer là.
- **Câble en brouillon** (`draft.ts`, `DraftCard.svelte`, commun aux deux vues) : créer un câble, ou changer ses ports ou son usage, n'écrit rien avant « Confirmer ». Tracé vert en pointillés, carte à contour pointillé près du câble, l'ancien câble estompé. Aucun port n'est choisi d'office ; les ports occupés sont grisés et disent à quoi ils sont reliés. Clic ailleurs, Échap, autre vue ou autre équipement l'abandonnent ; zoomer ou déplacer la vue, non.
- **Panne simulée** : hachures, câbles en pointillé et mot « Coupé », jamais la couleur seule.
- **Mouvement** : `--motion-travel` (520 ms) pour ce qui traverse le schéma, 0 en mouvement réduit. Les points qui défilent sur un câble ne servent qu'à un chemin demandé.
- **Image exportée** : redessinée en SVG (`export-image.ts`) avec la géométrie de l'écran (`cable.ts`) et les couleurs du thème ; toute retouche de l'un se reporte dans l'autre.

#### Vue « Ports »
Seconde vue du même schéma, choisie en haut à gauche du tableau et retenue dans le navigateur (`koala:schema`). Chaque vue garde ses places (`pos`, `facePos`) : une façade est bien plus large qu'une plaque. Géométrie et trajets dans `face.ts`, partagés par l'écran, « Organiser » et l'image exportée.
- **Façade** : nom à gauche, ports à droite, dans l'ordre et les blocs de la façade du formulaire (`faceBlocks`). Port occupé : plein ; libre : creux, avec le brin de couleur de son VLAN ; câble sans port connu : emplacement « ? » en pointillé, jamais un port choisi à la place de l'utilisateur.
- **Câble** : part du bord du port, passe entre deux colonnes s'il doit traverser l'autre rangée, quitte la façade à la verticale. Liseré de la couleur du fond aux croisements. Trunk : tresse aux couleurs de ses VLAN.
- **Lire** : survol d'un port ou d'un câble, « SW1 port Fa0/3 → R1 port Gi0/1 » ; le câble et ses deux ports ressortent. Cliqué, la phrase reste en bas et dans le panneau.
- **Relier** : glisser d'un port libre à un autre, ou cliquer l'un puis l'autre. Pendant le geste, seuls les ports qui vont ensemble restent nets ; un port occupé est refusé avec sa raison.
- **Types d'équipement** : le menu de gauche, les outils du schéma et le filtre lisent `DEVICE_KINDS` (`devices.ts`).

### Onglet « Tests »
Un tableau (`src/ui/tests/`) : ce que l'étudiant attend, ce que Koala prévoit. Verdict en signe et en mot (« ✗ non conforme »), jamais la couleur seule. Vide : une phrase, « + Test » et les propositions.
- **Koala ne répond jamais à la place de l'étudiant** : aucune réponse cochée d'office, et une proposition ne montre son résultat qu'une fois la réponse donnée.
- **« Et si… »** suppose une panne sans rien enregistrer ; un test touché porte le mot « change ».
- **Rapport imprimé** : seul sur la feuille, couché, noir sur blanc quel que soit le thème ; il n'existe dans la page que pendant l'impression.

### Relier un câble depuis un formulaire
Une phrase (`LinkPicker.svelte`) : « Gi0/1 est relié à [R1] sur [Gi0/0] ». Aucun port d'office : l'équipement choisi attend, « Pas encore enregistré », et l'ancien câble reste jusqu'au choix du port (Échap abandonne). Choisir le port écrit les deux bouts, avec les règles du schéma (`plug.ts`, `link-edit.ts`) ; « rien » débranche et garde les réglages. Une ligne discrète dit ce qui a été écrit en face. Un refus donne sa raison et ne change rien.

### Badges d'état
Pastille entière, 0.78rem graisse 600, bordure de la couleur du texte, fond pâle de l'état (ok, warn, danger).

## Ce qui se voit, ce qui se demande

Chaque écran répond à une question, avec une seule action principale (bouton plein).

- **Visible :** ce qu'on remplit, ce qu'on copie, ce qui bloque.
- **À la demande, en un clic :** valeurs calculées (« Détails des réseaux »), conseils (« Avant de coller »), options, explications, catégories de réglages. Un message arrive au moment utile : l'avertissement sur les mots de passe suit le téléchargement.
- **Une seule fois :** une erreur est comptée dans la barre, marquée à son endroit, expliquée sous son champ. Le même avertissement sur plus de trois VLANs est écrit une fois au-dessus du tableau, avec un triangle par ligne.
- **Lignes répétées :** aide sur la première ligne (`.same-rows`), intitulés aussi quand les colonnes sont fixes (`.one-head`). Chaque champ garde son nom accessible complet.
- **Rien à signaler, rien à écrire :** pas de badge « Prêt », pas de phrase qui répète un bouton. Un champ vide permis le dit par « facultatif », pas par une phrase dessous.
- **Détail replié :** son titre dit ce qu'il contient (« Adresses exclues 172.16.0.193 à 172.16.0.199 »). Il s'ouvre seul s'il porte une alerte ou si la recherche y mène.
- **Alertes :** rangées par endroit, erreurs d'abord ; au-delà de six, seul le premier endroit en erreur est ouvert, et rien ne s'ouvre ni ne se ferme tout seul ensuite.
- **Orange et rouge :** avertissement et erreur seulement, jamais une simple information.
- **Mise en page stable :** place de la barre de défilement toujours réservée (`scrollbar-gutter`).

## Mouvement

Un mouvement explique un changement d'état, répond au geste tout de suite et se laisse interrompre. L'état de l'application n'attend jamais la fin d'une animation.

- **Durées et courbes** (`theme.css`) : `--motion-fast` (réponse), `--motion-base` (changement d'état), `--motion-slow` (déplacement), `--motion-step` et `--motion-step-max` (cascade), `--ease-out`, `--ease-spring`. Aucune durée écrite dans un composant.
- **Mouvement réduit** : ces durées valent 0, en CSS comme dans `motion.ts`. Pas de règle `prefers-reduced-motion` par composant pour ce qui les utilise.
- **Briques** (`src/ui/motion/`) : `motion.ts` (cascade, accordéon, secousse, halo, glissement vers une nouvelle place), `swipe.ts` (glisser de côté pour supprimer), `reorder.ts` (glisser pour déplacer), `ToastStack.svelte` et `toasts.svelte.ts` (messages empilés), `CopyLabel.svelte`, `Ticker.svelte`, `shared.svelte.ts` (d'une vue à l'autre).
- **Suppression sans question** seulement si elle s'annule ; sinon, une confirmation.
- **Pas de texte brouillé** : tout texte de Koala se lit tout de suite, et l'effet évoque un terminal.

## Do's and Don'ts

### Do:
- **Do** donner à chaque VLAN le brin `--fiber-N` de son rang dans le plan (fonction `fiberOf`), le même partout.
- **Do** écrire l'ID du VLAN à côté ou sous chaque brin.
- **Do** distinguer les états de port par la forme du brin (plein, pointillé, rayé, creux, hachuré), pas seulement par la couleur.
- **Do** marquer l'élément affiché du rail par la plaque claire et son trait doublé.
- **Do** garder les numéros de port et d'ID en chiffres tabulaires.
- **Do** rester sur la pile système et les ressources locales.

### Don't:
- **Don't** utiliser le vert ou l'aqua pour un brin ou un code : le vert est au rail et aux succès.
- **Don't** reprendre une teinte de brin pour la coloration de la configuration ou pour un autre sens.
- **Don't** laisser un brin sans ID écrit à côté.
- **Don't** ajouter dégradé, ombre portée ou texture décorative ailleurs que dans `Decor.svelte`.
- **Don't** charger une police, une image ou un script distant.

### Première visite (préconfiguration)

- Le panneau vert (`Hero.svelte`) est celui de l'accueil, au titre près : il dit ce que fait Koala et ne bouge pas jusqu'à l'accueil.
- Deux étapes, une question chacune. On n'y demande que ce qui se comprend sans avoir vu l'application : l'usage, puis le thème et la taille du texte. Tout le reste est dans les paramètres.
- « Passer » n'est qu'à la première étape ; à la seconde, « Commencer » suffit, sans rien toucher.

### Exemples de l'accueil

- « Voir un exemple » déplie sa liste sur place, comme « Un seul équipement » ; le bouton ne bouge pas.
- Trois niveaux, puis la taille (Petit : 2 équipements au plus, Moyen : 6 au plus, Grand). Pas de filtre : la liste tient d'un regard.
- La vignette est le vrai schéma du projet en miniature (rond : routeur, rectangle : switch), jamais un dessin à part.
- Un nouvel exemple s'ajoute dans `src/ui/examples.ts` ; `tests/ui/examples.test.ts` refuse une alerte, un câble incomplet ou un mauvais rang.
