# Koala v2 — Conception

> « v2 » désigne ici la deuxième étape de conception, livrée dans les versions 1.x. Ce n'est pas la version 2.0 de Koala (décembre 2026, schéma du réseau).

*30/11/2026 — statut : validée, v2 construite*

## 1. Intention

La v1 couvre la base d'un TP SISR : VLANs, trunks, router-on-a-stick, routes statiques, DHCP, SSH, VLSM. La v2 ajoute les sujets qui arrivent ensuite dans le programme. L'objectif est de pouvoir monter avec Koala un TP complet « LAN segmenté + sortie Internet + filtrage + routage dynamique ». Le TP du lycée doit enfin pouvoir sortir vers Internet.

Les utilisateurs et les principes ne changent pas : étudiants de BTS SIO SISR, config collable dans Packet Tracer (8.6 à 8.9) et sur un IOS réel, explications sur le **pourquoi**, fonctionnement 100 % hors ligne.

## 2. Périmètre

| Lot | Contenu | Décidé par |
|---|---|---|
| 0 | « ? » allégés : plus petits, et seulement là où c'est essentiel | utilisateur |
| 1 | NAT/PAT (routeurs uniquement : le 3560 ne fait pas de NAT) | utilisateur (ordre) |
| 2 | ACL standard et étendues (routeurs, switch L3 ; ACL standard pour les VTY sur 2960) | utilisateur (ordre) |
| 3 | Switch de niveau 3 | utilisateur (ordre) |
| 4 | RIPv2 (à la place d'OSPF) | utilisateur |

**Non-objectifs v2 :**
- port-security, STP et EtherChannel : reportés en **v3** (décision de l'utilisateur) ;
- HP : hors v2 (décision de l'utilisateur) ;
- OSPF, IPv6, HSRP ;
- pool NAT dynamique (`ip nat pool`) ;
- ACL réflexives ou temporelles ;
- détection des règles d'ACL masquées.

**Anti-objectifs :** ceux de la v1 restent valables, en particulier une ligne refusée par l'IOS ou Packet Tracer, ou une explication fausse. S'y ajoute : **un « ? » sur une évidence**, puisque le retour utilisateur porte justement sur le bruit des infobulles.

## 3. Approche

Approches envisagées :
- (A) une conception et un plan par lot ;
- (B) **une conception v2, puis un plan, une construction, une relecture et une fusion par lot** ;
- (C) un seul gros chantier.

**Choisie : B**, par l'utilisateur. Les lots partagent des pièces (l'ACL sert au NAT, les SVI du switch L3 servent à RIP) : les concevoir ensemble évite de défaire plus tard, et l'utilisateur peut tester entre deux lots.

Chaque lot suit le même schéma que la v1 :
- des champs de modèle **optionnels** (avec `schemaVersion` qui reste à 1, la normalisation au chargement fournissant les valeurs par défaut) ;
- un bloc de générateur avec son explication ;
- des règles de validation ;
- une section repliable du formulaire ;
- un projet de référence et une section PT-CHECK.

*(Choix de Claude.)*

## 4. Lot 0 — « ? » allégés

**Taille.** Le « ? » suit la taille du texte qu'il accompagne : une pastille d'environ 0,85 em, en contour fin et de couleur atténuée. Elle ne se colore en accent qu'au survol ou à l'ouverture. La zone cliquable de 24 px est conservée par une marge transparente.

**Règle de présence.** Un « ? » n'apparaît que si l'option fait appel à une **notion réseau** ou à un **comportement IOS non évident**. Les textes sont réduits à 2 phrases au plus : ce que ça fait et la commande.

| On garde un « ? » | On retire le « ? » |
|---|---|
| `no ip domain-lookup`, `logging synchronous`, `write memory`, `enable secret`, `service password-encryption`, activer SSH, taille de clé, mot de passe VTY ; format des ports access (`Fa0/1-10`), VLAN natif, VLANs autorisés, relié à, ports inutilisés, passerelle par défaut du switch ; router-on-a-stick, VLAN natif ROAS, serveur DHCP (helper), exclusions DHCP ; prochain saut, route par défaut ; VLSM : hôtes, choix de la passerelle | hostname, bannière, modèle, mots de passe enable et console, domaine et utilisateur SSH, nom, ID, réseau et passerelle du plan, IP et description d'interface, DNS et domaine du pool, nom et type d'un besoin VLSM, réseau de départ, « Commentaires », les « ? » de section |

Le test « chaque clé de help.ts est utilisée » reste en place. Les clés retirées sont supprimées de `help.ts`.

## 5. Lot 1 — NAT/PAT (routeurs uniquement)

Le Catalyst 3560 (réel comme dans Packet Tracer) ne connaît pas `ip nat`. Dans une topologie avec switch L3, c'est le routeur de bordure qui fait le NAT.

**Modèle** *(choix de Claude)*
- Chaque interface physique du routeur reçoit un rôle NAT : **aucun / inside / outside**. Le router-on-a-stick a un rôle **global** : une seule case « Sous-interfaces côté LAN (NAT inside) » met en `ip nat inside` toutes ses sous-interfaces adressées (pas de choix sous-interface par sous-interface). *(Précisé le 05/12/2026, conforme au code.)*
- PAT : case « Partager l'adresse de l'interface outside (PAT) ».
- **Réseaux à traduire** *(choix de Claude)* : une liste à cocher qui propose les réseaux des interfaces inside **et** tous les réseaux du plan d'adressage (y compris ceux joignables derrière un switch L3 ou un autre routeur). Par défaut, tout est coché sauf les réseaux non privés. L'étudiant peut ajouter un réseau CIDR libre. Pas de résumé automatique : une ligne d'ACL par réseau, plus lisible pour un étudiant.
- NAT statiques (0 à n) : IP locale, IP publique (par défaut l'adresse de l'interface outside) ; optionnellement protocole TCP/UDP et ports locaux/publics (redirection de port vers un serveur). Koala écrit toujours l'**adresse IP** publique, jamais le mot-clé `interface`, pour rester accepté par Packet Tracer.
- Numéro de l'ACL de NAT : 1 par défaut, modifiable (1–99).

**Génération**
```
access-list 1 permit 172.16.0.0 0.0.0.127
access-list 1 permit 172.16.0.128 0.0.0.63
access-list 1 permit 172.16.0.192 0.0.0.31
ip nat inside source list 1 interface GigabitEthernet0/1 overload
ip nat inside source static tcp 172.16.0.200 80 203.0.113.2 80
interface GigabitEthernet0/0.10
 ip nat inside
interface GigabitEthernet0/1
 ip nat outside
```
- Le masque générique (wildcard) est calculé et expliqué dans le commentaire : « 0.0.0.127 = inverse de 255.255.255.128 ».
- Avant l'ACL, on émet `no access-list 1` pour qu'un second collage ne duplique pas les entrées. Le commentaire explique pourquoi *(choix de Claude)*.

**Contrôles**
- PAT sans aucune interface outside : erreur.
- PAT avec plusieurs interfaces outside : erreur.
- Aucune interface inside : erreur.
- Interface outside sans adresse IP : erreur.
- Numéro d'ACL de NAT déjà utilisé par une ACL du lot 2 avec un autre contenu : erreur.
- Réseau inside qui n'est pas privé (RFC 1918) : avertissement.
- NAT statique dont l'IP locale n'appartient à aucun réseau du plan ni à aucun réseau d'interface inside : avertissement (elle peut être derrière un autre équipement).
- NAT statique 1:1 (sans port) dont l'IP publique est celle de l'interface outside utilisée par le PAT : erreur (elle capterait tout le trafic et couperait Internet au LAN).
- PAT actif sans route par défaut : avertissement.

**TP du lycée** : la documentation d'exemple est mise à jour avec le PAT sur Gi0/1. La section « Pour aller plus loin » disparaît.

## 6. Lot 2 — ACL (routeurs, et switch L3 au lot 3)

**Modèle** *(choix de Claude)*
- Liste d'ACL par équipement. Chaque ACL a :
  - un type : **standard** ou **étendue** ;
  - une identification : **numérotée** (1–99 standard, 100–199 étendue) ou **nommée**. Numérotée par défaut, car c'est la plus vue en TP ;
  - des règles ordonnées.
- Une règle :
  - action : permit / deny ;
  - protocole (étendue seulement) : ip / tcp / udp / icmp ;
  - source et destination (étendue seulement pour la destination) : any / host IP / réseau (choix parmi les VLANs du plan ou saisie CIDR) ;
  - port de destination (tcp/udp) : `eq` avec une liste de ports courants affichée en clair (HTTP 80, HTTPS 443, SSH 22, Telnet 23, DNS 53, FTP 21, SMTP 25) ou un numéro libre. Koala écrit toujours le **numéro** (`eq 443`), jamais le nom, car Packet Tracer ne connaît que quelques mots-clés ;
  - remarque optionnelle (`remark`).
- Application :
  - sur une interface ou sous-interface, sens **in** ou **out** (une ACL par sens et par interface) ;
  - ou sur les lignes VTY (`access-class … in`, ACL standard) pour restreindre l'accès SSH.

**Génération**
- Numérotée : `no access-list N`, puis `access-list N permit|deny …`.
- Nommée : `no ip access-list standard|extended NOM`, puis `ip access-list standard|extended NOM` et ses lignes.
- Ensuite les `ip access-group … in|out` sur les interfaces et l'`access-class` sur les VTY.
- Les wildcards sont calculés depuis les CIDR.
- Si une ACL sortante est posée sur l'interface outside du NAT, l'explication précise qu'elle voit les adresses **après** traduction (publiques).
- Sur un **2960**, seule une ACL standard appliquée aux lignes VTY (`access-class`) est proposée, pour restreindre l'administration SSH à un VLAN *(choix de Claude)*.
- L'explication rappelle :
  - le **deny implicite** final ;
  - le placement conseillé : une ACL standard au plus près de la destination, une étendue au plus près de la source.

**Contrôles**
- Numéro hors plage pour le type : erreur.
- Deux ACL avec le même numéro ou le même nom : erreur.
- ACL appliquée mais sans règle : erreur. Une ACL vide ou inexistante n'a **aucun effet** (tout passe) : le message le dit.
- ACL sans aucun `permit` : avertissement (« tout sera bloqué »).
- Port renseigné avec ip ou icmp : erreur.
- ACL étendue en `access-class` : avertissement.
- Deux ACL sur la même interface dans le même sens : erreur.
- ACL appliquée à une interface inconnue : erreur.
- Réseau CIDR mal aligné : **avertissement**, avec la correction proposée ; Koala écrit le réseau corrigé (le wildcard est calculé depuis l'adresse de réseau), la config reste donc juste. *(Modifié pendant la construction.)*
- `access-class` qui bloquerait l'administrateur (aucune règle permit) : avertissement.

## 7. Lot 3 — Switch de niveau 3

**Catalogue** : ajout du **Catalyst 3560-24PS** (Fa0/1–24, Gi0/1–2, VTY 0 15), disponible dans Packet Tracer *(choix de Claude)*.

**Modèle** *(choix de Claude)*
- Le 3560 reste un équipement de type `switch`. Une propriété de catalogue `layer: 3` affiche des sections supplémentaires :
  - **Routage IP** (`ip routing`, case cochée par défaut) ;
  - **SVI de routage** : choisir les VLANs du plan desservis ; chaque SVI prend la passerelle du VLAN et peut avoir un serveur DHCP relais (`ip helper-address`) ;
  - **Ports routés** : `no switchport` et une IP, par exemple pour l'uplink vers le routeur ;
  - **Routes statiques / route par défaut**, **DHCP** et **ACL** (réutilisation des sections routeur). Pas de NAT : le 3560 ne le supporte pas.
- La SVI d'administration de la v1 (`mgmt`) est **conservée telle quelle** sur tous les switchs, ce qui garde la compatibilité des fichiers. Les SVI de routage du 3560 forment une liste à part *(choix de Claude)*. Un même VLAN ne peut pas être à la fois SVI d'administration et SVI de routage.

**Génération**
- Les trunks d'un 3560 commencent par `switchport trunk encapsulation dot1q`, puis `switchport mode trunk` (obligatoire sur ce modèle, refusé sur un 2960).
- `ip routing`.
- SVI : `interface vlan N`, `ip address`, `no shutdown`.
- Ports routés : `no switchport`, `ip address`, `no shutdown`.
- Pas d'`ip default-gateway` quand le routage est actif : on utilise `ip route 0.0.0.0 0.0.0.0 …`, et l'explication dit pourquoi.

**Contrôles**
- Un VLAN desservi à la fois par une SVI de routage et par un ROAS : erreur.
- SVI de routage dont le VLAN n'est pas créé sur le switch : erreur.
- Port routé utilisé aussi en access ou en trunk : erreur.
- `ip routing` décoché alors que des SVI de routage existent : avertissement.
- `ip routing` décoché avec RIP activé ou des routes statiques : erreur (l'IOS refuse `router rip` sans routage IP), et ces blocs ne sont pas générés.
- Même VLAN en SVI d'administration et en SVI de routage : erreur.
- Les contrôles de passerelle de la v1 (« VLAN desservi », « desservi deux fois ») comptent les SVI de routage.

## 8. Lot 4 — RIPv2 (routeurs et switch L3)

**Modèle** *(choix de Claude)*
- Une case « Activer RIPv2 ».
- La liste des réseaux annoncés est **calculée** à partir des interfaces de l'équipement (physiques, sous-interfaces, SVI de routage, ports routés), **sous forme classful** (un réseau de classe A, B ou C par ligne, sans doublon). On coche ou décoche ces réseaux classful *(choix de Claude)*. Pour ne plus envoyer de mises à jour par une interface précise sans retirer tout son réseau de classe, on utilise `passive-interface` : l'interface n'envoie plus ses routes, en reçoit encore, et son réseau reste annoncé.
- Option « Interfaces passives » : cochée par défaut sur les interfaces côté LAN (sous-interfaces et SVI), décochée sur les interfaces reliées à un autre routeur.
- Option « Annoncer la route par défaut » (`default-information originate`), proposée quand une route par défaut existe.

**Génération**
```
router rip
 version 2
 no auto-summary
 network 172.16.0.0
 network 10.0.0.0
 passive-interface GigabitEthernet0/0.10
 default-information originate
```
- La commande `network` de RIP est **classful** : Koala écrit le réseau de classe (A, B ou C) qui contient chaque interface, sans doublon. L'explication le précise, car c'est un piège classique : `network 172.16.0.0` couvre tout le 172.16.0.0/16.
- L'explication rappelle aussi :
  - la limite de 15 sauts ;
  - le rôle de `no auto-summary` (réseaux discontigus).

**Contrôles**
- RIP activé sans aucun réseau : erreur.
- Deux routeurs reliés (lien décrit), l'un en RIP et l'autre non : avertissement.
- Interface passive qui est la seule vers un voisin RIP (lien décrit, ou même réseau par un switch) : avertissement. Passive d'un seul côté, elle n'envoie plus ses routes, en reçoit encore ; passive des deux côtés : « aucune route ne sera échangée ».
- Route statique vers un réseau aussi appris par RIP : information sous forme d'avertissement (« la statique l'emporte, distance administrative 1 contre 120 »).

## 9. Transverse

- Masques différents aux deux bouts d'un lien décrit (interfaces ou ports routés adressés) : avertissement `link-mask-mismatch`, avec ou sans RIP.
- **Explications** : chaque nouveau bloc a son explication et son « pourquoi », avec la même exigence d'exactitude que la v1.
- **Références** : un projet de référence par lot (`nat`, `acl`, `l3`, `rip`), chacun avec son `.expected.txt` et sa section dans PT-CHECK.md. La vérification dans Packet Tracer est faite par l'utilisateur après chaque lot.
- **Ordre des blocs dans la config générée** *(choix de Claude ; décrit ici tel que le code le produit, 05/12/2026)* :
  - routeur : base, sécurité, SSH, interfaces, ROAS, DHCP, routes statiques, RIP, ACL (définitions), NAT, VTY (avec `access-class`), sauvegarde ;
  - switch : base, sécurité, SSH, VLANs, ports d'accès, trunks, ports inutilisés, ACL (définitions), administration (SVI et `ip default-gateway`), puis sur un 3560 : routage (`ip routing`, SVI de routage, ports routés), DHCP, routes statiques, RIP ; enfin VTY et sauvegarde.
  Les `ip access-group` et `ip nat inside/outside` sont émis dans la définition de chaque interface.
- **Interface** : une section repliable par nouvelle fonction. Les sections apparaissent seulement si le modèle de l'équipement les permet (routeur ou switch L3).
- **Fichier** : `schemaVersion` reste à 1, les nouveaux champs sont optionnels. Un fichier v1 s'ouvre sans perte ; un fichier v2 ouvert par une v1 perd silencieusement les nouveautés. Cette limite est acceptée.

## 10. Laissé au constructeur

- Mise en page exacte des nouvelles sections et des listes de règles d'ACL.
- Wording précis des messages d'alerte et des explications, sous réserve d'exactitude.
- Choix des projets de référence (topologie), tant qu'ils couvrent les cas principaux du lot.

## 11. Relecture complète (décembre 2026)

Trois relectures indépendantes ont conduit aux lots A, B et C (plan `2026-12-02-relecture-complete.md`). Ce qui change pour l'étudiant :

**Configs générées**
- Ports access et trunks : `no shutdown` sur chaque port, pour rallumer un port parqué puis réaffecté.
- VLANs autorisés d'un trunk écrits en plages (`10-12,20`), coupés en `switchport trunk allowed vlan add …` si la ligne est trop longue ; trunk sans VLAN utilisable : `switchport trunk allowed vlan none`.
- Exclusions DHCP proposées : au plus un quart des adresses utilisables, 10 au maximum, plus la passerelle. Les exclusions déjà saisies ne changent pas. Un pool sur un réseau inutilisable n'est pas écrit.
- Bannière et descriptions coupées à 200 caractères ; nom de domaine SSH translittéré (sans accents).
- ACL dont le type est illisible (fichier abîmé) : écrite comme un seul refus de tout, jamais lue comme une ACL standard ; sur un 2960, numérotée 100 à 199, elle serait étendue : rien n'est écrit (ni l'ACL ni `access-class`), comme une ACL étendue, et l'erreur le dit ; règle `deny` illisible retirée, avec un message qui dit que le filtrage devient plus permissif.
- Fichiers : une valeur illisible (port ou adresse d'ACL, numéro de VLAN, sens d'application) reste invalide et signalée ; elle ne devient jamais « tous les ports » ni `any`, et aucun enregistrement n'est supprimé en silence.

**Nouvelles alertes principales**
- Adresses : premier octet 0, 127 ou à partir de 224 refusé ; prochain saut égal à une adresse de l'équipement, non hôte ou injoignable ; destination multicast ; VLAN avec passerelle mais sans réseau.
- Sécurité : mot de passe hors ASCII imprimable (erreur) ; SSH écrit différemment de la saisie (avertissement).
- Trunks et liens : trunk sans VLAN coché ; VLAN du ROAS absent du trunk relié ; trunk relié à une interface simple de routeur ou à un port routé.
- VLANs : noms écrits identiques ; VLAN de parking déjà utilisé ; VLAN hors plan ; hostname en double ; administration sans adresse.
- DHCP : toutes les adresses d'un pool exclues ; pool en double ; relais (helper) invalide.
- ACL et NAT : ACL en entrée qui rejette les demandes DHCP ou les mises à jour RIP ; réseau d'ACL ou source NAT privés qui ne correspondent plus à aucun réseau ; réseau inside privé non traduit par le PAT ; « ? » dans une remarque.

**Interface (lot C)**
- L'accueil demande confirmation avant d'écraser un brouillon non vide.
- Copie impossible : la configuration complète s'affiche sélectionnée dans une zone de texte.
- La fenêtre « Enregistrer » est une vraie fenêtre modale ; l'assistant VLSM garde sa saisie quand on le ferme et reporte le nom saisi sur le VLAN existant.
