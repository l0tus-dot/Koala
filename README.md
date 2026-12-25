# Koala

Koala écrit pour toi la configuration Cisco IOS d'un switch ou d'un routeur (VLAN, trunks, router-on-a-stick, DHCP, SSH, NAT, ACL, RIP…). Tu remplis un formulaire, Koala vérifie tes choix et produit des commandes commentées, prêtes à coller dans Packet Tracer ou sur un vrai équipement.

## Utiliser Koala

**Le fichier unique** : ouvre le fichier `koala-2.4.0.html` dans Chrome, Edge ou Firefox, par un double-clic. Rien à installer. Tu peux le copier sur une clé USB.

**L'application installée** : si Koala est en ligne, ouvre cette adresse puis clique sur l'icône « Installer » de la barre d'adresse de Chrome ou d'Edge. Koala s'ouvre ensuite comme un programme, depuis le menu Démarrer ou le bureau.

Ensuite :
1. **Nouveau projet** (plusieurs équipements) ou **Un seul équipement** ;
2. remplis le formulaire ; les alertes indiquent ce qui manque ou ce qui coince ;
3. **Copier**, puis colle dans la CLI de l'équipement (réponds `no` au dialogue initial d'un routeur neuf) ;
4. **Enregistrer** garde ton projet dans un fichier `.json` (avec Chrome ou Edge, à l'endroit que tu choisis), que tu rouvres avec **Ouvrir** ou en le glissant dans la fenêtre ;
5. **Accueil** ramène à l'écran de départ ; ton travail en cours est gardé et se reprend avec **Reprendre**. Les **mots de passe** reviennent aussi tant que l'onglet n'est ni fermé ni rechargé.

Le bouton **Paramètres** (accueil et barre du projet) règle le thème, les décorations, la taille du texte, le menu, la configuration affichée et les valeurs de départ des nouveaux équipements. À la première visite, une courte préconfiguration propose les principaux réglages (elle se relance dans les paramètres). Tes choix restent dans ce navigateur ; **Exporter mes paramètres** les emporte sur un autre ordinateur, **Tout effacer** nettoie un ordinateur partagé. Les options pas encore ajoutées sont listées dans [docs/options-parametres.md](docs/options-parametres.md).

La version de Koala est écrite en bas de l'écran d'accueil.

Sur le **Schéma**, **Machine** ajoute un poste ou un serveur : une fois son câble tiré jusqu'à un switch, Koala calcule le masque et la passerelle à écrire dans Packet Tracer à côté de son adresse, ou la plage que lui donnera le DHCP. La page **Configurations** les réunit dans un tableau à copier.

Pour découvrir Koala, **Voir un exemple** (accueil) propose six réseaux déjà configurés, classés par niveau puis par taille, d'une boulangerie à un transporteur sur quatre villes. L'énoncé de celui du lycée est dans [docs/exemples/tp-lycee-koala.md](docs/exemples/tp-lycee-koala.md).

## Hors ligne, et rien n'est envoyé

- Koala fonctionne **sans Internet** : le fichier unique contient tout ; l'application installée se garde sur ton ordinateur.
- **Aucune donnée n'est envoyée**, mots de passe compris. Tout reste dans ton navigateur.
- Ton travail en cours est gardé automatiquement dans le navigateur, **sans les mots de passe**. Pour les garder aussi, coche « Inclure les mots de passe » en enregistrant, et ne partage pas ce fichier.

## Mettre à jour

- **Fichier unique** : remplace l'ancien fichier par le nouveau. Tes projets `.json` restent lisibles.
- **Application installée** : quand une nouvelle version est prête, un bandeau « Nouvelle version disponible » s'affiche ; clique sur **Recharger**, puis sur **Reprendre** : ton travail est gardé, sauf les mots de passe. Enregistre d'abord ton projet avec ses mots de passe si tu veux les garder.

## Pour les prérequis

Il faut Node.js 22.22 ou plus récent :

```
npm install
npm test
npm run build
```

`npm run build` produit `dist/` (application installable, à publier en HTTPS) et `dist-single/index.html` (le fichier unique, à renommer `koala-<version>.html` et à distribuer tel quel).

Pour livrer l'application installable sous forme d'archive, compresse le contenu de `dist/` avec le `tar` de Windows, qui écrit des chemins valables partout (Windows, Linux, macOS). Dans PowerShell, depuis le dossier du projet :

```
New-Item -ItemType Directory -Force release
cd dist
C:\Windows\System32\tar.exe -a -cf ..\release\koala-<version>-pwa.zip *
```

N'utilise ni `Compress-Archive` de PowerShell (ses chemins avec `\` cassent l'archive sur un serveur Linux), ni le `tar` de Git Bash (il produit une archive tar, pas un zip, même avec `-a`).

Les nouveautés de chaque version sont dans [CHANGELOG.md](CHANGELOG.md). Les vérifications faites dans Packet Tracer, et celles qui restent à faire, sont dans [tests/reference/PT-CHECK.md](tests/reference/PT-CHECK.md).

## Licence

Koala est sous [licence MIT](LICENSE) : tu peux l'utiliser, le modifier et le redistribuer, en gardant la mention de l'auteur.
