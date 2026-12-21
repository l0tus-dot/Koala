# Vérification des configs de référence dans Packet Tracer

À faire dans **la plus ancienne version de Packet Tracer utilisée à l'école (8.6 à 8.9)**.
Les configs à coller sont les fichiers `*.expected.txt` de ce dossier (générés à partir des `*.project.json`).

- Version de Packet Tracer : 9.0.1 (plus récente que la fourchette visée : à refaire en 8.x si l'école l'utilise encore)
- Date : 06/12/2026
- Testeur : l'utilisateur (`roas.R1`), puis Claude à la souris dans Packet Tracer (le reste). Les connexions SSH et Telnet n'ont pas été ouvertes : Claude ne tape pas de mot de passe de connexion. Il a seulement vérifié que l'invite `Password:` s'affiche.

### Résultat du passage du 06/12/2026 (Packet Tracer 9.0.1)

**Aucune ligne refusée, dans aucune des 16 configs de référence ni dans celles du TP du lycée.** Premier passage : `roas.R1` (2911), `roas.SW1` (2960), `switch-trunk-defaut.SW1` (2960), `nat.R1` (2911), `acl.R1` (2911), `l3.DSW1` (3560-24PS) et `rip.DSW1` (3560-24PS), collés sur des équipements neufs. S'y ajoutent les essais de la section 9 sur un 2960, un 3560 et un 2911, et le TP du lycée (`docs/exemples/R1.txt` et `SW1.txt`) câblé avec un PC. `roas.R1` a été collé avec ses commentaires, les autres sans les lignes `!`.

Second passage, le même jour : chaque topologie des sections 1 à 8 a été montée en entier, avec ses PC, et toutes les configs ont été collées **avec leurs commentaires** sur des équipements neufs. Cela comprend les configs déjà essayées au premier passage. Ensuite, on a fait les tests de bout en bout (DHCP, pings, tracert, navigateur, NAT) et les essais complémentaires des sections 7 (ACL sur SVI, relais DHCP, `no ip routing`) et 8 (`auto-summary`), ainsi que les affichages restants de la section 9. Le détail est coché section par section.

Bout en bout (TP du lycée) : le PC du VLAN 10 reçoit 172.16.0.200 / 255.255.255.224, passerelle 172.16.0.222, DNS 8.8.8.8 ; ping vers 172.16.0.222 (4/4) et vers SW1 172.16.0.193 (3/4, le premier perdu, sans doute à cause d'ARP). La connexion SSH avec mot de passe n'a pas été ouverte : reste à faire à la main.

Pas encore faits :

- **les connexions SSH et Telnet avec mot de passe** (à faire à la main ; l'invite `Password:` a été vue, sauf pour SW1 en sections 1 et 6, pas essayé) ;
- les vérifications par `show running-config`, sauf les `| include` et `| section` cités ;
- `show ip ssh` ;
- le ping PC1 → 8.8.8.8 de la section 5 et l'entrée `icmp` de sa table NAT ;
- les `show` de `nat.SW1` et `acl.SW1`, certains `show ip interface brief` (sections 1 à 5) et le `show ip route` de R1 en section 3 ;
- l'isolation PC1 / PC2 de la section 2 ;
- les SSH refusés depuis PC-ELEVE en section 6 ;
- l'affichage du trunk `none` sur le 2960 (la ligne est acceptée) ;
- la vérification des SVI de DSW1 **avant** le branchement de SW1 (section 7) ;
- les essais facultatifs (`telnet 203.0.113.2 80`, retrait de l'ACL 110).

Constats :

- Le **3560** pose lui aussi la question « initial configuration dialog » (étape 2 corrigée).
- Packet Tracer retire les accents des lignes de commentaire `!` à l'affichage ; sans conséquence.
- « SSH 1.99 has been enabled » s'affiche après la génération de la clé, avant `ip ssh version 2` : normal.
- Les messages « changed state to down » sans câble branché sont normaux.
- Packet Tracer ne connaît pas `show running-config interface …` ni `terminal length 0`. Pour voir les VLANs autorisés d'un trunk, utiliser `show interfaces GigabitEthernet0/1 switchport` (ligne « Trunking VLANs Enabled ») : `show interfaces trunk` n'affiche rien tant que le trunk n'est pas relié à un autre équipement.
- Packet Tracer ne connaît pas non plus `show banner motd` ni `show interfaces description` (« % Invalid input detected ») : utiliser `show running-config | include …`. En revanche `| include` et `| section line vty` marchent.
- Une commande `show` qui s'arrête sur `--More--` avale la commande collée juste après : coller les `show` un par un (Espace pour la page suivante, `q` pour sortir).
- Quand on tire un câble, le menu des ports ne liste que les ports **libres** : les positions se décalent après chaque câble, il faut lire le nom du port avant de cliquer.
- Dans IP Configuration d'un PC, le champ passerelle est déjà rempli (`0.0.0.0`) : le vider avant de taper. Pour une adresse 172.16.x.x, Packet Tracer propose le masque de classe B (`255.255.0.0`) : le remplacer par `255.255.255.0`.
- Le PC de Packet Tracer peut perdre des caractères dans Command Prompt : en section 7, le début de `tracert`, tapé juste après la fin d'un ping, a été perdu (`cert` refusé) ; il faut retaper la commande.

## Mode opératoire commun

Pour chaque équipement :

1. Poser l'équipement du bon modèle (indiqué dans la section).
2. Ouvrir l'onglet **CLI**. Sur un **routeur** ou un **3560** neuf, le message « Would you like to enter the initial configuration dialog? » apparaît : répondre `no`, puis attendre l'invite `Router>` ou `Switch>` (le 2960 affiche directement `Switch>`, sans cette question).
3. Copier **tout** le contenu du fichier `.expected.txt` et le coller dans la CLI.
4. Noter dans « Lignes refusées » chaque ligne qui provoque `% Invalid input`, `% Incomplete command` ou une invite inattendue (avec le message exact).
5. Lancer les commandes `show` de la section et cocher OK ou KO.

Mots de passe des projets : enable `Classe2026`, console `Console2026`, VTY `Distant2026`, utilisateur SSH `admin` / `Admin2026`.

> Attention : coller une deuxième fois la config sur un équipement déjà configuré ne marche pas tel quel : la ligne `enable` demande alors le mot de passe enable et consomme la ligne suivante. De même, sur un équipement qui a déjà des clés RSA, `crypto key generate rsa` demande « replace them? [yes/no] » et consomme la ligne suivante comme réponse. Repartir d'un équipement neuf (ou supprimer la config avec `erase startup-config` + `reload`).

## Points de doute connus

À surveiller en particulier :

- [ ] `crypto key generate rsa general-keys modulus 2048` : une invite (confirmation ou taille de clé) apparaît-elle ? La clé est-elle générée (`show ip ssh` indique « SSH Enabled - version 2.0 ») ? **OK** pour l'absence d'invite en 9.0.1 (« SSH 1.99 has been enabled » s'affiche) ; `show ip ssh` à lancer
- [x] `line vty 0 15` sur le 2960 et le 3560, et `line vty 0 4` sur les routeurs 1941 et 2911 : acceptés ? **OK** (2960, 3560, 2911 et 1941)
- [x] `encapsulation dot1Q 99 native` sur la sous-interface `GigabitEthernet0/0.99` du 2911 : acceptée ? **OK**
- [x] `domain-name lab.local` dans les pools DHCP du 2911 : accepté ? **OK**
- [x] Trunk avec le VLAN natif par défaut (projet `switch-trunk-defaut`) : `switchport trunk native vlan 1` et `switchport trunk allowed vlan 1,10,20` acceptés, **aucun** bloc `vlan 1` dans la config, et pas de message « Default VLAN 1 may not have its name changed ». **OK**
- [x] Les lignes de commentaire `!` (dont celles avec accents) : ignorées sans erreur, y compris celles collées après `end` (en mode exec, avant `write memory`) ? **OK** : toutes les configs des sections 1 à 8 ont été collées avec leurs commentaires au second passage
- [x] *(Relecture de décembre 2026)* `no shutdown` dans chaque bloc de ports access et de trunk (`interface range FastEthernet0/1 - 10`, `interface GigabitEthernet0/1`) : accepté sur le 2960 et le 3560 ? **OK**
- [x] *(Relecture de décembre 2026)* `switchport trunk allowed vlan none`, les plages (`10-12,20`) et `switchport trunk allowed vlan add …` : essais de la section 9. **OK**
- [x] *(Relecture de décembre 2026)* Bannière et description de 200 caractères, VLANs natifs `NATIF98` / `NATIF99`, ACL nommée au type illisible : essais de la section 9. **OK**

---

## 1. Projet `roas` — `roas.R1.expected.txt` et `roas.SW1.expected.txt`

### Topologie

- **R1** : routeur **2911**. **SW1** : switch **2960** (2960-24TT).
- Câble droit : **R1 Gi0/0 ↔ SW1 Gi0/1** (trunk, VLAN natif 99).
- **PC1** sur **SW1 Fa0/1** (VLAN 10, Eleves, 192.168.1.0/25, passerelle 192.168.1.1).
- **PC2** sur **SW1 Fa0/11** (VLAN 20, Profs, 192.168.1.128/26, passerelle 192.168.1.129).
- Les deux PC en **DHCP** (Desktop → IP Configuration → DHCP).
- SW1 est administré en 192.168.1.2/25 (VLAN 10), passerelle 192.168.1.1.

### `roas.R1.expected.txt` (2911)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé avec les commentaires)
- [ ] `show running-config` : sous-interfaces `Gi0/0.10`, `Gi0/0.20`, `Gi0/0.99`, pools `VLAN10` et `VLAN20`, `line vty 0 4` avec `login local` et `transport input ssh`. OK / KO
- [ ] `show ip interface brief` : `Gi0/0`, `Gi0/0.10` (192.168.1.1), `Gi0/0.20` (192.168.1.129) en `up / up`. OK / KO
- [x] `show ip dhcp binding` (après le test DHCP des PC) : une adresse par PC. **OK** (192.168.1.11 et 192.168.1.139)

Lignes refusées :

```
aucune
```

### `roas.SW1.expected.txt` (2960)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé sans les lignes `!`, puis avec au second passage)
- [ ] `show running-config` : trunk `Gi0/1` avec natif 99 et `allowed vlan 10,20,99`, `interface vlan 10`, `line vty 0 15`. OK / KO
- [x] `show vlan brief` : VLAN 10 Eleves (Fa0/1-10), 20 Profs (Fa0/11-20), 99 Natif. **OK**
- [ ] `show ip interface brief` : `Vlan10` 192.168.1.2 en `up / up`. OK / KO
- [x] `show interfaces trunk` : `Gi0/1` en trunking, natif 99, VLANs 10,20,99. **OK**

Lignes refusées :

```
aucune
```

### Tests de bout en bout

- [x] PC1 obtient une adresse en DHCP dans 192.168.1.11 à 192.168.1.126, passerelle 192.168.1.1. **OK** (192.168.1.11 /25)
- [x] PC2 obtient une adresse en DHCP dans 192.168.1.139 à 192.168.1.190, passerelle 192.168.1.129. **OK** (192.168.1.139 /26 ; PC2 branché sur Fa0/12, du VLAN 20 lui aussi)
- [x] Ping inter-VLAN : PC1 → PC2 réussit (le premier ping peut échouer à cause d'ARP). **OK** (essai fait de PC2 vers PC1 : 3/4, TTL 127)
- [ ] SSH depuis PC1 vers R1 : `ssh -l admin 192.168.1.1`, mot de passe `Admin2026`. OK / KO (invite `Password:` vue ; connexion à ouvrir à la main)
- [ ] SSH depuis PC2 vers SW1 : `ssh -l admin 192.168.1.2`, mot de passe `Admin2026`. OK / KO (pas essayé)
- [x] Telnet refusé : `telnet 192.168.1.1` depuis PC1 est rejeté. **OK** (« Open », puis aussitôt « [Connection to 192.168.1.1 closed by foreign host] »)

---

## 2. Projet `switch-seul` — `switch-seul.SW1.expected.txt`

### Topologie

- **SW1** : switch **2960** (2960-24TT), seul.
- **PC1** sur **Fa0/1** (VLAN 10), **PC2** sur **Fa0/11** (VLAN 20), en adresses fixes (ex. 192.168.10.10/24 et 192.168.20.10/24).
- **PC-Admin** sur **Fa0/24** (VLAN 99), adresse fixe 192.168.99.10/24, passerelle 192.168.99.1. Il faut un port actif dans le VLAN 99 pour que `Vlan99` passe `up`.
- Ports inutilisés Fa0/21-23 et Gi0/1-2 : parqués dans le VLAN 999 et éteints.

### `switch-seul.SW1.expected.txt` (2960)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé avec les commentaires)
- [ ] `show running-config` : VLANs 10, 20, 99 et 999, ports parqués en `shutdown`, `interface vlan 99`, `line vty 0 15` avec `password` + `login`. OK / KO
- [x] `show vlan brief` : 10 Eleves (Fa0/1-10), 20 Profs (Fa0/11-20), 99 Admin (Fa0/24), 999 Parking (Fa0/21-23, Gi0/1-2). **OK**
- [ ] `show ip interface brief` : `Vlan99` 192.168.99.2 en `up / up` ; Fa0/21-23 et Gi0/1-2 en `administratively down`. OK / KO (ports parqués vus en `administratively down` ; `Vlan99` vu en `up / down` avant le branchement de PC-Admin, `up / up` non relevé ensuite, mais le ping 3/4 de la ligne suivante montre que la SVI fonctionne)
- [x] Ping PC-Admin → 192.168.99.2 réussit. **OK** (3/4)
- [ ] Telnet PC-Admin → 192.168.99.2 : demande le mot de passe `Distant2026`, puis `enable` demande `Classe2026`. OK / KO (bannière puis « User Access Verification / Password: » vues ; mot de passe à essayer à la main)
- [ ] Isolation : PC1 ne peut pas pinguer PC2 (pas de routeur dans ce projet : c'est attendu). OK / KO

Pas de DHCP ni de SSH dans ce projet.

Lignes refusées :

```
aucune
```

---

## 3. Projet `routeur-routes` — `routeur-routes.R1.expected.txt` et `routeur-routes.R2.expected.txt`

### Topologie

- **R1** et **R2** : routeurs **1941**.
- Câble croisé (ou automatique) : **R1 Gi0/1 ↔ R2 Gi0/1** (réseau 10.0.0.0/30 : R1 = 10.0.0.1, R2 = 10.0.0.2).
- Les PC sont reliés **directement** au port du routeur : **câble croisé** (ou le câble automatique de Packet Tracer).
- **PC1** sur **R1 Gi0/0** : 192.168.10.10/24, passerelle 192.168.10.1 (LAN siège).
- **PC2** sur **R2 Gi0/0** : 192.168.20.10/24, passerelle 192.168.20.1 (LAN agence).
- R1 : route statique vers 192.168.20.0/24 par 10.0.0.2. R2 : route statique vers 192.168.10.0/24 et route par défaut, les deux par 10.0.0.1.

### `routeur-routes.R1.expected.txt` (1941)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé avec les commentaires)
- [ ] `show running-config` : `Gi0/0` et `Gi0/1` adressées, `ip route 192.168.20.0 255.255.255.0 10.0.0.2`. OK / KO
- [ ] `show ip interface brief` : `Gi0/0` et `Gi0/1` en `up / up`. OK / KO
- [ ] `show ip route` : une route `S` vers 192.168.20.0/24. OK / KO

Lignes refusées :

```
aucune
```

### `routeur-routes.R2.expected.txt` (1941)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé avec les commentaires)
- [ ] `show running-config` : `ip route 192.168.10.0 255.255.255.0 10.0.0.1` et `ip route 0.0.0.0 0.0.0.0 10.0.0.1`. OK / KO
- [ ] `show ip interface brief` : `Gi0/0` et `Gi0/1` en `up / up`. OK / KO
- [x] `show ip route` : une route `S` vers 192.168.10.0/24 et une route `S*` 0.0.0.0/0 (« Gateway of last resort is 10.0.0.1 »). **OK**

Lignes refusées :

```
aucune
```

### Tests de bout en bout

- [x] Ping PC1 → PC2 réussit. **OK** (2/4, les deux premiers perdus à cause d'ARP, TTL 126)
- [ ] Telnet PC1 → 192.168.10.1 : demande `Distant2026`. OK / KO (bannière puis `Password:` vues ; mot de passe à essayer à la main)

Pas de VLAN, de DHCP ni de SSH dans ce projet.

---

## 4. Projet `switch-trunk-defaut` — `switch-trunk-defaut.SW1.expected.txt`

But : vérifier qu'un trunk laissé avec le VLAN natif par défaut (1) ne crée ni ne renomme le VLAN 1 (il existe toujours et ne peut pas être renommé), et que le parking dans le VLAN 999 fonctionne.

### Topologie

- **SW1** : switch **2960** (2960-24TT).
- **SW2** : un second switch **2960** **neuf, sans aucune configuration**, relié par un câble croisé **SW1 Gi0/1 ↔ SW2 Gi0/1** (SW2 négocie le trunk tout seul : il sert seulement à faire monter le lien).
- **PC1** sur **SW1 Fa0/1** (VLAN 10) : 192.168.10.10/24, passerelle 192.168.10.1.
- **PC2** sur **SW1 Fa0/11** (VLAN 20) : 192.168.20.10/24, passerelle 192.168.20.1.
- SW1 est administré en 192.168.10.2/24 (VLAN 10).
- Ports inutilisés Fa0/21-24 et Gi0/2 : parqués dans le VLAN 999 et éteints.

### `switch-trunk-defaut.SW1.expected.txt` (2960)

- [x] Config collée sans erreur (en particulier aucune erreur sur le VLAN 1). **OK** (PT 9.0.1, collé sans les lignes `!`, puis avec au second passage)
- [ ] `show running-config` : trunk `Gi0/1` avec `switchport trunk native vlan 1` (ou natif non affiché, car c'est la valeur par défaut) et `allowed vlan 1,10,20` ; aucune section `vlan 1`. OK / KO
- [x] `show vlan brief` : VLAN 1 toujours nommé `default`, 10 Eleves (Fa0/1-10), 20 Profs (Fa0/11-20), 999 Parking (Fa0/21-24, Gi0/2). **OK** (VLAN 1 `default` sans aucun port)
- [x] `show interfaces trunk` : `Gi0/1` en trunking, natif 1, VLANs autorisés 1,10,20. **OK**
- [ ] `show ip interface brief` : `Vlan10` 192.168.10.2 en `up / up` ; Fa0/21-24 et Gi0/2 en `administratively down`. OK / KO
- [x] Ping PC1 → 192.168.10.2 réussit. **OK** (3/4)
- [ ] Telnet PC1 → 192.168.10.2 : demande `Distant2026`. OK / KO (bannière puis `Password:` vues ; mot de passe à essayer à la main)

Pas de routeur, de DHCP ni de SSH dans ce projet.

Lignes refusées :

```
aucune
```

---

## 5. Projet `nat` — `nat.R1.expected.txt` et `nat.SW1.expected.txt`

But : vérifier le PAT (sortie des deux VLANs par l'adresse de `Gi0/1`) et le NAT statique TCP 80 qui publie le serveur web du VLAN 10.

### Topologie

- **R1** : routeur **2911**. **SW1** : switch **2960** (2960-24TT).
- **ISP** : un second routeur **2911**, **non configuré par Koala**, qui simule le fournisseur d'accès (config à taper à la main, ci-dessous).
- Câble droit : **R1 Gi0/0 ↔ SW1 Gi0/1** (trunk, VLAN natif 99).
- Câble croisé (ou automatique) : **R1 Gi0/1 ↔ ISP Gi0/0** (réseau 203.0.113.0/30 : R1 = 203.0.113.2, ISP = 203.0.113.1).
- **SRV** (serveur Packet Tracer, service HTTP actif) sur **SW1 Fa0/10** (VLAN 10, Serveurs) : adresse fixe 192.168.10.200/24, passerelle 192.168.10.1.
- **PC1** sur **SW1 Fa0/1** (VLAN 10) et **PC2** sur **SW1 Fa0/11** (VLAN 20, Postes), en **DHCP**.
- **PC-EXT** (client « Internet », pour tester le serveur avec un navigateur) sur **ISP Gi0/1**, adresse fixe 198.51.100.10/24, passerelle 198.51.100.1.
- SW1 est administré en 192.168.10.2/24 (VLAN 10), passerelle 192.168.10.1.

Config du routeur ISP (après avoir répondu `no` au dialogue initial) :

```
enable
configure terminal
hostname ISP
interface GigabitEthernet0/0
 ip address 203.0.113.1 255.255.255.252
 no shutdown
 exit
interface Loopback0
 ip address 8.8.8.8 255.255.255.255
 exit
interface GigabitEthernet0/1
 ip address 198.51.100.1 255.255.255.0
 no shutdown
 exit
end
```

L'ISP n'a **aucune route** vers 192.168.10.0/24 ni 192.168.20.0/24 : c'est voulu. Grâce au PAT, il ne voit que 203.0.113.2, qui lui est directement connecté. Si un ping vers 8.8.8.8 réussit, c'est donc bien la traduction qui fonctionne.

### Points à surveiller

Aucun point de doute connu pour ces commandes dans Packet Tracer 8.x. Signaler quand même toute ligne refusée, en particulier :

- [x] `no access-list 1` sur un routeur neuf (l'ACL n'existe pas encore) : acceptée sans message ? **OK**
- [x] `ip nat inside` sur les sous-interfaces `Gi0/0.10` et `Gi0/0.20` : accepté ? **OK**
- [x] `ip nat inside source static tcp 192.168.10.200 80 203.0.113.2 80` alors que 203.0.113.2 est l'adresse de `Gi0/1`, qui porte aussi le PAT : acceptée, sans message d'avertissement ? **OK**

### `nat.R1.expected.txt` (2911)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé sans les lignes `!`, puis avec au second passage)
- [ ] `show running-config` : `ip nat outside` sur `Gi0/1`, `ip nat inside` sur `Gi0/0.10` et `Gi0/0.20` (pas sur `Gi0/0.99`), `access-list 1` avec deux lignes `permit`, `ip nat inside source list 1 interface GigabitEthernet0/1 overload`, `ip nat inside source static tcp 192.168.10.200 80 203.0.113.2 80`, `ip route 0.0.0.0 0.0.0.0 203.0.113.1`. OK / KO
- [ ] `show ip interface brief` : `Gi0/1` (203.0.113.2), `Gi0/0.10` et `Gi0/0.20` en `up / up`. OK / KO
- [x] `show ip nat translations` **avant** tout trafic : seule l'entrée statique `tcp 203.0.113.2:80 192.168.10.200:80` apparaît. **OK**
- [ ] `show ip nat translations` **après** le ping de PC1 vers 8.8.8.8 : une entrée `icmp 203.0.113.2:<n> 192.168.10.<x>:<n> 8.8.8.8:<n> 8.8.8.8:<n>`. OK / KO
- [x] `show ip nat statistics` : `Outside interfaces: GigabitEthernet0/1`, `Inside interfaces: GigabitEthernet0/0.10, GigabitEthernet0/0.20`, compteur `Hits` qui augmente après les pings. **OK** (Hits 11 après les essais, sur un routeur neuf)

Lignes refusées :

```
aucune
```

### `nat.SW1.expected.txt` (2960)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé avec les commentaires)
- [ ] `show vlan brief` : 10 Serveurs (Fa0/1-10), 20 Postes (Fa0/11-20), 99 Natif. OK / KO
- [ ] `show interfaces trunk` : `Gi0/1` en trunking, natif 99, VLANs 10,20,99. OK / KO

Lignes refusées :

```
aucune
```

### Tests de bout en bout

- [x] PC1 et PC2 obtiennent une adresse en DHCP (192.168.10.11 et suivantes, 192.168.20.11 et suivantes) ; aucune ne vaut 192.168.10.200. **OK** (192.168.10.11 et 192.168.20.11)
- [ ] Ping PC1 → 8.8.8.8 réussit (le premier ping peut échouer à cause d'ARP). OK / KO
- [x] Ping PC2 → 8.8.8.8 réussit. **OK** (3/4, TTL 254)
- [x] Sur ISP, `ping 192.168.10.11` **échoue** (réseau privé non routé : c'est attendu). **OK** (0/5)
- [x] NAT statique : sur PC-EXT, Desktop → Web Browser → `http://203.0.113.2` affiche la page du serveur SRV ; juste après, `show ip nat translations` sur R1 montre une entrée `tcp 203.0.113.2:80 192.168.10.200:80 198.51.100.10:<n> 198.51.100.10:<n>`. **OK** (`198.51.100.10:1025`)
- [ ] Facultatif, sans PC-EXT : sur ISP, `telnet 203.0.113.2 80` ouvre une connexion (écran vide, sortir avec Ctrl+Shift+6 puis `x`, ou `disconnect`) ; pendant ce temps, `show ip nat translations` sur R1 montre une entrée `tcp 203.0.113.2:80 192.168.10.200:80 203.0.113.1:<n> 203.0.113.1:<n>`. OK / KO
- [x] Ping inter-VLAN PC1 → PC2 réussit toujours (le NAT ne gêne pas le routage interne). **OK** (essai fait de PC2 vers PC1 : 3/4, TTL 127)

Note : depuis un PC du LAN, `http://203.0.113.2` n'atteint **pas** le serveur (l'IOS ne fait pas de « NAT en épingle », hairpin) ; depuis le LAN on utilise directement 192.168.10.200. Ce n'est pas un défaut de la config.

---

## 6. Projet `acl` — `acl.R1.expected.txt` et `acl.SW1.expected.txt`

But : vérifier une ACL étendue numérotée appliquée en entrée sur une sous-interface ROAS (les élèves n'atteignent du VLAN 10 que le serveur web), et les ACL standard (nommée sur R1, numérotée sur SW1) qui réservent le SSH au VLAN 10.

### Topologie

- **R1** : routeur **2911**. **SW1** : switch **2960** (2960-24TT).
- Câble droit : **R1 Gi0/0 ↔ SW1 Gi0/1** (trunk, VLAN natif 99).
- **SRV** (Server-PT) sur **SW1 Fa0/10** (VLAN 10, Serveurs) : adresse fixe 192.168.10.200/24, passerelle 192.168.10.1 ; onglet Services : **HTTP** et **HTTPS** sur On.
- **PC-ADMIN** sur **SW1 Fa0/1** (VLAN 10) et **PC-ELEVE** sur **SW1 Fa0/11** (VLAN 20, Eleves), en **DHCP**.
- SW1 est administré en 192.168.10.2/24 (VLAN 10), passerelle 192.168.10.1.

ACL 110, en entrée sur `Gi0/0.20` (trafic venant des élèves) : HTTP (80) et HTTPS (443) vers 192.168.10.200 autorisés, tout le reste vers 192.168.10.0/24 refusé, tout le reste autorisé. ACL standard `ADMIN` sur les VTY de R1 et ACL standard 10 sur les VTY de SW1 : seul 192.168.10.0/24 peut ouvrir une session SSH.

### Points à surveiller

- [x] `no ip access-list standard ADMIN` sur un routeur neuf (l'ACL n'existe pas encore) : acceptée sans message ? **OK**
- [x] `no access-list 110` et `no access-list 10` sur un équipement neuf : acceptées sans message ? **OK** (aucune ligne refusée)
- [ ] `access-list 110 remark …` sur R1, `access-list 10 remark …` sur SW1 (2960), puis ` remark …` dans `ip access-list standard ADMIN` : acceptés ? Les remarques apparaissent-elles dans `show running-config` ? OK / KO (acceptés ; `show running-config` pas relevé)
- [x] `ip access-group 110 in` sur `Gi0/0.20` collé **avant** la définition de l'ACL 110 (l'ordre de la config) : accepté sans message ? **OK**
- [x] `access-class ADMIN in` (ACL nommée) sous `line vty 0 4` : accepté ? **OK**
- [x] ACL nommée sur le 2960 (Koala l'écrit quand l'élève choisit l'identification « nommée » sur un switch) : sur SW1, taper à la main `configure terminal`, `ip access-list standard TEST`, ` remark essai`, ` permit 192.168.10.0 0.0.0.255`, `exit`, `line vty 0 15`, ` access-class TEST in`, puis `end`. Chaque ligne est-elle acceptée par le 2960 ? Remettre ensuite `access-class 10 in` sur les VTY et supprimer `TEST` (`no ip access-list standard TEST`). **OK** (toutes acceptées ; `show access-lists` montre `10` et `TEST`)
- [x] Changement de type d'une ACL nommée puis nouveau collage (Koala écrit `no ip access-list extended X` avant de redéfinir X en étendue) : sur R1, taper `ip access-list standard TEST`, ` permit any`, `exit`, puis `no ip access-list extended TEST`. L'ACL standard `TEST` a-t-elle disparu de `show access-lists` ? Si elle est toujours là, `ip access-list extended TEST` est-il refusé ? Noter le comportement, puis `no ip access-list standard TEST`. **OK** : `no ip access-list extended TEST` supprime aussi l'ACL **standard** `TEST`, qui disparaît de `show access-lists` (Packet Tracer la supprime quel que soit son type)

### `acl.R1.expected.txt` (2911)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé sans les lignes `!`, puis avec au second passage)
- [ ] `show running-config` : `ip access-group 110 in` sous `interface GigabitEthernet0/0.20` (et nulle part ailleurs), `access-list 110` avec ses 4 règles et 2 `remark`, `ip access-list standard ADMIN` avec sa remarque et `permit 192.168.10.0 0.0.0.255`, `access-class ADMIN in` sous `line vty 0 4`. OK / KO
- [x] `show ip interface GigabitEthernet0/0.20` : « Inbound access list is 110 » et « Outgoing access list is not set ». **OK**
- [x] `show access-lists` : `Extended IP access list 110` et `Standard IP access list ADMIN`, avec un compteur « (n match(es)) » qui augmente sur les bonnes lignes après les tests de bout en bout (`eq 80` / `eq 443` après le navigateur, `deny ip` après le ping refusé, `ADMIN` après le SSH depuis PC-ADMIN). **OK** (`eq www` 6, `eq 443` 5, `deny ip` 12, `permit ip any any` 2 ; `ADMIN` 2, après la simple invite SSH)

Lignes refusées :

```
aucune
```

### `acl.SW1.expected.txt` (2960)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé avec les commentaires)
- [ ] `show running-config` : `access-list 10 remark Administration depuis le VLAN Serveurs`, `access-list 10 permit 192.168.10.0 0.0.0.255` et `access-class 10 in` sous `line vty 0 15`. OK / KO
- [ ] `show access-lists` : `Standard IP access list 10`, compteur qui augmente après le SSH depuis PC-ADMIN (Packet Tracer peut ne pas compter les correspondances d'`access-class` : noter ce qui s'affiche). OK / KO
- [ ] `show vlan brief` : 10 Serveurs (Fa0/1-10), 20 Eleves (Fa0/11-20), 99 Natif. OK / KO

Lignes refusées :

```
aucune
```

### Tests de bout en bout

- [x] PC-ADMIN et PC-ELEVE obtiennent une adresse en DHCP (192.168.10.11 et suivantes, 192.168.20.11 et suivantes) : le DHCP de PC-ELEVE traverse l'ACL 110 grâce au `permit ip any any` final. **OK** (192.168.10.11 et 192.168.20.11)
- [x] PC-ELEVE : Desktop → Web Browser → `http://192.168.10.200` affiche la page du serveur. **OK**
- [x] PC-ELEVE : Web Browser → `https://192.168.10.200` affiche la page du serveur. **OK**
- [x] Ping PC-ELEVE → PC-ADMIN **échoue** (« Destination host unreachable » renvoyé par 192.168.20.1, ou délai dépassé). **OK** (0/4, « Destination host unreachable » de 192.168.20.1)
- [x] Ping PC-ELEVE → 192.168.10.200 **échoue** aussi (seuls les ports 80 et 443 sont autorisés vers le serveur). **OK** (même message)
- [x] Ping PC-ADMIN → PC-ELEVE **échoue** également : la requête passe, mais la réponse entre par `Gi0/0.20` et tombe sur le `deny ip`. C'est attendu (l'ACL n'est pas « à états »). **OK** (0/4, délai dépassé)
- [ ] SSH depuis PC-ADMIN : `ssh -l admin 192.168.10.1` (R1) puis `ssh -l admin 192.168.10.2` (SW1), mot de passe `Admin2026` : connexion ouverte. OK / KO (invite `Password:` de R1 vue ; SW1 pas essayé ; connexions à ouvrir à la main)
- [ ] SSH depuis PC-ELEVE vers R1 : `ssh -l admin 192.168.20.1` est **refusé** par `access-class ADMIN` (« % Connection refused by remote host », ou délai dépassé). OK / KO
- [ ] SSH depuis PC-ELEVE vers SW1 : `ssh -l admin 192.168.10.2` **échoue** (délai dépassé : le paquet est déjà bloqué par l'ACL 110 sur R1, avant même l'`access-class 10` de SW1). OK / KO
- [ ] Facultatif, pour voir l'`access-class` de SW1 seule à l'œuvre : sur R1, `configure terminal`, `interface GigabitEthernet0/0.20`, `no ip access-group 110 in`, `end` ; refaire `ssh -l admin 192.168.10.2` depuis PC-ELEVE : refusé (« % Connection refused by remote host » ou délai dépassé) ; puis remettre `ip access-group 110 in`. OK / KO

---

## 7. Switch de niveau 3 — `l3.R1.expected.txt`, `l3.DSW1.expected.txt` et `l3.SW1.expected.txt`

But : vérifier un switch de niveau 3 (3560) qui route entre les VLANs 10 et 20 par ses SVI, sert le DHCP, et envoie le reste vers R1 par un port routé ; R1 ne fait plus que le NAT (PAT) vers l'ISP et renvoie les VLANs vers DSW1 par deux routes statiques.

### Topologie

- **R1** : routeur **2911**. **DSW1** : switch **3560-24PS** (dans la liste des switchs de Packet Tracer). **SW1** : switch **2960** (2960-24TT).
- **ISP** : le même routeur **2911** que dans la section 5, configuré à la main avec **la même config** (`Gi0/0` en 203.0.113.1/30, `Loopback0` en 8.8.8.8/32). PC-EXT n'est pas nécessaire ici.
- Câble droit : **R1 Gi0/0 ↔ DSW1 Gi0/1** (réseau 10.0.0.0/30 : R1 = 10.0.0.1, DSW1 = 10.0.0.2 ; port routé côté DSW1).
- Câble croisé (ou automatique) : **R1 Gi0/1 ↔ ISP Gi0/0** (réseau 203.0.113.0/30 : R1 = 203.0.113.2, ISP = 203.0.113.1).
- Câble croisé (ou automatique) : **DSW1 Gi0/2 ↔ SW1 Gi0/1** (trunk, VLAN natif 99, VLANs 10 et 20 autorisés).
- **PC1** sur **SW1 Fa0/1** (VLAN 10, Admin) et **PC2** sur **SW1 Fa0/11** (VLAN 20, Eleves), en **DHCP**.
- SW1 est administré en 192.168.10.2/24 (VLAN 10), passerelle 192.168.10.254 (la SVI 10 de DSW1).

Les passerelles des VLANs sont les SVI de DSW1 (192.168.10.254 et 192.168.20.254), pas R1. L'ISP n'a toujours **aucune route** vers les réseaux privés : un ping vers 8.8.8.8 qui réussit prouve à la fois le routage DSW1 → R1 et le PAT de R1.

### Points à surveiller

- [x] `switchport trunk encapsulation dot1q` sur `Gi0/2` du 3560, **avant** `switchport mode trunk` : acceptée ? Et `switchport mode trunk` est-il accepté ensuite (sans « Command rejected: An interface whose trunk encapsulation is "Auto" can not be configured to "trunk" mode ») ? **OK**
- [x] `ip routing` sur le 3560 : accepté sans message ? **OK**
- [x] `no switchport` sur `Gi0/1` du 3560, puis `ip address 10.0.0.2 255.255.255.252` : acceptés ? (Sans `no switchport`, `ip address` serait refusé.) **OK**
- [x] `ip dhcp excluded-address` et `ip dhcp pool VLAN10` / `VLAN20` (avec `network`, `default-router`, `dns-server`, `domain-name`) sur le 3560 : acceptés ? Le 3560 de Packet Tracer sert-il vraiment le DHCP (voir les tests de bout en bout) ? **OK** (acceptés, et les deux PC reçoivent leur adresse de DSW1)
- [ ] `interface vlan 10` et `interface vlan 20` de DSW1 : une SVI ne passe à `up / up` que si son VLAN existe **et** qu'au moins un port actif le transporte. DSW1 n'a **aucun** port access : ses SVI montent grâce au trunk `Gi0/2` vers SW1. Avant de brancher SW1, `show ip interface brief` sur DSW1 doit montrer `Vlan10` et `Vlan20` en `down / down` (ou `up / down`) ; une fois le trunk établi (voyants verts, compter jusqu'à 30 s de spanning-tree), en `up / up`. OK / KO (état « avant » non vérifié : SW1 était déjà câblé, encore vierge, et le trunk s'est formé tout seul ; `Vlan10` et `Vlan20` sont passés `up / up` dès la fin du collage. Un message passager « %CDP-4-NATIVE_VLAN_MISMATCH » (99 contre 1) et un blocage du VLAN 99 sur `Gi0/2` ont disparu (« Port consistency restored ») une fois SW1 configuré.)
- [x] Sur un vrai 3560-24PS (hors Packet Tracer), `Gi0/1` et `Gi0/2` sont des emplacements SFP : il faut un module SFP cuivre (ou fibre) pour les câbler. Dans Packet Tracer, noter le câble accepté par ces ports. **OK** : Packet Tracer accepte directement un câble cuivre (droit vers R1, croisé vers SW1), sans module à ajouter

### `l3.R1.expected.txt` (2911)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé avec les commentaires)
- [x] `show ip interface brief` : `Gi0/0` (10.0.0.1) et `Gi0/1` (203.0.113.2) en `up / up`. **OK**
- [x] `show ip route` : `C 10.0.0.0/30` sur `Gi0/0`, `C 203.0.113.0/30` sur `Gi0/1` (et les `L` des deux adresses), `S 192.168.10.0/24 [1/0] via 10.0.0.2`, `S 192.168.20.0/24 [1/0] via 10.0.0.2`, `S* 0.0.0.0/0 [1/0] via 203.0.113.1`. **OK**
- [x] `show ip nat statistics` : `Outside interfaces: GigabitEthernet0/1`, `Inside interfaces: GigabitEthernet0/0` ; après les pings vers 8.8.8.8, `show ip nat translations` montre des entrées `icmp 203.0.113.2:<n> 192.168.<10 ou 20>.<x>:<n> 8.8.8.8:<n> 8.8.8.8:<n>`. **OK** (`icmp 203.0.113.2:5 192.168.10.11:5 8.8.8.8:5 8.8.8.8:5`)

Lignes refusées :

```
aucune
```

### `l3.DSW1.expected.txt` (3560-24PS)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé sans les lignes `!`, puis avec au second passage)
- [x] `show vlan brief` : 10 Admin, 20 Eleves et 99 Natif existent **sans aucun port** ; `Fa0/1` à `Fa0/24`, non configurés, restent listés dans le VLAN 1. `Gi0/2` (trunk) et `Gi0/1` (port routé) n'apparaissent pas. **OK**
- [x] `show interfaces trunk` : `Gi0/2` en `trunking`, encapsulation `802.1q`, natif 99, VLANs autorisés 10,20,99. `Gi0/1` n'apparaît **pas**. **OK**
- [x] `show ip interface brief` : `Vlan10` (192.168.10.254), `Vlan20` (192.168.20.254) et `GigabitEthernet0/1` (10.0.0.2) en `up / up`. **OK**
- [x] `show ip route` : `Gateway of last resort is 10.0.0.1 to network 0.0.0.0` ; `C 10.0.0.0/30 is directly connected, GigabitEthernet0/1`, `C 192.168.10.0/24 is directly connected, Vlan10`, `C 192.168.20.0/24 is directly connected, Vlan20` ; `S* 0.0.0.0/0 [1/0] via 10.0.0.1`. Les lignes `L` (10.0.0.2/32, 192.168.10.254/32, 192.168.20.254/32) n'apparaissent qu'avec un IOS 15 : noter si elles sont présentes (l'IOS 12.2 du 3560 de Packet Tracer peut ne pas les afficher). **OK**, et **aucune ligne `L`** dans Packet Tracer (IOS 12.2)
- [x] `show ip dhcp binding` (après les tests de bout en bout) : une entrée pour PC1 (192.168.10.11) et une pour PC2 (192.168.20.11). **OK**

Lignes refusées :

```
aucune
```

### `l3.SW1.expected.txt` (2960)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé avec les commentaires)
- [x] `show vlan brief` : 10 Admin (Fa0/1-10), 20 Eleves (Fa0/11-20), 99 Natif. **OK**
- [x] `show interfaces trunk` : `Gi0/1` en trunking, natif 99, VLANs 10,20,99. **OK**
- [x] `ping 192.168.10.254` depuis SW1 (sa passerelle, la SVI 10 de DSW1) réussit. **OK** (4/5)

Lignes refusées :

```
aucune
```

### Tests de bout en bout

- [x] PC2 (VLAN 20) obtient en DHCP une adresse 192.168.20.11 ou suivante, passerelle 192.168.20.254, DNS 8.8.8.8 (servis par DSW1, sans `ip helper-address` puisque le serveur est sur la SVI du VLAN). **OK** (192.168.20.11)
- [x] PC1 (VLAN 10) obtient de même 192.168.10.11 ou suivante, passerelle 192.168.10.254. **OK** (192.168.10.11, DNS 8.8.8.8)
- [x] Ping PC2 → PC1 réussit (le premier ping peut échouer à cause d'ARP). **OK** (3/4, TTL 127)
- [x] `tracert <adresse de PC1>` sur PC2 : un seul saut intermédiaire, **192.168.20.254** (DSW1), puis PC1. Le trafic entre VLANs ne monte pas jusqu'à R1. **OK**
- [x] Ping PC1 → 8.8.8.8 et PC2 → 8.8.8.8 réussissent (routés par DSW1 vers R1, puis traduits par le PAT de R1). **OK** (PC1 4/4 ; PC2 2/4, TTL 253)
- [x] `tracert 8.8.8.8` sur PC2 : 192.168.20.254 (DSW1), puis 10.0.0.1 (R1), puis 8.8.8.8. **OK**
- [ ] SSH depuis PC1 : `ssh -l admin 192.168.10.254` (DSW1) puis `ssh -l admin 192.168.10.2` (SW1), mot de passe `Admin2026` : connexion ouverte. OK / KO (invite `Password:` vue sur les deux ; connexions à ouvrir à la main)

### Essais complémentaires sur DSW1 (hors config de référence)

À faire en dernier, par la console, **sans sauvegarder** (`reload` sans `write memory` pour revenir à la référence).

**ACL sur une SVI.** En mode `configure terminal` :

```
access-list 110 deny icmp 192.168.20.0 0.0.0.255 192.168.10.0 0.0.0.255
access-list 110 permit ip any any
interface vlan 20
 ip access-group 110 in
 exit
```

- [x] `ip access-group 110 in` sur `interface vlan 20` : acceptée ? **OK**
- [x] Effet en `in` : ping PC2 (VLAN 20) → PC1 (VLAN 10) **bloqué** ; ping PC2 → 8.8.8.8 réussit toujours. Le ping PC1 → PC2 échoue aussi (les réponses de PC2 sont refusées à l'entrée de la SVI 20). **OK** (PC2 → PC1 : 0/4, « Destination host unreachable » renvoyé par 192.168.20.254 ; PC2 → 8.8.8.8 : 4/4 ; PC1 → PC2 : 0/4, délai dépassé)
- [x] Toujours sous `interface vlan 20`, remplacer par `no ip access-group 110 in` puis `ip access-group 110 out` sur `interface vlan 20` : acceptée ? **OK**
- [x] Effet en `out` : ping PC2 → PC1 **réussit** (l'ACL ne voit plus que ce qui sort vers le VLAN 20, dont la source n'est pas 192.168.20.0/24). Puis prouver que `out` filtre : `access-list 111 deny icmp 192.168.10.0 0.0.0.255 192.168.20.0 0.0.0.255`, `access-list 111 permit ip any any`, et sur `interface vlan 20` `no ip access-group 110 out` puis `ip access-group 111 out` : ping PC1 → PC2 bloqué. **OK** (PC2 → PC1 : 4/4 avec 110 en `out` ; avec 111 en `out`, PC1 → PC2 : 0/4, « Destination host unreachable » renvoyé par 192.168.10.254)
- [x] Retirer l'ACL (`no ip access-group 111 out`) : les pings repassent. **OK** (PC1 → PC2 : 4/4)

**Relais DHCP sur une SVI.** Déplacer le pool du VLAN 20 sur R1 (qui a déjà une route vers 192.168.20.0/24) :

```
! sur DSW1
no ip dhcp pool VLAN20
interface vlan 20
 ip helper-address 10.0.0.1
 exit
! sur R1
ip dhcp excluded-address 192.168.20.1 192.168.20.10
ip dhcp excluded-address 192.168.20.254
ip dhcp pool VLAN20
 network 192.168.20.0 255.255.255.0
 default-router 192.168.20.254
 dns-server 8.8.8.8
 exit
```

- [x] `ip helper-address` sur `interface vlan 20` : acceptée ? **OK** (ainsi que `no ip dhcp pool VLAN20` sur DSW1 et le pool sur R1)
- [x] PC2 relance le DHCP (Static puis DHCP) et obtient 192.168.20.11 ou suivante, passerelle 192.168.20.254 ; `show ip dhcp binding` sur **R1** montre l'entrée. **OK** (192.168.20.11, passerelle 192.168.20.254, DNS 8.8.8.8 ; l'entrée est sur R1)

**Route statique sans routage IP.** En dernier :

- [x] `no ip routing`, puis `ip route 192.168.77.0 255.255.255.0 10.0.0.1` sur DSW1 : la commande est-elle acceptée ? Noter le message exact, si elle apparaît dans `show running-config`, et ce que montre `show ip route`. (Koala n'écrit pas les routes quand « ip routing » est décoché.) **ACCEPTÉE**, sans aucun message. `show running-config` garde `ip route 0.0.0.0 0.0.0.0 10.0.0.1` et `ip route 192.168.77.0 255.255.255.0 10.0.0.1`, mais `show ip route` n'affiche plus de table : « Default gateway is not set », puis l'en-tête « Host Gateway Last Use Total Uses Interface » et « ICMP redirect cache is empty ». La route est donc gardée dans la config sans servir : Koala a raison de ne pas l'écrire.

---

## 8. RIPv2 — `rip.R1.expected.txt`, `rip.R2.expected.txt` et `rip.DSW1.expected.txt`

But : vérifier que R1, R2 et DSW1 (3560) s'échangent leurs réseaux en RIPv2, **sans aucune route statique entre sites**, et que R1 diffuse sa route par défaut (R*). Le réseau de classe 172.16.0.0 est **discontigu** : 172.16.30.0/24 est derrière R2, 172.16.10.0/24 et 172.16.20.0/24 sont derrière DSW1, et des liens en 10.0.0.0 les séparent. C'est le cas que `no auto-summary` résout.

### Topologie

- **R1** et **R2** : routeurs **2911**. **DSW1** : switch **3560-24PS**.
- **ISP** : le même routeur **2911** que dans la section 5, configuré à la main avec **la même config** (`Gi0/0` en 203.0.113.1/30, `Loopback0` en 8.8.8.8/32). PC-EXT n'est pas nécessaire ici.
- Câble croisé (ou automatique) : **R1 Gi0/0 ↔ R2 Gi0/0** (réseau 10.0.0.0/30 : R1 = 10.0.0.1, R2 = 10.0.0.2).
- Câble droit : **R1 Gi0/1 ↔ DSW1 Gi0/1** (réseau 10.0.0.4/30 : R1 = 10.0.0.5, DSW1 = 10.0.0.6 ; port routé côté DSW1).
- Câble croisé (ou automatique) : **R1 Gi0/2 ↔ ISP Gi0/0** (réseau 203.0.113.0/30 : R1 = 203.0.113.2, ISP = 203.0.113.1). Attention, c'est `Gi0/2` ici, pas `Gi0/1`.
- **PC1** sur **DSW1 Fa0/1** (VLAN 10, Admin) : adresse fixe 172.16.10.10/24, passerelle 172.16.10.254.
- **PC2** sur **DSW1 Fa0/11** (VLAN 20, Eleves) : adresse fixe 172.16.20.10/24, passerelle 172.16.20.254.
- **PC3** sur **R2 Gi0/1** (câble croisé ou automatique) : adresse fixe 172.16.30.10/24, passerelle 172.16.30.1.

Aucun DHCP dans ce projet. Les SVI de DSW1 montent grâce aux ports access : PC1 et PC2 doivent être branchés. L'ISP n'a toujours **aucune route** vers les réseaux privés et ne parle pas RIP.

Une fois tout branché et les trois configs collées, attendre au moins **une minute** (spanning-tree, mises à jour RIP toutes les 30 s) avant les vérifications.

### Points à surveiller

- [x] `router rip`, `version 2`, `no auto-summary` et `network …` : acceptés sur les 2911 **et** sur le 3560 ? **OK**
- [x] `passive-interface GigabitEthernet0/1` sur R2 : accepté ? **OK**
- [x] `passive-interface Vlan10` et `passive-interface Vlan20` sur le 3560 : acceptés ? Noter la forme dans `show running-config`. **OK** (`show running-config | include passive` : ` passive-interface Vlan10` et ` passive-interface Vlan20`, sous la même forme)
- [x] `default-information originate` sous `router rip` sur R1 : accepté ? **OK**
- [x] À noter : le 3560 de Packet Tracer échange-t-il bien ses routes en RIP sur son port routé `Gi0/1` (routes `R` dans les deux sens, voir ci-dessous) ? **OUI**
- [x] À noter : si une route `R` manque, attendre encore 30 s, puis relever `show ip protocols` et `show ip interface brief` sur l'équipement concerné : aucune route `R` ne manquait au premier relevé, une fois la convergence attendue.

### `rip.R1.expected.txt` (2911)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé avec les commentaires)
- [x] `show ip interface brief` : `Gi0/0` (10.0.0.1), `Gi0/1` (10.0.0.5) et `Gi0/2` (203.0.113.2) en `up / up`. **OK**
- [x] `show ip protocols` : protocole `rip`, version 2 en émission et en réception sur `Gi0/0` et `Gi0/1` mais **pas** sur `Gi0/2` ; un seul réseau, `10.0.0.0` (**pas** `203.0.113.0`) ; aucune interface passive ; sources 10.0.0.2 et 10.0.0.6, distance 120. À noter : libellés exacts, et si le résumé automatique est indiqué comme inactif. **OK**. Libellés : « Routing Protocol is "rip" », « Default version control: send version 2, receive 2 », puis `GigabitEthernet0/1 22` et `GigabitEthernet0/0 22` (colonnes Send et Recv) ; « Automatic network summarization is not in effect » ; « Routing for Networks: 10.0.0.0 » ; « Passive Interface(s): » vide ; « Routing Information Sources: » 10.0.0.6 et 10.0.0.2, distance 120.
- [x] `show ip route rip` : `R` 172.16.30.0/24 `[120/1] via 10.0.0.2` ; `R` 172.16.10.0/24 et 172.16.20.0/24 `[120/1] via 10.0.0.6`. Aucune route 172.16.0.0/16 (le masque /24 peut figurer sur la ligne d'en-tête « is subnetted »). **OK**, relevé avec `show ip route` (en-tête « 172.16.0.0/24 is subnetted, 3 subnets »)
- [x] `show ip route` : `S* 0.0.0.0/0 [1/0] via 203.0.113.1` ; aucune autre route `S`. **OK**
- [x] `show ip nat statistics` : `Outside interfaces: GigabitEthernet0/2`, `Inside interfaces: GigabitEthernet0/0, GigabitEthernet0/1`. **OK**

Lignes refusées :

```
aucune
```

### `rip.R2.expected.txt` (2911)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé avec les commentaires)
- [x] `show ip protocols` : réseaux `10.0.0.0` et `172.16.0.0` ; `GigabitEthernet0/1` en interface passive ; source 10.0.0.1. **OK** (seule `GigabitEthernet0/0` émet)
- [x] `show ip route rip` : `R` 10.0.0.4/30 `[120/1] via 10.0.0.1` ; `R` 172.16.10.0/24 et 172.16.20.0/24 `[120/2] via 10.0.0.1` ; `R* 0.0.0.0/0 [120/1] via 10.0.0.1`. À noter : si R* n'apparaît pas avec `show ip route rip`, la chercher dans `show ip route`. **OK** (R* figure bien dans `show ip route rip`)
- [x] `show ip route` : aucune route `S`, et le réseau 203.0.113.0/30 **n'apparaît pas** (non annoncé par R1). **OK**
- [x] `debug ip rip`, attendre 30 s : les mises à jour partent par `Gi0/0`, **aucune** par `Gi0/1` (passive) ; puis `undebug all`. À noter : le texte exact des messages. **OK**. Messages : « RIP: received v2 update from 10.0.0.1 on GigabitEthernet0/0 » (suivi de 0.0.0.0/0, 10.0.0.4/30 et 172.16.10.0/24, 172.16.20.0/24 avec leurs sauts), « RIP: sending v2 update to 224.0.0.9 via GigabitEthernet0/0 (10.0.0.2) », « RIP: build update entries », « 172.16.30.0/24 via 0.0.0.0, metric 1, tag 0 ». Rien via `Gi0/1`. `undebug all` : « All possible debugging has been turned off ».

Lignes refusées :

```
aucune
```

### `rip.DSW1.expected.txt` (3560-24PS)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé sans les lignes `!`, puis avec au second passage)
- [x] `show vlan brief` : 10 Admin (Fa0/1-10), 20 Eleves (Fa0/11-20) ; `Gi0/1` (port routé) n'apparaît pas. **OK**
- [x] `show ip interface brief` : `Vlan10` (172.16.10.254), `Vlan20` (172.16.20.254) et `GigabitEthernet0/1` (10.0.0.6) en `up / up` (PC1 et PC2 branchés). **OK**
- [x] `show ip protocols` : réseaux `10.0.0.0` et `172.16.0.0` ; `Vlan10` et `Vlan20` en interfaces passives ; source 10.0.0.5. **OK** (seule `GigabitEthernet0/1` émet)
- [x] `show ip route rip` : `R` 10.0.0.0/30 `[120/1] via 10.0.0.5` ; `R` 172.16.30.0/24 `[120/2] via 10.0.0.5` ; `R* 0.0.0.0/0 [120/1] via 10.0.0.5` (même remarque que sur R2 pour R*). **OK**, relevé avec `show ip route` (« Gateway of last resort is 10.0.0.5 », pas de lignes `L` avec l'IOS 12.2)

Lignes refusées :

```
aucune
```

### Tests de bout en bout

- [x] Ping PC1 → PC2 réussit (routé par DSW1 ; le premier ping peut échouer à cause d'ARP). **OK** (3/4, TTL 127)
- [x] Ping PC3 → PC1 (172.16.10.10) et PC3 → PC2 (172.16.20.10) réussissent, sans aucune route statique entre sites. **OK** (4/4 chacun, TTL 125)
- [x] `tracert 172.16.10.10` sur PC3 : 172.16.30.1 (R2), 10.0.0.1 (R1), 10.0.0.6 (DSW1), puis PC1. **OK**
- [x] Les pings de PC1, PC2 et PC3 vers 8.8.8.8 réussissent (route par défaut R* apprise en RIP, puis PAT de R1). **OK** (PC1 3/4, PC2 4/4, PC3 4/4)
- [x] Juste après, `show ip nat translations` sur R1 : des entrées `icmp 203.0.113.2:<n> 172.16.<10, 20 ou 30>.10:<n> 8.8.8.8:<n> 8.8.8.8:<n>`. **OK** (`icmp 203.0.113.2:21 172.16.30.10:21 8.8.8.8:21 8.8.8.8:21`)
- [x] Sur ISP, `ping 172.16.30.10` **échoue** (réseau privé non routé : c'est attendu). **OK** (0/5)

### Essai sans `no auto-summary` (hors config de référence)

À faire en dernier, **sans sauvegarder**. Avec le résumé automatique, R2 et DSW1 annoncent 172.16.0.0/16 au lieu de leurs sous-réseaux quand la mise à jour sort par une interface d'un autre réseau de classe (ici 10.0.0.0). L'essai porte sur **R2 et DSW1** ; ne rien changer dans la configuration de R1.

Les blocs ci-dessous commencent par `enable` : si l'invite est déjà « # », sauter cette ligne ; sinon, taper `enable` seul, répondre au mot de passe (`Classe2026`), puis coller la suite.

1. Sur **R2**, puis sur **DSW1** :

```
enable
configure terminal
router rip
 auto-summary
 end
```

2. Les anciennes routes /24 peuvent rester plusieurs minutes dans la table de R1. Sur **R1**, en mode `enable`, taper `clear ip route *`, puis attendre une minute ; si la commande est refusée ou si des /24 restent, attendre 5 minutes (un réseau qui n'est plus annoncé est supprimé au bout de 240 s par défaut).

3. Sur **R1**, `show ip route rip` :

- [x] Les routes 172.16.10.0/24, 172.16.20.0/24 et 172.16.30.0/24 ont disparu ; à la place, **une seule destination, 172.16.0.0/16, avec deux chemins de même coût** : `R 172.16.0.0/16 [120/1] via 10.0.0.2` et `[120/1] via 10.0.0.6` (un de chaque voisin, dans un ordre quelconque). R1 ne sait plus derrière quel voisin se trouve chaque sous-réseau. **OK**
- [x] À noter : `clear ip route *` est-il accepté sur R1, et combien de temps faut-il pour que les /24 disparaissent ? : accepté ; une minute après, les /24 avaient disparu de R1.
- [x] À noter : sur R2 et sur DSW1, que montre `show ip route` pour 172.16.0.0 (une route /16 apprise de R1 ? d'anciennes /24 encore présentes ?) ? : les deux. R2 a `R 172.16.0.0/16 [120/2] via 10.0.0.1` (apprise de R1) **et** encore les anciennes `R 172.16.10.0/24` et `172.16.20.0/24 [120/2] via 10.0.0.1`. DSW1 a `R 172.16.0.0/16 [120/2] via 10.0.0.5` et encore l'ancienne `R 172.16.30.0/24`. Ces anciennes routes avaient près de 2 minutes : `clear ip route *` n'avait été lancé que sur R1.
- [x] À noter : résultat des pings PC3 → PC1, PC3 → PC2 et PC1 → 8.8.8.8, à lancer deux fois chacun (réussis, intermittents ou en échec : R1 peut envoyer le trafic, retours de 8.8.8.8 compris, vers le mauvais voisin, selon sa façon de répartir entre les deux chemins). : tous réussis, 4/4 à chaque fois. Mais pour PC1 → 8.8.8.8, le TTL tombe de 253 à **251** (sauf la toute première réponse). Les réponses font donc deux sauts de plus : R1 les envoie d'abord vers R2, qui les renvoie à R1. Les pings PC3 → PC1 et PC3 → PC2 gardent leur TTL de 125.

4. **Retour à la référence.** Sur **R2**, puis sur **DSW1** :

```
enable
configure terminal
router rip
 no auto-summary
 end
```

Puis `clear ip route *` sur R1, R2 et DSW1 et attendre une minute (commande refusée : attendre 5 minutes, le temps que la /16 expire).

- [x] `show ip route rip` sur R1 : les trois /24 sont revenues (172.16.30.0 via 10.0.0.2, 172.16.10.0 et 172.16.20.0 via 10.0.0.6), la 172.16.0.0/16 a disparu. **OK** (une minute après `clear ip route *` sur les trois équipements)
- [x] Ping PC3 → PC1 réussit de nouveau. **OK** (4/4)

Si la table reste incohérente : `reload` de R1, R2 et DSW1, **sans sauvegarder** (la configuration de référence est déjà dans la startup-config grâce au `write memory` de la fin du collage) : si l'IOS demande « System configuration has been modified. Save? [yes/no] », répondre **no**. Attendre ensuite une minute.

---

## 9. Commandes ajoutées par la relecture complète (lots A et B)

But : essayer à la main, sur un **2960** et sur un **3560-24PS** neufs, les commandes que Koala écrit désormais et qu'aucune config de référence ne contient encore. Mode opératoire : `enable`, `configure terminal`, coller le bloc, puis `end` et les `show` indiqués. Sur le 3560, si Gi0/1 est déjà routé (essai de description), utiliser d'autres ports, par exemple Gi0/2 et Fa0/21 à Fa0/23. Packet Tracer ne gère pas `show running-config interface …` : voir les VLANs autorisés avec `show interfaces <port> switchport` (ligne « Trunking VLANs Enabled »).

### Port parqué puis réaffecté (`no shutdown`)

```
interface FastEthernet0/24
 switchport mode access
 switchport access vlan 999
 shutdown
 exit
interface FastEthernet0/24
 switchport mode access
 switchport access vlan 10
 no shutdown
 exit
```

- [x] Aucune ligne refusée ; `show interfaces status` : Fa0/24 n'est plus `disabled` (`connected` si un PC est branché, sinon `notconnect`). **3560 OK — 2960 OK** (Fa0/24 `notconnect`, VLAN 10, sur les deux)

### VLANs autorisés en plages, puis `add`

Créer d'abord les VLANs : `vlan 10`, `vlan 11`, `vlan 12`, `vlan 20`, `vlan 30` (chacun suivi de `exit`). Sur le 3560, ajouter `switchport trunk encapsulation dot1q` juste avant `switchport mode trunk`.

```
interface GigabitEthernet0/1
 switchport mode trunk
 switchport trunk allowed vlan 10-12,20
 switchport trunk allowed vlan add 30
 no shutdown
 exit
```

- [x] Aucune ligne refusée. **2960 OK — 3560 OK**
- [x] `show interfaces GigabitEthernet0/1 switchport` (`show interfaces trunk` reste vide sans câble) : « Trunking VLANs Enabled: 10-12,20,30 ». **2960 OK — 3560 OK** (sur le 3560, essai fait sur Gi0/2, Gi0/1 étant déjà routé)

### Trunk sans VLAN utilisable (`allowed vlan none`)

```
interface GigabitEthernet0/2
 switchport mode trunk
 switchport trunk allowed vlan none
 no shutdown
 exit
```

- [x] Aucune ligne refusée. **2960 OK — 3560 OK**
- [x] *(3560 seulement)* `show interfaces GigabitEthernet0/2 switchport` : « Trunking VLANs Enabled: » vide. **3560 OK** (essai fait sur Fa0/23) ; 2960 : accepté, affichage pas vérifié

### ACL au type illisible, fermée par un refus de tout

Sur un 2960, puis sur un 2911 :

```
no access-list 10
access-list 10 deny any
line vty 0 15
 access-class 10 in
 exit
```

(Sur le 2911, `line vty 0 4` à la place de `line vty 0 15`.)

- [x] Aucune ligne refusée ; `show access-lists` : `10` avec `deny any`. **2911 OK — 2960 OK**

Sur le 2911 seulement : `no access-list 110`, puis `access-list 110 deny ip any any`.

- [x] Aucune ligne refusée ; `show access-lists` : `110` avec `deny ip any any`. **OK**

### Bannière et description de 200 caractères

Koala coupe la bannière et les descriptions à 200 caractères. Le texte ci-dessous en compte exactement 200 (`0123456789` vingt fois), sur une seule ligne.

Sur le 2960 et sur le 3560 :

```
banner motd #01234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789#
```

- [x] Aucune ligne refusée. **2960 OK — 3560 OK**
- [x] `show banner motd` (ou `show running-config | include banner`) : les 200 caractères, sans coupure. **2960 OK — 3560 OK**. `show banner motd` n'existe pas dans Packet Tracer. Vérifié autrement : `show running-config | include` suivi des 200 caractères affiche la ligne `banner motd`, et le même filtre avec un 201e caractère n'affiche rien.

Sur le 3560 (port routé) puis sur un 2911 :

```
interface GigabitEthernet0/1
 description 01234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789
 exit
```

(Sur le 3560, ajouter `no switchport` juste après `interface GigabitEthernet0/1`. Sur le 2911, `interface GigabitEthernet0/0`.)

- [x] Aucune ligne refusée. **3560 OK — 2911 OK**
- [x] `show interfaces description` (ou `show running-config | include description`) : la description entière. Si l'IOS la coupe, noter la longueur gardée. **3560 OK — 2911 OK**. `show interfaces description` n'existe pas dans Packet Tracer. Vérifié autrement : `show running-config | include` suivi des 200 caractères affiche la ligne ` description`.

### Deux VLANs natifs absents du plan (`NATIF98`, `NATIF99`)

Deux trunks dont les VLANs natifs, 98 et 99, ne sont pas au plan : Koala les crée avec des noms distincts. Sur le 2960 et sur le 3560 (sur le 3560, ajouter `switchport trunk encapsulation dot1q` juste avant `switchport mode trunk`) :

```
vlan 98
 name NATIF98
 exit
vlan 99
 name NATIF99
 exit
interface GigabitEthernet0/1
 switchport mode trunk
 switchport trunk native vlan 98
 switchport trunk allowed vlan 98
 no shutdown
 exit
interface GigabitEthernet0/2
 switchport mode trunk
 switchport trunk native vlan 99
 switchport trunk allowed vlan 99
 no shutdown
 exit
```

- [x] Aucune ligne refusée ; `show vlan brief` : `98 NATIF98` et `99 NATIF99`, sans message de nom en double. **3560 OK** (essai fait sur Fa0/21 et Fa0/22) — **2960 OK**

### ACL nommée au type illisible, fermée par un refus de tout

Une ACL nommée dont le type est illisible est écrite comme une ACL standard nommée qui refuse tout. Sur un 2960, puis sur un 2911 :

```
no ip access-list standard FILTRE
ip access-list standard FILTRE
 deny any
 exit
line vty 0 15
 access-class FILTRE in
 exit
```

(Sur le 2911, `line vty 0 4` à la place de `line vty 0 15`. Sur un équipement neuf, `no ip access-list standard FILTRE` peut ne rien afficher ou signaler que l'ACL n'existe pas : ce n'est pas un refus.)

- [x] Aucune ligne refusée. **2960 OK — 2911 OK**
- [x] `show access-lists` : `Standard IP access list FILTRE` avec `deny any`. **2911 OK — 2960 OK**
- [x] `show running-config | section line vty` : `access-class FILTRE in`. **2960 OK — 2911 OK** (sur le 2960, la commande est affichée sous `line vty 0 4` et sous `line vty 5 15`)

### Exclusions DHCP d'un petit réseau

Coller [`docs/exemples/R1.txt`](../../docs/exemples/R1.txt) sur un 2911 neuf et [`docs/exemples/SW1.txt`](../../docs/exemples/SW1.txt) sur un 2960 neuf, reliés R1 Gi0/0 ↔ SW1 Gi0/1 (TP du lycée).

- [x] `ip dhcp excluded-address 172.16.0.193 172.16.0.199` et `ip dhcp excluded-address 172.16.0.222` acceptées. **OK**
- [x] Un PC du VLAN 10 Admin (derrière SW1, ports Fa0/1-4) reçoit une adresse entre 172.16.0.200 et 172.16.0.221, passerelle 172.16.0.222. **OK** (172.16.0.200)

Lignes refusées :

```
aucune
```

---

## 10. Projet `sans-mots-de-passe` — `sans-mots-de-passe.SW1.expected.txt` et `sans-mots-de-passe.R1.expected.txt`

But : vérifier une maquette dont les mots de passe sont désactivés. Aucune ligne `enable secret`, `password` ni `service password-encryption` n'est écrite. Le switch n'a pas SSH ; le routeur garde SSH, avec son seul compte local.

### Topologie

- **R1** : routeur **1941**. **SW1** : switch **2960** (2960-24TT).
- Câble droit : **R1 Gi0/0 ↔ SW1 Gi0/1** (trunk, VLAN natif 1).
- **PC1** sur **SW1 Fa0/1** (VLAN 10, Postes), en **DHCP**.
- SW1 est administré en 192.168.10.2/24, passerelle 192.168.10.1.

Mots de passe : aucun, sauf le compte SSH de R1 (`admin` / `Admin2026`).

### Points à surveiller

- [ ] Sur les équipements neufs, `enable` passe en mode privilégié sans demander de mot de passe, et le collage va jusqu'au bout. OK / KO
- [ ] Après le collage : `exit`, puis Entrée sur la console. L'invite `SW1>` (puis `R1>`) revient **sans** demander de mot de passe : la console n'a pas de `login`. OK / KO

### `sans-mots-de-passe.SW1.expected.txt` (2960)

- [ ] Config collée sans erreur. OK / KO
- [ ] `show running-config` : ni `enable secret`, ni `service password-encryption`, ni `password` ; `line console 0` ne contient que `logging synchronous` ; `line vty 0 15` n'a ni `password` ni `transport input`. OK / KO
- [ ] `show vlan brief` : 10 Postes (Fa0/1-10). OK / KO

Lignes refusées :

```
```

### `sans-mots-de-passe.R1.expected.txt` (1941)

- [ ] Config collée sans erreur ; `crypto key generate rsa general-keys modulus 2048` ne pose aucune question. OK / KO
- [ ] `show running-config` : ni `enable secret` ni `service password-encryption` ; `username admin secret …` et `ip ssh version 2` présents ; `login local` et `transport input ssh` sous `line vty 0 4`. OK / KO
- [ ] `show ip ssh` : « SSH Enabled - version 2.0 ». OK / KO

Lignes refusées :

```
```

### Tests de bout en bout

- [ ] PC1 obtient une adresse en DHCP (192.168.10.11 et suivantes, passerelle 192.168.10.1). OK / KO
- [ ] Ping PC1 → 192.168.10.1 (R1) et → 192.168.10.2 (SW1). OK / KO
- [ ] Depuis PC1 : `telnet 192.168.10.2` (SW1) est **refusé** : « Password required, but none set », puis la connexion se ferme. OK / KO
- [ ] Depuis PC1 : `ssh -l admin 192.168.10.1`, mot de passe `Admin2026` : la session s'ouvre, mais `enable` y est **refusé** (« % No password set »). OK / KO

---

## 11. Projet `options` — `options.R1.expected.txt`, `options.R2.expected.txt` et `options.SW1.expected.txt`

But : essayer les options qu'aucune autre référence n'utilise : un routeur **4321**, le chiffrement des mots de passe désactivé (`encryptPasswords: false`), une clé RSA de **1024** bits, un **NAT statique sans PAT**, une ACL étendue avec des règles `icmp` et `udp` appliquée **en sortie**, un **relais DHCP** (`ip helper-address`) vers un autre routeur, et un **3560 sans `ip routing`**.

### Topologie

- **R1** : routeur **2911**. **R2** : routeur **4321** (ISR4321). **SW1** : switch **3560-24PS**.
- Câble droit : **R1 Gi0/0 ↔ SW1 Gi0/1** (trunk, VLAN natif 1).
- Câble droit : **R1 Gi0/1 ↔ R2 Gi0/0/0** (10.0.0.0/30). R2 est le serveur DHCP des deux VLAN, joint par le relais de R1.
- **FAI** : routeur 2911 ou 1941 relié à **R1 Gi0/2**, à configurer à la main : `interface GigabitEthernet0/0`, `ip address 203.0.113.1 255.255.255.248`, `no shutdown`.
- **SRV** (Server-PT) sur **SW1 Fa0/10** (VLAN 10, Serveurs) : adresse fixe 192.168.10.200/24, passerelle 192.168.10.1.
- **PC1** sur **SW1 Fa0/1** (VLAN 10) et **PC2** sur **SW1 Fa0/11** (VLAN 20, Postes), en **DHCP**.
- SW1 est administré en 192.168.10.2/24, passerelle 192.168.10.1 (il ne route pas).

NAT statique : 192.168.10.200 (SRV) ↔ 203.0.113.3, sans `overload`. ACL 120, en sortie sur `Gi0/0.20` (trafic qui va vers les postes) : ICMP autorisé depuis 192.168.10.0/24, tout autre ICMP refusé, TFTP (UDP 69) refusé, le reste autorisé.

### Points à surveiller

- [ ] **4321** neuf : après la question de configuration initiale, les interfaces s'appellent bien `GigabitEthernet0/0/0` et `GigabitEthernet0/0/1` ; `interface GigabitEthernet0/0/0` est accepté. OK / KO
- [ ] R2 : `crypto key generate rsa general-keys modulus 1024` ne pose aucune question, et `show ip ssh` indique « SSH Enabled - version 2.0 » (1024 bits suffisent pour SSH 2). OK / KO
- [ ] R2 : sans `service password-encryption`, `show running-config` montre `password Console2026` **en clair** sous `line console 0` (c'est attendu). OK / KO
- [ ] R1 : `ip nat inside source static 192.168.10.200 203.0.113.3` (sans PAT, sans liste d'accès) est accepté. OK / KO
- [ ] R1 : `access-list 120 permit icmp …`, `access-list 120 deny udp any 192.168.20.0 0.0.0.255 eq 69` (Packet Tracer peut l'afficher `eq tftp`) et `ip access-group 120 out` sur une sous-interface sont acceptés. OK / KO
- [ ] SW1 (3560) : aucune ligne `ip routing` ; `ip default-gateway 192.168.10.1` est accepté. OK / KO

### `options.R1.expected.txt` (2911)

- [ ] Config collée sans erreur. OK / KO
- [ ] `show ip interface GigabitEthernet0/0.20` : « Outgoing access list is 120 » et « Inbound access list is not set ». OK / KO
- [ ] `show ip interface GigabitEthernet0/0.10` : « Helper address is 10.0.0.2 ». OK / KO
- [ ] `show ip nat translations` : une ligne statique `--- 203.0.113.3 192.168.10.200 --- ---`. OK / KO
- [ ] `show access-lists` : `Extended IP access list 120` avec ses 4 règles. OK / KO

Lignes refusées :

```
```

### `options.R2.expected.txt` (4321)

- [ ] Config collée sans erreur. OK / KO
- [ ] `show running-config` : ni `service password-encryption`, ni `ip nat` ; deux pools `VLAN10` et `VLAN20`, et `ip route 0.0.0.0 0.0.0.0 10.0.0.1`. OK / KO
- [ ] `show ip dhcp pool` : les pools `VLAN10` et `VLAN20`. OK / KO

Lignes refusées :

```
```

### `options.SW1.expected.txt` (3560-24PS)

- [ ] Config collée sans erreur. OK / KO
- [ ] `show ip route` : « Default gateway is 192.168.10.1 » (le routage IP n'est pas actif). OK / KO
- [ ] `show interfaces trunk` : Gi0/1 en trunk 802.1q, VLANs autorisés 1,10,20. OK / KO
- [ ] `show vlan brief` : 10 Serveurs (Fa0/1-10), 20 Postes (Fa0/11-20). OK / KO

Lignes refusées :

```
```

### Tests de bout en bout

- [ ] PC1 et PC2 obtiennent une adresse en DHCP **par le relais** (192.168.10.11 et 192.168.20.11, passerelle .1, DNS 8.8.8.8). Sur R2, `show ip dhcp binding` liste les deux baux. OK / KO
- [ ] Ping PC1 → PC2 **réussit** : l'ICMP venant de 192.168.10.0/24 est autorisé par l'ACL 120. OK / KO
- [ ] Sur R2, `ping 192.168.20.11` (PC2) **échoue**, alors que `ping 192.168.10.11` (PC1) réussit : l'ICMP venant de 10.0.0.2 tombe sur le `deny icmp` de l'ACL 120. OK / KO
- [ ] Depuis FAI : `ping 203.0.113.3` **réussit** (NAT statique vers SRV) ; `show ip nat translations` sur R1 montre alors aussi une entrée `icmp`. OK / KO
- [ ] Depuis PC1 : `ssh -l admin 10.0.0.2` (R2), mot de passe `Admin2026` : la session s'ouvre ; `enable` demande le mot de passe `Classe2026`. OK / KO
- [ ] Facultatif : le compteur de la ligne `deny udp … eq 69` de `show access-lists` reste à 0 (un PC de Packet Tracer n'a pas de client TFTP). OK / KO

---

## Bilan

Dans tout le tableau, « bout en bout » ne comprend pas les connexions SSH et Telnet avec mot de passe : seule l'invite `Password:` a été vue.

| Fichier | OK / KO | Lignes refusées |
|---|---|---|
| `roas.R1.expected.txt` | OK (PT 9.0.1) : collage et bout en bout | aucune |
| `roas.SW1.expected.txt` | OK (PT 9.0.1) : collage et bout en bout | aucune |
| `switch-seul.SW1.expected.txt` | OK (PT 9.0.1) : collage et bout en bout, sauf l'isolation PC1 / PC2 | aucune |
| `routeur-routes.R1.expected.txt` | OK (PT 9.0.1) : collage et bout en bout | aucune |
| `routeur-routes.R2.expected.txt` | OK (PT 9.0.1) : collage et bout en bout | aucune |
| `switch-trunk-defaut.SW1.expected.txt` | OK (PT 9.0.1) : collage et bout en bout | aucune |
| `nat.R1.expected.txt` | OK (PT 9.0.1) : collage et bout en bout, sauf le ping PC1 → 8.8.8.8 | aucune |
| `nat.SW1.expected.txt` | OK (PT 9.0.1) : collage et bout en bout ; `show` non lancés | aucune |
| `acl.R1.expected.txt` | OK (PT 9.0.1) : collage et bout en bout, sauf le SSH refusé depuis PC-ELEVE | aucune |
| `acl.SW1.expected.txt` | OK (PT 9.0.1) : collage et bout en bout, sauf le SSH refusé depuis PC-ELEVE ; `show` non lancés | aucune |
| `l3.R1.expected.txt` | OK (PT 9.0.1) : collage, `show` et bout en bout | aucune |
| `l3.DSW1.expected.txt` | OK (PT 9.0.1) : collage, `show`, bout en bout et essais, sauf l'état des SVI avant le branchement de SW1 | aucune |
| `l3.SW1.expected.txt` | OK (PT 9.0.1) : collage, `show` et bout en bout | aucune |
| `rip.R1.expected.txt` | OK (PT 9.0.1) : collage, `show`, bout en bout ; table observée pendant l'essai `auto-summary` | aucune |
| `rip.R2.expected.txt` | OK (PT 9.0.1) : collage, `show`, `debug`, bout en bout et essai `auto-summary` | aucune |
| `rip.DSW1.expected.txt` | OK (PT 9.0.1) : collage, `show`, bout en bout et essai `auto-summary` | aucune |
| Section 9 (essais à la main) | OK (PT 9.0.1) : lignes acceptées et affichages vérifiés, sauf le trunk `none` sur le 2960 (ligne acceptée, affichage non relevé) | aucune |
| `sans-mots-de-passe.SW1.expected.txt` | à faire | à relever |
| `sans-mots-de-passe.R1.expected.txt` | à faire | à relever |
| `options.R1.expected.txt` | à faire | à relever |
| `options.R2.expected.txt` | à faire | à relever |
| `options.SW1.expected.txt` | à faire | à relever |

## 3650-24PS et 4331 : essais du 22/12/2026 (Packet Tracer 9.0.1)

Commandes tapées une par une, avant le code de la 2.1 :

- **4331** : ports Gi0/0/0, Gi0/0/1 et Gi0/0/2 ; `line vty 0 4` acceptée.
- **3650-24PS** : ports Gi1/0/1 à 24 et Gi1/1/1 à 4 ; `switchport trunk encapsulation dot1q` **refusée** (« Invalid input ») ; `switchport mode trunk`, `no switchport`, `ip routing` et `line vty 0 15` acceptées.
- **3650-24PS** : arrive éteint tant qu'AC-POWER-SUPPLY n'est pas ajouté. Un câble cuivre ne propose que Gi1/0/1 à 24 : Gi1/1/1 à 4 sont des emplacements SFP vides.

**Reste à faire** : coller `materiel-recent.R1`, `materiel-recent.DSW1` et `materiel-recent.SW1` en entier, puis ajouter leurs empreintes ; insérer un module GLC-T dans le 3650 (essai du 22/12 non concluant) ; essayer sur un IOS réel.
