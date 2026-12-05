# Générateur de configurations Cisco — Conception

*29/11/2026 — statut : validé le 29/11/2026*

## 1. Intention

Pendant les TP de BTS SIO, on passe beaucoup de temps à retaper les mêmes blocs de commandes Cisco (VLANs, trunks, sous-interfaces, mots de passe…) sur chaque équipement, avec des erreurs d'incohérence entre équipements. L'idée vient d'un TP fait avec un ami.

L'outil : on décrit un petit réseau (ou un seul équipement) dans un formulaire, et il produit une configuration Cisco IOS prête à coller, **commentée pour qu'on comprenne chaque commande**.

Utilisateurs : nous deux d'abord, puis les autres étudiants (TP, cours, examens), et plus tard pour un usage pro ou des projets perso.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs**
- Générer des configs Cisco IOS justes et prêtes à coller dans la CLI (équipement réel ou Packet Tracer).
- Saisir le plan d'adressage **une seule fois** et le réutiliser sur tous les équipements d'un projet.
- Détecter les incohérences entre équipements (VLAN manquant, trunk sans correspondance…).
- Expliquer chaque bloc de commandes (mode « commenté »), avec la possibilité de les masquer.
- Fonctionner **hors ligne** (salle d'examen sans Internet).
- Enregistrer et rouvrir un projet sous forme de fichier.
- Permettre de configurer un seul équipement sans monter tout un projet.

**Non-objectifs (v1)**
- HP/Aruba et les autres marques (prévu plus tard, l'architecture doit le permettre).
- Pousser la config directement sur l'équipement (SSH, Ansible).
- Mode exercice/correction (piste C écartée pour l'instant).
- Comptes utilisateurs, serveur, base de données.

**Anti-objectifs** (ce qui ferait échouer le projet même si « ça marche »)
- Une config générée que l'IOS ou Packet Tracer refuse : l'outil perd toute confiance.
- Un outil qui dépend d'Internet le jour de l'examen.
- Des données (mots de passe) envoyées où que ce soit.
- Un outil qui donne la config sans expliquer : il doit aider à apprendre, pas seulement à recopier.

## 3. Contraintes

- **Hors ligne obligatoire** : application installable (PWA) + version « fichier HTML unique » utilisable depuis une clé USB.
- **Compatibilité Packet Tracer** : les TP de BTS SIO se font surtout sous Packet Tracer, qui n'accepte qu'une partie de l'IOS. Toute commande générée doit passer dans Packet Tracer (version récente) *et* sur un IOS réel. *(Choix de Claude.)*
- **Collable tel quel** : la sortie commence par `enable` / `configure terminal` et se termine par `end` / `write memory`. Les commentaires sont des lignes `!`, que l'IOS ignore : la version commentée reste collable. *(Choix de Claude.)*
- **Tout reste local** : aucun appel réseau, aucune télémétrie.
- Interface en français.

## 4. Approches envisagées

| Approche | Avantages | Inconvénients |
|---|---|---|
| 1. Un fichier HTML + JavaScript simple | Zéro outil, marche hors ligne en double-clic | Devient ingérable quand on ajoute des équipements, des fonctions puis HP |
| **2. Site statique structuré (Svelte + Vite + TypeScript)** | Hors ligne (PWA + fichier unique), moteur séparé de l'interface, testable, hébergement gratuit | Outillage Node.js nécessaire côté développeurs |
| 3. Application serveur (Python/Flask + Jinja2) | Modèles réutilisables avec Ansible | Besoin d'un serveur et d'Internet : éliminatoire en examen |

**Choisie : 2**, par l'utilisateur. Framework : **Svelte 5** *(choix de Claude, à la demande de l'utilisateur de prendre « le plus adapté »)* : léger, idéal pour des formulaires dynamiques, compilable en un seul fichier HTML.

Décisions de l'utilisateur : générateur **commenté** (B), **projet de réseau** avec plan d'adressage partagé (B), **enregistrement en fichier**, **mode équipement seul**, **Cisco uniquement** au départ.

## 5. Conception

### 5.1 Architecture

```
src/
  model/        types du projet (TypeScript) + format de fichier versionné
  catalog/      modèles d'équipements Cisco (noms et nombre d'interfaces)
  addressing/   calcul VLSM et utilitaires IP (indépendant de Cisco)
  validation/   règles de cohérence → liste d'alertes (erreur / avertissement)
  generators/
    cisco-ios/  une fonction pure : (projet, équipement) → blocs de config
  ui/           composants Svelte (formulaires, aperçu, alertes)
```

Règle clé : **les générateurs sont des fonctions pures** qui ne connaissent pas l'interface. Ajouter HP plus tard = ajouter `generators/hp-…/` et des entrées au catalogue, sans toucher aux formulaires.

Un générateur renvoie une liste de **blocs** : `{ titre, explication, lignes[] }`. L'interface les affiche avec ou sans explications. L'export texte les écrit avec ou sans lignes `!`.

### 5.2 Modèle de données (simplifié)

```ts
Projet {
  schemaVersion: 1
  nom: string
  vlans: { id, nom, reseau (CIDR), passerelle? }[]   // plan d'adressage partagé
  equipements: Equipement[]
}
Equipement {
  type: "switch" | "routeur"
  modele: string          // clé du catalogue, ex. "2960-24TT", "2911", "4321"
  hostname, securite, ...  // champs selon le type (voir 5.3)
}
```

**Liens entre équipements** *(choix de Claude)* : pas d'écran de topologie. Un port trunk de switch ou une interface de routeur peut indiquer, en option, « relié à : équipement + interface ». Les contrôles entre équipements (trunk sans correspondance, VLAN natif différent) ne s'appliquent qu'aux liens ainsi décrits.

**Passerelles et router-on-a-stick** *(choix de Claude)* : c'est le routeur qui porte la passerelle, pas le VLAN. Sur un routeur, on choisit l'interface physique « router-on-a-stick », puis on coche les VLANs du plan qu'elle dessert. La sous-interface `Gx/x.<id>` prend l'IP `passerelle` du VLAN. Un VLAN qui a une passerelle mais qu'aucun routeur ne dessert déclenche une alerte. Un VLAN desservi par deux routeurs aussi (pas de HSRP en v1).

**Mode équipement seul** *(choix de Claude)* : c'est un projet à un seul équipement, affiché dans une vue simplifiée du même modèle. Les VLANs saisis sur l'équipement créent ou modifient directement les entrées du plan. Il n'y a donc pas de synchronisation à gérer. Un bouton « Passer en projet complet » affiche la vue complète, sans conversion.

### 5.3 Fonctionnalités v1 *(périmètre proposé par Claude ; DHCP et VLSM ajoutés par l'utilisateur)*

**Commun à tous les équipements**
- Hostname, bannière MOTD, `no ip domain-lookup`, `logging synchronous`.
- `enable secret`, mots de passe console et VTY, `service password-encryption`.
- Utilisateur local + SSH v2 (nom de domaine, clé RSA, `transport input ssh`, `login local`).
- Sauvegarde (`write memory`), activable ou non.

**Switch L2** (2960)
- Création et nommage des VLANs, en choisissant parmi ceux du plan.
- Ports access (plages comme `Fa0/1-10`) → VLAN.
- Ports trunk : VLANs autorisés, VLAN natif.
- *(Relecture du 05/12/2026)* Chaque port access ou trunk reçoit `no shutdown`, pour qu'un port parqué (éteint) puis réaffecté se rallume. Les VLANs autorisés sont écrits en plages (`10-12,20`) ; une liste trop longue est coupée en lignes `switchport trunk allowed vlan add …`. Un trunk sans aucun VLAN utilisable reçoit `switchport trunk allowed vlan none`, sinon tous les VLANs passeraient.
- SVI d'administration (IP) + `ip default-gateway`.
- Option : ports inutilisés éteints et placés dans un VLAN « poubelle ».

**Routeur** (1941, 2911, 4321)
- IP des interfaces physiques, `no shutdown`.
- Router-on-a-stick : sous-interfaces `encapsulation dot1Q` générées depuis le plan (une par VLAN qui a une passerelle sur ce routeur).
- Routes statiques et route par défaut.
- **Serveur DHCP** *(demandé par l'utilisateur)* : un pool par VLAN coché, prérempli depuis le plan (`network`, `default-router` = passerelle), avec DNS et nom de domaine au choix, et adresses exclues (`ip dhcp excluded-address`, par défaut la passerelle et une plage modifiable en début de réseau). *(Précisé le 05/12/2026)* La plage proposée couvre au plus un quart des adresses utilisables, et 10 au maximum (7 pour un /27, 10 pour un /24), la passerelle étant exclue en plus ; un pool dont toutes les adresses sont exclues est signalé, et un pool sur un réseau inutilisable n'est pas écrit. Option `ip helper-address` sur une sous-interface quand le serveur DHCP est ailleurs.
- Contrôles associés : plage exclue hors du réseau, pool pour un VLAN sans passerelle, adresse fixe (SVI d'administration, passerelle) non exclue du pool.

**Découpage VLSM** *(demandé par l'utilisateur ; détails choisis par Claude)*
- Assistant dans le panneau « Plan d'adressage » : on donne un réseau de départ (ex. `192.168.1.0/24`) et, pour chaque VLAN, un **nombre d'hôtes voulus**. On peut aussi ajouter des liaisons point à point entre routeurs (2 hôtes, donc en /30).
- Calcul classique : tri du plus grand besoin au plus petit, plus petit masque qui couvre hôtes + réseau + broadcast, attribution des sous-réseaux à la suite.
- Résultat : le plan est **rempli automatiquement** (réseau en CIDR, passerelle). La passerelle prend la **dernière** adresse utilisable par défaut, ou la première au choix. *(Choix modifié pendant la construction ; le TP du lycée et les tests suivent ce défaut. Avec la dernière adresse, la passerelle n'empiète pas sur les premières adresses, réservées par les exclusions DHCP.)* Le plan reste modifiable à la main après le calcul.
- **Mode pédagogique** : un tableau montre le calcul pour chaque sous-réseau (hôtes demandés, puissance de 2 retenue, masque en CIDR et en décimal, pas, adresse réseau, première/dernière utilisable, broadcast, adresses perdues). Il est exportable en texte, utile pour un compte-rendu de TP.
- Contrôles : besoin total qui dépasse le réseau de départ (erreur, avec le nombre d'adresses manquantes), réseau de départ mal aligné (ex. `192.168.1.5/24` → proposer `192.168.1.0/24`), avertissement si un sous-réseau est plein à plus de 90 % (aucune marge de croissance).
- Le moteur VLSM est un module pur (`src/addressing/`), testé à part, indépendant de Cisco.

**Plus tard** (ordre indicatif) : switch L3 (SVI + `ip routing`), OSPF, ACL, NAT/PAT, port-security, EtherChannel, STP, HP.

### 5.4 Contrôles de cohérence (exemples)

- VLAN autorisé sur un trunk mais absent du plan.
- VLAN du plan sans passerelle alors qu'un routeur fait du router-on-a-stick.
- Passerelle hors du réseau du VLAN, IP en double, réseaux qui se chevauchent.
- Interface inexistante sur le modèle choisi, ou utilisée deux fois.
- VLAN natif différent entre deux trunks reliés (si le lien est décrit).
- Mot de passe vide ou `enable secret` absent (avertissement).

Erreur = la config serait fausse. Avertissement = la config marche, mais c'est une mauvaise pratique. La génération reste possible malgré les erreurs, avec un bandeau visible.

### 5.5 Interface

```
┌ Projet : TP3-ROAS  [Ouvrir] [Enregistrer] [Nouveau] ──────────────┐
│ Plan d'adressage │ Équipements          │ Configuration générée   │
│ VLAN 10 Admin    │ ▸ R1   (2911)        │ ! === VLANs ===         │
│  192.168.10.0/24 │ ▸ SW1  (2960)        │ ! Crée les VLANs…       │
│ VLAN 20 Profs    │ ▸ SW2  (2960)        │ vlan 10                 │
│ [+ VLAN]         │ [+ équipement]       │  name Admin             │
│                  │                      │ [Commentaires ✓] [Copier] [.txt] │
│ ⚠ 1 alerte : VLAN 20 sans passerelle sur R1                       │
└───────────────────────────────────────────────────────────────────┘
```

Au démarrage, deux choix : **Nouveau projet** ou **Un seul équipement**.

### 5.6 Fichiers

- Projet enregistré en `.json` (champ `schemaVersion` pour migrer les anciens fichiers), ouvert par sélection de fichier ou glisser-déposer.
- Config exportable en `.txt` par équipement, ou toutes les configs d'un coup.
- **Mots de passe** *(choix de Claude)* : à l'enregistrement, une case « inclure les mots de passe » (décochée par défaut), avec un avertissement si on la coche, car le fichier les contient en clair. Si elle est décochée, les champs sont enregistrés vides. À la réouverture, les commandes de mot de passe ne sont pas générées tant que les champs restent vides, et une **erreur** visible le signale. Aucun mot de passe factice n'est jamais généré.
- Sauvegarde automatique du projet en cours dans le navigateur (localStorage), pour ne rien perdre si l'onglet se ferme. Elle **n'enregistre jamais les mots de passe**, car les PC de salle de TP sont partagés. *(Choix de Claude.)*

### 5.7 Commentaires pédagogiques

Chaque bloc a une explication courte (1 à 3 phrases) qui dit **pourquoi** la commande existe, pas seulement ce qu'elle fait. Exemple : « `service password-encryption` chiffre les mots de passe en type 7, réversible en quelques secondes. Il évite seulement la lecture par-dessus l'épaule. Pour le mot de passe privilégié, `enable secret` utilise un vrai hachage. »

Les textes vivent à côté des générateurs, dans le code, pour rester synchronisés avec les commandes.

### 5.8 Qualité

- Tests unitaires (Vitest) sur les générateurs et les règles de validation.
- Configs de référence : quelques projets types (ROAS classique, switch seul, routeur avec routes statiques) dont la sortie attendue est figée dans les tests. **Chaque config de référence doit être collée à la main dans Packet Tracer** (les postes de l'école ont entre la 8.6 et la 8.9 : on vérifie avec **la plus ancienne disponible**, puisque ce qu'elle accepte passera aussi sur les plus récentes) avant d'être figée. C'est une étape du plan, faite par l'un de nous deux, car Packet Tracer ne peut pas tourner dans les tests automatiques.
- Quand Packet Tracer et l'IOS réel n'acceptent pas la même syntaxe, on génère **la forme acceptée par les deux** si elle existe (ex. `ip domain-name`). Sinon, on génère la forme Packet Tracer avec un commentaire qui donne l'équivalent IOS réel. *(Choix de Claude.)*
- La compilation produit deux livrables : le site PWA et un fichier HTML unique.

## 6. Laissé au constructeur

- Bibliothèques précises : PWA (ex. `vite-plugin-pwa`), fichier unique (ex. `vite-plugin-singlefile`), styles.
- Hébergement : GitHub Pages ou Vercel, au choix.
- Liste exacte des modèles et des interfaces dans le catalogue (au minimum 2960-24TT, 1941, 2911, 4321).
- Détail de la mise en page, de l'accessibilité et du responsive (l'usage principal est sur PC).
- Nom de l'outil (dossier actuel : « Projet Koala »).
