# Notes de version

## 2.5.0 (en préparation)

### Ajouté

- **Tester** (schéma) : choisis deux machines et un service, Koala suit le paquet à l'aller puis au retour. Il dit s'il passe, où il s'arrête et pourquoi, et ouvre le réglage en cause.
- **État d'un câble** : ce qu'il laisse passer et ce qui bloque.
- **Onglet Tests** : écris ce que ton réseau doit laisser passer ou bloquer. Koala propose des questions, tu donnes la réponse attendue, il la compare à ta configuration. Les tests sont enregistrés avec le projet.
- **Et si…** : coupe un câble ou éteins un équipement, et vois quels tests changent.
- **Rapport** à imprimer ou à copier, avec la commande à taper et une colonne « obtenu » à remplir.

### À savoir

- C'est un calcul sur la configuration, à vérifier dans Packet Tracer. Dans le doute, Koala répond « impossible à dire ».
- Un projet qui contient des tests, ouvert puis enregistré avec une version plus ancienne, perd ses tests.

## 2.4.0 (décembre 2026)

### Ajouté

- **Postes et serveurs** sur le schéma : bouton « Machine », ou double-clic dans le vide. Tire un câble jusqu'à un switch : Koala choisit un port libre du bon VLAN. Si ce port n'avait pas encore d'usage, il entre dans le VLAN et un message le dit, car la configuration du switch change.
- **À écrire dans Packet Tracer** : pour chaque machine, son adresse et, calculés, le masque, la passerelle et le DNS à recopier, ou la plage que le DHCP va distribuer.
- **Adresses des machines** (page Configurations) : le même tableau pour tout le réseau, à copier dans un compte rendu ou un tableur. Leurs câbles sont aussi dans le plan de câblage.
- **Alertes des machines** : adresse hors de son réseau, déjà prise ou que le DHCP peut aussi donner (« Exclure » la corrige en un clic), port mal choisi, aucun DHCP pour répondre.
- **Choisir par le nom** : les champs d'adresse des ACL, du testeur et du NAT proposent les machines à adresse fixe. Si l'une change d'adresse, Koala propose de mettre à jour les règles qui avaient l'ancienne.
- Les six exemples ont leurs postes et serveurs. Leurs configurations Cisco n'ont pas changé.

### Modifié

- **Vitesse** : après une modification, Koala ne recalcule que ce qui en dépend. Sur un grand réseau, cocher une case, taper un nom sur le schéma ou « Organiser » est nettement plus rapide ; sur un petit, la différence se voit peu.
- **Première visite** : l'écran dit d'abord ce que fait Koala, avec le même panneau que l'accueil. La seconde étape ne demande plus que le thème et la taille du texte ; la place de la configuration et l'ajustement du formulaire restent dans les paramètres.
- **Page « Configurations »** : une ligne par équipement, configurations en premier. Le plan de câblage et les adresses des machines sont dessous.
- **Écrans plus légers** : adresses exclues du DHCP repliées et lisibles d'un coup d'œil, intitulés de l'assistant VLSM écrits une seule fois, champs SSH alignés, phrases et traits en double retirés. L'état d'un équipement ne s'écrit que s'il a une alerte.

### Corrigé

- Le schéma s'ouvre même si deux VLAN portent le même numéro.
- Un déplacement interrompu (page quittée, équipement disparu) est annulé sans erreur.

### À savoir

- Les noms de champs de la fiche et le port des machines restent à vérifier dans Packet Tracer.
- Un projet enregistré avec des machines, puis ouvert et réenregistré dans une version plus ancienne de Koala, les perd.

## 2.3.0 (décembre 2026)

### Ajouté

- **Voir un exemple** propose six réseaux au lieu d'un, classés par niveau puis par taille : boulangerie, médiathèque, lycée (inchangé), agences immobilières, hôtel et transporteur. Un petit dessin montre la forme de chaque réseau.

### Modifié

- **« Souris et clavier »** (schéma) : chaque description est sous son geste, sur toute la largeur du panneau.

### À savoir

- Les cinq nouveaux réseaux ont été relus, mais pas encore essayés dans Packet Tracer ni sur de vrais appareils.
- **Transporteur** : branche et allume au moins un serveur à Lyon avant de tester les adresses automatiques de Lille et de Nîmes. Sur un vrai routeur 4331, le lien de secours (port Gi0/0/2) peut demander un module à insérer.

## 2.2.0 (décembre 2026)

### Ajouté

- **Tester une ACL** : sous ses règles, saisis un paquet (source et, pour une ACL étendue, destination, protocole et port). Koala dit s'il passe et allume la règle qui décide, y compris le refus invisible de la fin. Rien n'est enregistré dans le projet. Une ACL que l'équipement ne gardera pas (non écrite, ou remplacée par une autre de même numéro) ne se teste pas : elle ne filtre rien.
- **Règle d'ACL qui ne sert jamais** : un avertissement dit quelle règle, plus haut, décide avant elle. Une règle couverte seulement par plusieurs autres réunies n'est pas signalée.
- **Corriger en un clic** : dans la liste des alertes, un bouton dit ce qu'il va faire, le fait, et un message permet d'annuler. Pour deux oublis : un VLAN que le trunk ne laisse pas passer jusqu'au routeur, et un VLAN utilisé mais pas créé sur le switch.
- **Annuler et rétablir partout** : deux flèches près du nom du projet, qui nomment l'étape au survol. Elles remplacent celles du schéma.
- **Projet remplacé** : l'accueil propose de revenir au dernier projet remplacé par un autre, sans ses mots de passe.
- **Travail en danger** : un message prévient tout de suite si le navigateur ne garde plus ton travail, ou si un autre onglet de Koala garde le sien à la place.

### Modifié

- **Enregistrer** : avec Chrome ou Edge, tu choisis le dossier du fichier, et le projet ne compte comme enregistré qu'une fois le fichier écrit. Les fois suivantes, Koala remplace ce fichier sans redemander ; « Enregistrer sous… » permet d'en choisir un autre. Il l'oublie à la fermeture ou quand tu ouvres un autre projet.
- **Panneau de configuration allégé** : consignes, options et explications sont dans un menu « ⋯ » ; la case, l'explication et la copie d'un bloc apparaissent au survol.
- **Mots de passe en clair** : la copie et l'impression préviennent aussi, et seulement s'il y en a.
- **Commentaire du NAT** : il ne parle de la liste d'accès et de « overload » que si la configuration en contient. Aucune commande ne change.
- **Ctrl+Z** annule toujours la dernière modification, dans les formulaires comme dans le schéma ; Ctrl+Y ou Ctrl+Maj+Z la rétablit. Avant, dans les formulaires, il ne ramenait que l'équipement supprimé dont le message était affiché. Dans un champ de texte, il reste celui du navigateur.
- **Annuler une suppression** au clavier rend aussi les réglages mis de côté de l'équipement et la rubrique ouverte.

### À savoir

- Le testeur d'ACL n'a pas été comparé à Packet Tracer, et les configurations complètes du 3650 et du 4331 n'y ont pas encore été collées. Rien n'a été essayé sur de vrais appareils.

## 2.1.0 (décembre 2026)

### Ajouté

- **Switch Cisco 3650-24PS** (niveau 3) : 24 ports Gigabit et 4 ports de liaison. Koala n'écrit pas « switchport trunk encapsulation dot1q » pour lui, car il refuse cette commande.
- **Routeur Cisco 4331** : trois ports Gigabit.
- **Préparation du 3650 dans Packet Tracer** : son formulaire et « Avant de coller » rappellent qu'il arrive éteint, et qu'un câble cuivre sur ses ports de liaison demande un module GLC-T.
- **Licence MIT** : Koala peut être réutilisé, modifié et redistribué.
- **Disposition des boutons** (Paramètres, « Menu et navigation ») : rangés en haut, dans un menu Koala, ou dans un dock en bas qui laisse toute la largeur au travail.

### Modifié

- **Barre du haut** rangée par usage : Accueil et Ouvrir à gauche, puis le nom du projet avec Enregistrer et les alertes, et Paramètres au bout. Un point signale les changements à enregistrer.
- **Liste des alertes** : elle s'ouvre par-dessus la page au lieu de la pousser. Échap ou un clic à côté la referme.
- **Petites fenêtres** : la barre reste visible quand la page défile, le menu prend moins de place, et l'équipement choisi vient à l'écran.
- **Changer de modèle** renomme les ports par leur position (Fa0/1 devient Gi1/0/1 sur un 3650), y compris au bout des câbles chez les autres équipements. Un message dit combien de ports ont changé et permet d'annuler. Une ligne dont un port n'a pas d'équivalent reste telle quelle, avec son alerte.
- **Exemples de ports** : le champ des ports d'accès montre un exemple qui existe sur le modèle choisi.
- **Textes** : l'aide et les commentaires parlent de « switch de niveau 3 » au lieu d'un modèle précis.

### À savoir

- Les noms de ports du 3650 et du 4331 et les commandes qui leur sont propres ont été essayés dans Packet Tracer 9.0.1. Une configuration complète n'y a pas encore été collée, et rien n'a été essayé sur de vrais appareils.

## 2.0.0 (décembre 2026)

### Ajouté

- **Schéma du réseau** (menu « Schéma ») : tes équipements et leurs câbles, dessinés. Pose un switch ou un routeur, tire un câble d'un équipement à l'autre, choisis ses deux ports et confirme : Koala règle les deux bouts. Une vue « Réseau » et une vue « Ports », des zones, une recherche, et l'export en image.
- **Comprendre le réseau** (schéma) : suis le chemin entre deux équipements, mets un VLAN en avant, ou simule une panne pour voir ce qui se coupe.
- **Annuler et rétablir** (schéma, Ctrl+Z et Ctrl+Y) : chaque modification du projet porte un nom et peut être défaite.
- **Relier depuis le formulaire** : « Gi0/1 est relié à R1 sur Gi0/0 » écrit le câble des deux côtés.
- **Port relié plusieurs fois** : une nouvelle erreur le signale, car une prise ne reçoit qu'un câble.
- **Voir un exemple** (accueil) : ouvre le réseau d'un lycée déjà configuré, à explorer et à modifier. Un travail en cours n'est jamais remplacé sans confirmation.
- **Dupliquer** (projet complet) : un bouton à côté de « Supprimer » ajoute une copie de l'équipement, avec le prochain nom libre. Les réglages sont repris ; les adresses, les câbles, le router-on-a-stick, les interfaces de VLAN et les pools DHCP ne le sont pas, pour ne rien mettre en double.
- **Version dans le fichier du projet** : un fichier enregistré avec un Koala plus récent que le tien s'ouvre avec un avertissement, car certains réglages peuvent manquer.
- **Plan de câblage** (page « Configurations ») : la liste des câbles à brancher, port par port, à cocher au fur et à mesure et à copier en texte.
- **Assistant VLSM** : une liaison peut recevoir un câble du projet. « Appliquer au plan » écrit alors une adresse à chaque bout, et demande avant de remplacer une adresse déjà saisie.

### Sécurité

- **Fichiers piégés** : un projet de plus de 5 Mo, ou aux listes démesurées, est refusé avec la raison au lieu de figer la page. Un équipement compte 50 lignes de ports au plus. Ton brouillon, lui, se rouvre toujours.
- **Projets plus rapides** : la vérification des câbles est environ quatre fois plus rapide sur un grand réseau.

## 1.9.0 (décembre 2026)

### Ajouté

- **Ordre des équipements** : glisse une carte du menu vers le haut ou le bas pour la poser où tu veux (au doigt ou au clavier, par la petite poignée). L'ordre est enregistré tout seul et suit partout, fichier du projet compris.

### Modifié

- **Paramètres** : chaque réglage se lit comme une phrase (« Koala s’affiche en sombre »), avec son nom en titre et ses choix surlignés. À droite, un aperçu de Koala suit tes réglages, au-dessus de la liste de ce que tu as changé.
- **Rétablir** : le bouton dit la valeur qui revient, et chaque remise peut être annulée. « Tout rétablir » est avec la liste des changements, et dit ce qu'il remet.
- **Boutons** : nouvelle famille sur tout le site. L'action principale est pleine, une seule par écran ; ajouter prend la place de la ligne à venir ; retirer se rature en rouge et montre la ligne visée.
- **Plan d'adressage** : « + VLAN » est au bas de la liste, là où la ligne arrive.
- **Supprimer un équipement** : glisse sa carte de côté dans le menu, ou appuie sur Suppr. Un message propose « Annuler » (ou Ctrl+Z) : l'équipement revient à sa place, avec ses réglages et ses liaisons. Le bouton « Supprimer » demande toujours confirmation, et s'annule aussi.
- **Page « Configurations »** : le bouton Précédent du navigateur y ramène après « Modifier », à l'endroit quitté, avec les mêmes équipements dépliés.
- **Recherche des paramètres** : juste dès la première lettre. Elle regarde le début des mots, met d'abord les noms de réglages, et dit la catégorie de chaque résultat. ↓ ou Entrée mène au premier. Les choix surlignés ne se coupent plus en morceaux.
- **Mouvements** : « Copier » devient « Copié », les compteurs défilent, les volets s'ouvrent en douceur, un champ refusé se secoue. Rien ne bouge si les animations sont réduites.

## 1.8.0 (décembre 2026)

### Modifié

- **Formulaire plus large** : la configuration générée prend par défaut environ un tiers de la place à droite du menu, au lieu de 43 %. Une largeur déjà réglée à la main ne change pas, pas plus qu'avec « Ajustement à la place disponible » désactivé.
- **Formulaire plus aéré** : plus d'espace entre les champs ; le menu des catégories ne passe à gauche que s'il laisse assez de place.
- **Largeur des zones** : le bord du menu et celui de la configuration s'allument au survol ; le reste du temps, ils sont invisibles. L'option « Barres de largeur » disparaît des paramètres.
- **Recherche** : la touche « / » y mène, les mots trouvés sont surlignés et « ✕ » efface. Celle d'un équipement affiche aussi le nombre de résultats.
- **Menus déroulants** : nouveau style, commun avec les recherches, et la couleur du VLAN devant son nom. Par défaut, « Phrase » : des mots soulignés, et une règle d'ACL se lit d'une traite. « Surligneur » se choisit dans les paramètres. Dans Firefox, la liste ouverte reste celle du système, sans couleur de VLAN.

## 1.7.0 (décembre 2026)

### Ajouté

- **Préconfiguration** à la première visite : choisis comment tu utilises Koala (découverte, préparation rapide ou projection en classe), puis le thème, la taille du texte et la place de la configuration. « Passer » garde les réglages d'origine. Elle se relance dans Paramètres, « Confidentialité et données ».
- **Ajustement à la place disponible** (Paramètres, « Écran de travail », activé au départ) : quand la configuration est dessous ou masquée, le formulaire prend la place libérée. Désactivé : largeurs fixes.
- **Case décochée par erreur** : recocher une SVI, un VLAN du router-on-a-stick ou le router-on-a-stick lui-même rend ses ACL appliquées, ses choix RIP et ses réglages.
- **Nouveaux contrôles** :
  - postes d'un VLAN coupés de leur passerelle par un trunk intermédiaire qui ne transporte pas ce VLAN ;
  - interface d'administration qui restera éteinte, faute de port ou de trunk dans son VLAN ;
  - passerelle d'administration inutilisable (adresse du switch lui-même ou adresse du réseau) ;
  - SSH activé sur un équipement sans aucune adresse.

### Modifié

- **Champs à la bonne taille** : un numéro de VLAN, d'ACL ou de port est étroit, une adresse IP ou un réseau a juste la place qu'il faut, une description ou une bannière a sa propre ligne et n'est plus coupée.
- **Bulle des VLAN** : s'ouvre après une demi-seconde de survol au lieu d'un quart, pour ne plus apparaître au simple passage de la souris.
- **Passerelle avec un autre masque que le plan** : l'alerte nomme le masque à corriger au lieu de parler d'adresse en double.
- **Passerelle refusée par l'IOS** : le message dit aussi que l'interface de routage et le pool DHCP du VLAN ne seront pas écrits.
- **Une même cause, une seule alerte** : un trunk sans VLAN coché n'est plus signalé deux fois.

### Corrigé

- Ouvrir un fichier dont un équipement porte un identifiant piégé (« constructor ») ne fait plus planter Koala.
- Fermer l'onglet prévient quand quelque chose serait perdu (mots de passe non enregistrés, brouillon que le navigateur refuse de garder).
- Supprimer un VLAN du plan, décocher une SVI ou un VLAN du router-on-a-stick, ou désactiver le router-on-a-stick retire aussi les ACL et les choix RIP de ces interfaces.
- Après la suppression du dernier pool DHCP, le curseur revient sur le bouton d'ajout.
- Une interface de routeur saisie deux fois (« Gi0/1 » et « gi0/1 ») n'est écrite qu'une fois.
- Le VLAN des ports inutilisés n'affiche plus les détails du réseau des postes.
- Un lien de router-on-a-stick décrit avec une autre casse (« gi0/1 ») : l'alerte désigne le bon trunk.
- Plus d'avertissement DHCP sur un pool qui ne sera pas écrit.

## 1.6.0 (décembre 2026)

### Ajouté

- **Décorations** (Paramètres, « Apparence et lecture ») : des dessins discrets de nature derrière ton travail. Cinq choix, chacun montré en miniature : « Bois et collines » (au départ), « Feuillage », « Feuillage et sous-bois », « Filet d'eau » ou « Aucune ». Masquées sur un écran étroit et avec « Contraste renforcé ».
- **Barres de largeur** (Paramètres, « Écran de travail ») : peuvent être masquées. Les largeurs déjà choisies restent.
- **Enregistrer** : la fenêtre prévient quand les mots de passe ne seront pas dans le fichier.

## 1.5.2 (décembre 2026)

### Modifié

- **Affichage allégé** : chaque écran montre d'abord l'essentiel, le reste s'ouvre en un clic.
  - **Plan d'adressage** : adresses utilisables, plage, masque et diffusion s'affichent avec « Détails des réseaux », et restent affichées quand tu changes d'écran et reviens. Un même avertissement sur plus de trois VLANs est écrit une seule fois.
  - **Équipement** : la recherche est en haut, à côté du nom ; le modèle se choisit dans « Général » ; « Administration à distance » devient « Administration ».
  - **Configuration** : les conseils sont dans « Avant de coller ». L'avertissement sur les mots de passe arrive après un téléchargement.
  - **Page « Configurations »** : les équipements sont repliés à l'arrivée ; « Copier » et « Télécharger .txt » restent visibles.
  - **Alertes** : rangées par endroit (plan, puis chaque équipement), erreurs d'abord.
  - **Accueil** : « Reprendre » est l'action principale quand un projet est en cours.
  - **Paramètres** : une catégorie à la fois ; la recherche cherche dans toutes.
- **« Enregistrer »** n'est surligné que s'il y a un changement à enregistrer : il revient au repos après le téléchargement du fichier, ou si tu rétablis les valeurs d'origine.
- **Changer d'équipement** se fait dans le menu de gauche, en un clic : les boutons « ← SW1 » et « R1 → » du bas du formulaire sont retirés. Le formulaire et la configuration repartent du haut, et le menu défile pour montrer l'équipement choisi. Alt + ↑/↓ marche toujours.

## 1.5.1 (décembre 2026)

### Nouveau

- **Barre du projet** : des mots à la place des boutons encadrés. Un trait de surligneur passe sur celui que tu vises ; « Enregistrer », l'action principale, est déjà surligné.

### Corrigé

- **« Accueil » puis « Reprendre »** : les mots de passe et la saisie de l'assistant VLSM reviennent avec le projet, tant que l'onglet n'est ni fermé ni rechargé. Les mots de passe ne sont toujours jamais écrits dans le navigateur.

## 1.5.0 (décembre 2026)

### Nouveau

- **Réglages d'un switch ou d'un routeur** : plus de sections à déplier. La façade de l'équipement est cliquable (VLAN, trunk, adresse IP ou erreur visibles sur chaque port) et un menu à icônes montre ce qui est configuré, vide ou en erreur.
- **Plusieurs ports à la fois** : Maj ou Ctrl + clic, ou le bouton « Plusieurs ports », puis un seul réglage pour tous. Un VLAN coché passe sur tous les trunks choisis.
- **Changer l'usage d'un port** puis revenir en arrière retrouve ses réglages, tant que le projet reste ouvert. Si un port perd ainsi son adresse, les ACL qui lui étaient appliquées partent et reviennent avec elle.
- **Page « Paramètres »** (accueil et barre du projet) : thème clair ou sombre, taille du texte, contraste, animations, menu replié, ordre des équipements, page d'ouverture, place de la configuration, valeurs de départ des nouveaux équipements, mots de passe masqués à l'écran… Recherche, retour à l'origine option par option ou en bloc, export et import, effacement de tout ce que Koala garde dans le navigateur. Tes réglages d'avant sont repris.
- **Commentaires** : le choix est maintenant retenu d'une visite à l'autre.
- **Recherche d'un réglage** par son nom ou sa commande Cisco (« natif », « helper-address », « Fa0/5 »…) ; « Fa0/1-12 » choisit toute la plage.

### Corrigé

- **Boutons** : « Retirer la configuration de niveau 3 » et les autres libellés longs tiennent sur une ligne ; mêmes tailles de bouton partout, à la hauteur des champs.
- **Router-on-a-stick** : le changer de port garde les choix RIP et les ACL de ses sous-interfaces.
- **Nom de VLAN** : « default » ou « VLAN0030 », que le switch donne lui-même à un autre VLAN, est maintenant signalé.
- **VLAN supprimé** : ses choix RIP et ses ACL sur les sous-interfaces d'un routeur partent avec lui.

## 1.1.0 (décembre 2026)

### Nouveau

- **Page « Configurations »** : celles de tous les équipements au même endroit, avec le choix des équipements et des blocs à inclure, en un seul fichier ou un fichier par équipement. « Tout télécharger » se trouve maintenant là.
- **Configuration à la carte** : couleurs, taille du texte, numéros de ligne, copie d'un seul bloc, blocs à exclure, détails des VLAN en commentaires.
- **VLAN** : adresses utilisables, plage, masque et diffusion affichés dans le plan, et dans une bulle au survol d'un VLAN.
- **Administration d'un switch** : adresse et passerelle proposées selon le VLAN choisi ; un masque différent de celui du VLAN est signalé.
- **Nouvelle apparence** : une couleur par VLAN, panneau de ports, nouvel accueil, largeur des colonnes réglable à la souris ou au clavier.

### Corrigé

- Si le navigateur refuse de garder le travail (stockage plein ou bloqué), « Accueil » et « Recharger » demandent une confirmation au lieu de tout perdre.
- Deux onglets ouverts : quitter un onglet où rien n'a changé ne remplace plus le travail gardé par l'autre ; « Accueil » prévient si ce projet-ci n'est plus gardé.
- L'accueil, le bouton « Accueil » et le bandeau de mise à jour rappellent que les mots de passe ne sont pas gardés.
- Une interface utilisée deux fois : le message nomme les lignes en cause comme à l'écran, quand elles diffèrent.
- Un message d'erreur ou d'avertissement ne décale plus les cases de sa ligne.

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
