# Logo Koala : guide d'usage

**L'idée :** le koala dort, les yeux fermés, pendant que Koala écrit la configuration pour toi.

![Logo horizontal](horizontal/koala-horizontal-mono-2f5d50-1200.png)

## Les versions

| Version | Fichier | Quand l'utiliser |
|---|---|---|
| Horizontale | `masters/koala-horizontal.svg` | En-tête de l'application, documents, diapositives |
| Empilée | `masters/koala-stacked.svg` | Couvertures, affiches, formats carrés |
| Symbole seul | `masters/koala-symbol.svg` | Quand le nom « Koala » est déjà écrit à côté, avatars |
| Symbole petite taille | `masters/koala-symbol-small.svg` | Uniquement en dessous de 48 px (onglet, icône) |
| Nom seul | `masters/koala-wordmark.svg` | Quand le symbole est déjà présent ailleurs sur la page |

Chaque version existe en vert (`-mono-2f5d50`), en noir (`-black`) et en blanc (`-white`, pour les fonds foncés), en SVG et en PNG,
sauf la version petite taille : elle n'existe qu'en master et dans les icônes du dossier `web/`.
Les lettres de « koala » sont dessinées pour le logo : elles ne viennent d'aucune police, il n'y a donc pas de licence à acheter.

## Couleurs

| Nom | HEX | RVB | CMJN (approx.) | Rôle |
|---|---|---|---|---|
| Eucalyptus | `#2F5D50` | 47 93 80 | 49 0 14 64 | Couleur du logo |
| Feuille | `#E3EFE7` | 227 239 231 | à convertir par l'imprimeur | Fond des icônes et des tuiles |
| Blanc | `#FFFFFF` | 255 255 255 | 0 0 0 0 | Logo inversé sur fond foncé |

Pour l'impression, faites valider l'équivalent Pantone par l'imprimeur sur nuancier : il n'est pas calculé ici.

Contrastes mesurés : Eucalyptus sur blanc 7,5:1, Eucalyptus sur Feuille 6,3:1 (au-dessus du seuil de 4,5:1).
Sur un fond très foncé, l'Eucalyptus ne ressort pas (2,4:1) : utilisez le logo blanc.

## Espace libre et tailles minimales

- **Espace libre :** autour du logo, laissez vide au moins la largeur d'une demi-oreille du koala.
- **Symbole :** version normale à partir de 48 px ; en dessous, version petite taille (minimum 16 px).
- **Logo horizontal :** au moins 96 px de large à l'écran, 25 mm à l'impression.

## Fonds autorisés

- Blanc, Feuille, gris très clair : logo Eucalyptus ou noir.
- Eucalyptus, noir, photo sombre : logo blanc.
- Le visage et l'intérieur des oreilles sont de **vrais trous** : ils prennent la couleur du fond. C'est voulu.

## À ne pas faire

- Ne pas déformer (étirer ou écraser), ni pencher le logo.
- Ne pas changer la couleur en dehors de la palette, ni ajouter ombre, dégradé ou contour.
- Ne pas ouvrir les yeux du koala ni lui ajouter une bouche : les yeux fermés sont l'idée.
- Ne pas récrire « koala » avec une police : utiliser le fichier fourni.
- Ne pas utiliser la version petite taille au-dessus de 48 px.

## Icônes web et application

Le dossier `web/` contient `favicon.ico`, `favicon.svg`, les PNG 16/32/48, `apple-touch-icon.png`, `icon-192.png`,
`icon-512.png`, `maskable-512.png`, un `site.webmanifest` et `head-snippet.html` (les lignes à mettre dans la page).
L'icône d'application est le koala Eucalyptus sur une tuile Feuille.
Les chemins sont relatifs (`./favicon.ico`…) : déposez ces fichiers dans le même dossier que la page qui les cite.

## Notes de remise

- **Tests faits :** rendu à 16, 24, 32, 64 px ; noir seul ; blanc sur fond foncé ; audit des fichiers (98-99/100, ni texte vivant, ni trait, ni image intégrée).
- **Contrôles automatiques :** `make_kit.py` vérifie que les oreilles ne touchent pas le visage, que leurs trous restent hors de la tête (sinon les trous se rempliraient) et que les yeux ne frôlent pas le nez.
- **Reste à faire :** recherche d'antériorité de marque (registres de marques, recherche d'image inversée) avant tout usage public ; validation Pantone par l'imprimeur.
- **Refaire les fichiers :** depuis `design/logo`, lancer dans l'ordre `python make_kit.py` (masters),
  `python make_exports.py` (variantes et icônes ; copie aussi `favicon.svg`, `icon-192.png`, `icon-512.png` et `maskable-512.png` dans le dossier `public/` de l'application) et `python make_board.py` (planche). Les deux derniers utilisent
  les scripts du skill logo-design.
