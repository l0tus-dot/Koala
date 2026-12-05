# Relecture complète du projet : corrections

Trois relectures indépendantes de `main` (13e9fe5). Chaque correction : test qui échoue d'abord, quand c'est possible ; vérifier le constat dans le code avant de corriger, et noter tout constat faux au lieu de le « corriger ».
Contraintes : configs acceptées par Packet Tracer 8.6 à 8.9 et par un IOS réel ; hors ligne ; aucune donnée envoyée ; `schemaVersion` reste 1 (fichiers existants lisibles) ; aucune fenêtre ; ne jamais toucher à `koala:draft` de l'utilisateur ; textes en français simple ; aucune alerte sur les projets de référence ni sur le TP ; pas de seconde alerte quand une autre dit déjà la même chose.

## Lot A — fichiers, règles ACL, réseau, accès distant

1. **Critique.** Port d'ACL vide (mode « Autre… ») ou illisible (fichier) : ne doit jamais devenir « tous les ports ». Valeur invalide conservée à l'enregistrement (`0`, refusé par `validPort`) ; absent ou `null` explicite = tous les ports. `persistence/file.ts`, `AclPortField.svelte`.
2. Adresse d'ACL au `kind` inconnu, absente ou non objet : adresse illisible signalée, jamais `any`.
3. Doublons dans un fichier : `id` d'équipement vide ou en double → `newId()` ; `numbers()` et sources NAT dédoublonnés.
4. Numéros illisibles (VLAN du plan, natif, n° d'ACL du NAT, SVI) : conservés invalides et signalés, aucun enregistrement supprimé en silence ; application d'ACL au sens inconnu signalée. Modulus RSA : 1024 ou 2048, sinon 2048. Modèle inconnu ou de mauvais type : erreur `model-unknown`.
5. `isHostAddress` : refuser premier octet 0, 127 ou ≥ 224 ; raison dans `whyNotHost`. Vérifier VLSM et masques qui l'utilisent.
6. Prochain saut (statique et défaut) : erreur s'il est une adresse écrite de l'équipement ou n'est pas un hôte (0.0.0.0) ; avertissement s'il n'est dans aucun réseau connecté et qu'aucune autre route ni RIP ne peut le joindre. Destination multicast signalée.
7. SSH : contrôler les valeurs nettoyées (`toIosWord`, `toDomainName`), translittérer le domaine, avertir si l'écrit diffère du saisi.
8. Mots de passe : erreur pour tout caractère hors ASCII imprimable ; contrôles retirés à l'écriture.
9. Bannière et descriptions : coupées à 200 caractères à l'écriture, avec avertissement.
10. Réseau manquant : VLAN avec passerelle mais sans réseau utilisé par ROAS ou pool DHCP signalé, sans doubler `ip-invalid` / `ip-not-host`.

## Lot B — autres alertes et configurations

1. Exclusions DHCP par défaut : au plus un quart des adresses utilisables, plafond 10, passerelle exclue en plus ; alerte si toutes les adresses d'un pool sont exclues. Les exclusions saisies ne changent pas.
2. Trunk sans VLAN coché : avertissement. VLAN du ROAS absent du trunk relié : avertissement. Trunk relié à une interface simple de routeur ou à un port routé : avertissement.
3. Noms de VLAN **écrits** identiques (après nettoyage et coupe, parking compris) : avertissement. Plusieurs natifs hors plan : `NATIF98`, `NATIF99` ; `NATIF` s'il est seul.
4. ACL en entrée sur une interface servie en DHCP (pool ou relais) ou active en RIP, quand les règles jettent ce trafic : avertissement, plus une phrase d'explication.
5. Règle `deny` illisible retirée : le message dit que le filtrage devient plus permissif.
6. NAT statique : textes justes si aucun port n'est renseigné ; doublon comparé entre statiques écrites seulement. `nat-source-public` teste aussi la dernière adresse.
7. Sources NAT ou réseaux d'ACL privés qui ne correspondent plus à aucun réseau connu ; réseau inside privé non traduit par le PAT : avertissements.
8. Pool DHCP : `vlanGateway()` pour la passerelle, réseau inutilisable non écrit, pool en double signalé ; relais 255.255.255.255 ou non hôte signalé.
9. Ports access et trunk : ` no shutdown` (un port parqué puis réaffecté doit se rallumer) ; références à jour.
10. Parking sur un VLAN utilisé : avertissement. `Fa0/01-1` écrit normalisé. Liste de VLAN autorisés écrite en plages, et coupée en lignes `allowed vlan add` si elle est longue.
11. Hostname en double, administration sans adresse, `vlanIds` hors plan : avertissements. Fausses alertes `mgmt-ip-outside-vlan` (adresse non écrite) et `vlan-not-on-switch` (natif = parking) supprimées. « ? » dans une remarque d'ACL signalé.
12. `validateProject` : pas de débordement de pile sur un très gros projet. Champs `vlans[...]` : le clic mène au plan.
13. Tests des quatre mutations survivantes (`nat-many-outside` sans PAT, `staticWins` /0, VLAN en double dans `gatewayServedTwice`, natif dans `servers()`) ; `vlsm.txt` comparé à la génération ; alignement de `vlsmTableText`.

## Lot C — interface, TP, documentation

1. Accueil : ne jamais écraser un brouillon non vide sans confirmation (nouveau projet, un équipement, ouverture).
2. ROAS : natif hors `vlanIds` visible dans la liste ; guide du TP corrigé.
3. Fenêtre « Enregistrer » au-dessus de l'en-tête collant (`showModal()` si possible, Échap et focus compris).
4. Copie impossible : repli par une zone de texte contenant la config complète et sélectionnée. « Configuration copiée. » disparaît après une modification.
5. VLSM : libellé saisi reporté sur le VLAN existant ; fermer l'assistant garde la saisie.
6. « + Trunk » exclut ports routés et ports d'accès. Focus rendu après suppression (plan, besoin VLSM, assistant). Glisser-déposer : fichiers seulement. Bordures de champs à 3:1 en clair et en sombre. Aides `vtyPassword` et `aclDirection` justes sur 3560.
7. TP lycée régénéré (JSON, R1, SW1, SW2, tableau, texte) : au moins 20 adresses pour l'Admin.
8. `no-network.test.ts` : fichier unique vérifié sur une construction fraîche. README court en français (usage, hors ligne, mise à jour).
9. Specs alignées sur les choix faits : passerelle VLSM dernière par défaut, ACL mal alignée = avertissement, ordre des blocs, rôle NAT inside global du ROAS. PT-CHECK à jour.

## Écarté

- `audit fix --force` : rétrograderait vite-plugin-pwa ; vulnérabilités modérées limitées aux outils de construction.
- `rip.ts` prend la première adresse d'une interface saisie deux fois : `iface-used-twice` (erreur) le signale déjà.
- VLAN natif différent trunk/ROAS en erreur : conservé.

## État au 2026-12-03 : en pause

Projet en pause après le lot B, à la demande de l'utilisateur. Branche `fix/relecture-complete`, non relue, non fusionnée ; `main` = 13e9fe5.
- Lot A fait (752 tests), lot B fait (B1 à B13, plus B14 listes de VLAN illisibles et B15 ACL au type illisible ; 820 tests).
- Constat faux : mutation `staticWins` /0, équivalente.
- Reste, dans l'ordre : lot C, relecture indépendante de toute la branche, fusion, puis Packet Tracer.
- À regarder en relecture : `allowed vlan none` / `allowed vlan add` dans Packet Tracer ; ACL au type illisible sur les VTY (refus de tout) ; fichier écrit à la main sans `type` d'ACL désormais illisible ; `dhcp-fixed-not-excluded` sur un pool non écrit ; anciens fichiers où un port d'ACL vide vaut « tous les ports » (indistinguable).
- Le commit 5eef676 contient un test rouge, corrigé par e578b9c.

## État au 2026-12-05 : lot C fait

- C1 à C9 faits (844 tests). Aucun constat faux dans le lot C.
- C8 : le contrôle du fichier unique construit à neuf a trouvé un `fetch(` dans le fichier unique : le polyfill `modulepreload` de Vite, sans effet (rien à précharger), retiré du mode `single`.
- Reste : relecture indépendante de toute la branche, fusion, puis Packet Tracer (PT-CHECK, section 9 comprise).

## Relecture de la branche (2026-12-05) : remarques à corriger

Trois relecteurs indépendants : aucun Critical. Tout se corrige avant fusion, test qui échoue d'abord.

Interface :
- R1 (Important). L'assistant VLSM garde des besoins périmés : ouvrir, fermer, supprimer le VLAN 20, rouvrir, Appliquer recrée le VLAN 20 ; un renommage ou un ajout au plan est aussi ignoré. Garder la saisie seulement si le plan n'a pas changé (clé du plan mémorisée), sinon reconstruire les besoins ; base et passerelle gardées.
- R2. « Nouveau » de la barre : plus de question (le brouillon est gardé et l'accueil confirme déjà).
- R3. Assistant resté ouvert après Ouvrir ou dépôt d'un autre projet : `{#key app.project}` autour de `PlanPanel`.
- R4. `RoasFields.svelte` : natif illisible caché si `vlanIds` contient aussi NaN (`includes` sur NaN).
- R5. README : Node.js 22.22 ou plus récent.

Configs :
- R6 (Important). 2960, ACL au type illisible numérotée 100 à 199 : traitée comme une étendue sur ce switch (rien d'écrit, ni l'ACL ni `access-class`), comme `acl-switch-extended`, l'erreur `acl-type-invalid` le dit ; texte cohérent ; test `file.test.ts` adapté.
- R7. Test générateur dédié à `switchport trunk allowed vlan none`.
- R8. PT-CHECK section 9 : bannière et description de 200 caractères, `NATIF98`/`NATIF99`, ACL nommée au type illisible.

Alertes et fichiers :
- R9. `aclBindings` d'éléments non objets ou non liste, `vtyAcl` qui n'est pas du texte : garder une application invalide signalée (erreurs existantes), jamais une ligne de filtrage perdue en silence.
- R10. `nat.pat` : seule la valeur `true` active le PAT ; illisible signalé ou faux.
- R11. Message « pool VLAN NaN » : `vlanNo()`.
- R12. `acl-traffic.ts` : pools calculés une fois par équipement.
- R13. Tests : `acl-blocks-rip` (un deny partiel n'alerte pas), `dhcp-all-excluded` (une seule adresse libre : aucune alerte).

## État au 2026-12-05 : remarques R1 à R13 corrigées

- R1 à R13 faits (856 tests), un commit par point. Aucun constat faux.
- Choix : R9, une application illisible devient une application vide (ACL, interface et sens manquants : trois erreurs existantes), une ACL des VTY illisible un identifiant neuf qui ne désigne aucune ACL (`acl-binding-missing`) ; `null` reste « absent ». R10, `pat` absent vaut aussi faux. R11, `vlanNo()` partout où un numéro du plan ou d'un pool peut être illisible.
- Références et TP inchangés, toujours sans alerte.
- Reste : fusion, puis Packet Tracer (PT-CHECK, section 9 comprise).
- Relecture des corrections : I1 (règle d'ACL non objet gardée, signalée, jamais écrite), M1 (test 2960 numéro 200), M2 (message 2960 : choisir « standard » et 1 à 99), M3 (« ne désigne aucune ACL » / « (aucune ACL) », VTY « introuvable ») faits (859 tests). Les autres listes du fichier filtrées en silence ne portent pas de ligne de filtrage.
- Listes qui élargiraient en perdant un élément : exclusion DHCP illisible gardée vide (`dhcp-exclusion-outside`, incomplète) ; réseau RIP exclu ou interface passive illisible gardé (réseau ou interface vide) et signalé par `rip-entry-invalid`, retiré au premier clic sur une case RIP (862 tests). Les autres listes perdent un élément sans rien élargir : laissées telles quelles.
- Relecture suivante : I2 (valeur seule au lieu d'une liste gardée, `listOrOne` : réseaux RIP exclus, interfaces passives, exclusions DHCP, ACL, règles et applications d'ACL), M5 (réseau exclu remis en forme à la lecture, hors forme normale illisible), M6 (entrée passive valide gardée au clic), M7 (choix passif illisible : interface gardée et citée, traitée passive) faits (866 tests).
