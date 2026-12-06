# Vérification des configs de référence dans Packet Tracer

À faire dans **la plus ancienne version de Packet Tracer utilisée à l'école (8.6 à 8.9)**.
Les configs à coller sont les fichiers `*.expected.txt` de ce dossier (générés à partir des `*.project.json`).

- Version de Packet Tracer : 9.0.1 (plus récente que la fourchette visée : à refaire en 8.x si l'école l'utilise encore)
- Date : 06/12/2026
- Testeur : l'utilisateur (`roas.R1`), puis Claude à la souris dans Packet Tracer (le reste)

### Résultat du passage du 06/12/2026 (Packet Tracer 9.0.1)

**Aucune ligne refusée.** Configs collées sur des équipements neufs : `roas.R1` (2911), `roas.SW1` (2960), `switch-trunk-defaut.SW1` (2960), `nat.R1` (2911), `acl.R1` (2911), `l3.DSW1` (3560-24PS), `rip.DSW1` (3560-24PS), puis tous les essais de la section 9 sur un 2960, un 3560 et un 2911, et le TP du lycée (`docs/exemples/R1.txt` et `SW1.txt`) câblé avec un PC. `roas.R1` a été collé avec ses commentaires, les autres sans les lignes `!`.

Bout en bout (TP du lycée) : le PC du VLAN 10 reçoit 172.16.0.200 / 255.255.255.224, passerelle 172.16.0.222, DNS 8.8.8.8 ; ping vers 172.16.0.222 (4/4) et vers SW1 172.16.0.193 (3/4, le premier perdu, sans doute à cause d'ARP). La connexion SSH avec mot de passe n'a pas été ouverte : reste à faire à la main.

Pas encore faits : les configs `switch-seul`, `routeur-routes`, `nat.SW1`, `acl.SW1`, `l3.R1`, `l3.SW1`, `rip.R1`, `rip.R2`, les tests de bout en bout des sections 1 à 8, les commandes `show` et les « Points à surveiller » des configs déjà collées, ainsi que `show ip ssh`, `show banner motd`, `show interfaces description`, et, sur le 2960, `show access-lists`, `show interfaces status`, `show vlan brief` et l'affichage du trunk `none`, ainsi que `show running-config | section line vty`.

Constats :

- Le **3560** pose lui aussi la question « initial configuration dialog » (étape 2 corrigée).
- Packet Tracer retire les accents des lignes de commentaire `!` à l'affichage ; sans conséquence.
- « SSH 1.99 has been enabled » s'affiche après la génération de la clé, avant `ip ssh version 2` : normal.
- Les messages « changed state to down » sans câble branché sont normaux.
- Packet Tracer ne connaît pas `show running-config interface …` ni `terminal length 0`. Pour voir les VLANs autorisés d'un trunk, utiliser `show interfaces GigabitEthernet0/1 switchport` (ligne « Trunking VLANs Enabled ») : `show interfaces trunk` n'affiche rien tant que le trunk n'est pas relié à un autre équipement.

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
- [x] `line vty 0 15` sur le 2960 et le 3560, et `line vty 0 4` sur les routeurs 1941 et 2911 : acceptés ? **OK** (2960, 3560, 2911 ; 1941 pas testé)
- [x] `encapsulation dot1Q 99 native` sur la sous-interface `GigabitEthernet0/0.99` du 2911 : acceptée ? **OK**
- [x] `domain-name lab.local` dans les pools DHCP du 2911 : accepté ? **OK**
- [x] Trunk avec le VLAN natif par défaut (projet `switch-trunk-defaut`) : `switchport trunk native vlan 1` et `switchport trunk allowed vlan 1,10,20` acceptés, **aucun** bloc `vlan 1` dans la config, et pas de message « Default VLAN 1 may not have its name changed ». **OK**
- [x] Les lignes de commentaire `!` (dont celles avec accents) : ignorées sans erreur, y compris celles collées après `end` (en mode exec, avant `write memory`) ? **OK** pour `roas.R1` collé avec ses commentaires (les autres ont été collés sans les lignes `!`)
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
- [ ] `show ip dhcp binding` (après le test DHCP des PC) : une adresse par PC. OK / KO

Lignes refusées :

```
aucune
```

### `roas.SW1.expected.txt` (2960)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé sans les lignes `!`)
- [ ] `show running-config` : trunk `Gi0/1` avec natif 99 et `allowed vlan 10,20,99`, `interface vlan 10`, `line vty 0 15`. OK / KO
- [ ] `show vlan brief` : VLAN 10 Eleves (Fa0/1-10), 20 Profs (Fa0/11-20), 99 Natif. OK / KO
- [ ] `show ip interface brief` : `Vlan10` 192.168.1.2 en `up / up`. OK / KO
- [ ] `show interfaces trunk` : `Gi0/1` en trunking, natif 99, VLANs 10,20,99. OK / KO

Lignes refusées :

```
aucune
```

### Tests de bout en bout

- [ ] PC1 obtient une adresse en DHCP dans 192.168.1.11 à 192.168.1.126, passerelle 192.168.1.1. OK / KO
- [ ] PC2 obtient une adresse en DHCP dans 192.168.1.139 à 192.168.1.190, passerelle 192.168.1.129. OK / KO
- [ ] Ping inter-VLAN : PC1 → PC2 réussit (le premier ping peut échouer à cause d'ARP). OK / KO
- [ ] SSH depuis PC1 vers R1 : `ssh -l admin 192.168.1.1`, mot de passe `Admin2026`. OK / KO
- [ ] SSH depuis PC2 vers SW1 : `ssh -l admin 192.168.1.2`, mot de passe `Admin2026`. OK / KO
- [ ] Telnet refusé : `telnet 192.168.1.1` depuis PC1 est rejeté. OK / KO

---

## 2. Projet `switch-seul` — `switch-seul.SW1.expected.txt`

### Topologie

- **SW1** : switch **2960** (2960-24TT), seul.
- **PC1** sur **Fa0/1** (VLAN 10), **PC2** sur **Fa0/11** (VLAN 20), en adresses fixes (ex. 192.168.10.10/24 et 192.168.20.10/24).
- **PC-Admin** sur **Fa0/24** (VLAN 99), adresse fixe 192.168.99.10/24, passerelle 192.168.99.1. Il faut un port actif dans le VLAN 99 pour que `Vlan99` passe `up`.
- Ports inutilisés Fa0/21-23 et Gi0/1-2 : parqués dans le VLAN 999 et éteints.

### `switch-seul.SW1.expected.txt` (2960)

- [ ] Config collée sans erreur. OK / KO
- [ ] `show running-config` : VLANs 10, 20, 99 et 999, ports parqués en `shutdown`, `interface vlan 99`, `line vty 0 15` avec `password` + `login`. OK / KO
- [ ] `show vlan brief` : 10 Eleves (Fa0/1-10), 20 Profs (Fa0/11-20), 99 Admin (Fa0/24), 999 Parking (Fa0/21-23, Gi0/1-2). OK / KO
- [ ] `show ip interface brief` : `Vlan99` 192.168.99.2 en `up / up` ; Fa0/21-23 et Gi0/1-2 en `administratively down`. OK / KO
- [ ] Ping PC-Admin → 192.168.99.2 réussit. OK / KO
- [ ] Telnet PC-Admin → 192.168.99.2 : demande le mot de passe `Distant2026`, puis `enable` demande `Classe2026`. OK / KO
- [ ] Isolation : PC1 ne peut pas pinguer PC2 (pas de routeur dans ce projet : c'est attendu). OK / KO

Pas de DHCP ni de SSH dans ce projet.

Lignes refusées :

```
(aucune / copier ici les lignes et le message exact)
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

- [ ] Config collée sans erreur. OK / KO
- [ ] `show running-config` : `Gi0/0` et `Gi0/1` adressées, `ip route 192.168.20.0 255.255.255.0 10.0.0.2`. OK / KO
- [ ] `show ip interface brief` : `Gi0/0` et `Gi0/1` en `up / up`. OK / KO
- [ ] `show ip route` : une route `S` vers 192.168.20.0/24. OK / KO

Lignes refusées :

```
(aucune / copier ici les lignes et le message exact)
```

### `routeur-routes.R2.expected.txt` (1941)

- [ ] Config collée sans erreur. OK / KO
- [ ] `show running-config` : `ip route 192.168.10.0 255.255.255.0 10.0.0.1` et `ip route 0.0.0.0 0.0.0.0 10.0.0.1`. OK / KO
- [ ] `show ip interface brief` : `Gi0/0` et `Gi0/1` en `up / up`. OK / KO
- [ ] `show ip route` : une route `S` vers 192.168.10.0/24 et une route `S*` 0.0.0.0/0 (« Gateway of last resort is 10.0.0.1 »). OK / KO

Lignes refusées :

```
(aucune / copier ici les lignes et le message exact)
```

### Tests de bout en bout

- [ ] Ping PC1 → PC2 réussit. OK / KO
- [ ] Telnet PC1 → 192.168.10.1 : demande `Distant2026`. OK / KO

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

- [x] Config collée sans erreur (en particulier aucune erreur sur le VLAN 1). **OK** (PT 9.0.1, collé sans les lignes `!`)
- [ ] `show running-config` : trunk `Gi0/1` avec `switchport trunk native vlan 1` (ou natif non affiché, car c'est la valeur par défaut) et `allowed vlan 1,10,20` ; aucune section `vlan 1`. OK / KO
- [ ] `show vlan brief` : VLAN 1 toujours nommé `default`, 10 Eleves (Fa0/1-10), 20 Profs (Fa0/11-20), 999 Parking (Fa0/21-24, Gi0/2). OK / KO
- [ ] `show interfaces trunk` : `Gi0/1` en trunking, natif 1, VLANs autorisés 1,10,20. OK / KO
- [ ] `show ip interface brief` : `Vlan10` 192.168.10.2 en `up / up` ; Fa0/21-24 et Gi0/2 en `administratively down`. OK / KO
- [ ] Ping PC1 → 192.168.10.2 réussit. OK / KO
- [ ] Telnet PC1 → 192.168.10.2 : demande `Distant2026`. OK / KO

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

- [ ] `no access-list 1` sur un routeur neuf (l'ACL n'existe pas encore) : acceptée sans message ? OK / KO
- [ ] `ip nat inside` sur les sous-interfaces `Gi0/0.10` et `Gi0/0.20` : accepté ? OK / KO
- [ ] `ip nat inside source static tcp 192.168.10.200 80 203.0.113.2 80` alors que 203.0.113.2 est l'adresse de `Gi0/1`, qui porte aussi le PAT : acceptée, sans message d'avertissement ? OK / KO

### `nat.R1.expected.txt` (2911)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé sans les lignes `!`)
- [ ] `show running-config` : `ip nat outside` sur `Gi0/1`, `ip nat inside` sur `Gi0/0.10` et `Gi0/0.20` (pas sur `Gi0/0.99`), `access-list 1` avec deux lignes `permit`, `ip nat inside source list 1 interface GigabitEthernet0/1 overload`, `ip nat inside source static tcp 192.168.10.200 80 203.0.113.2 80`, `ip route 0.0.0.0 0.0.0.0 203.0.113.1`. OK / KO
- [ ] `show ip interface brief` : `Gi0/1` (203.0.113.2), `Gi0/0.10` et `Gi0/0.20` en `up / up`. OK / KO
- [ ] `show ip nat translations` **avant** tout trafic : seule l'entrée statique `tcp 203.0.113.2:80 192.168.10.200:80` apparaît. OK / KO
- [ ] `show ip nat translations` **après** le ping de PC1 vers 8.8.8.8 : une entrée `icmp 203.0.113.2:<n> 192.168.10.<x>:<n> 8.8.8.8:<n> 8.8.8.8:<n>`. OK / KO
- [ ] `show ip nat statistics` : `Outside interfaces: GigabitEthernet0/1`, `Inside interfaces: GigabitEthernet0/0.10, GigabitEthernet0/0.20`, compteur `Hits` qui augmente après les pings. OK / KO

Lignes refusées :

```
aucune
```

### `nat.SW1.expected.txt` (2960)

- [ ] Config collée sans erreur. OK / KO
- [ ] `show vlan brief` : 10 Serveurs (Fa0/1-10), 20 Postes (Fa0/11-20), 99 Natif. OK / KO
- [ ] `show interfaces trunk` : `Gi0/1` en trunking, natif 99, VLANs 10,20,99. OK / KO

Lignes refusées :

```
(aucune / copier ici les lignes et le message exact)
```

### Tests de bout en bout

- [ ] PC1 et PC2 obtiennent une adresse en DHCP (192.168.10.11 et suivantes, 192.168.20.11 et suivantes) ; aucune ne vaut 192.168.10.200. OK / KO
- [ ] Ping PC1 → 8.8.8.8 réussit (le premier ping peut échouer à cause d'ARP). OK / KO
- [ ] Ping PC2 → 8.8.8.8 réussit. OK / KO
- [ ] Sur ISP, `ping 192.168.10.11` **échoue** (réseau privé non routé : c'est attendu). OK / KO
- [ ] NAT statique : sur PC-EXT, Desktop → Web Browser → `http://203.0.113.2` affiche la page du serveur SRV ; juste après, `show ip nat translations` sur R1 montre une entrée `tcp 203.0.113.2:80 192.168.10.200:80 198.51.100.10:<n> 198.51.100.10:<n>`. OK / KO
- [ ] Facultatif, sans PC-EXT : sur ISP, `telnet 203.0.113.2 80` ouvre une connexion (écran vide, sortir avec Ctrl+Shift+6 puis `x`, ou `disconnect`) ; pendant ce temps, `show ip nat translations` sur R1 montre une entrée `tcp 203.0.113.2:80 192.168.10.200:80 203.0.113.1:<n> 203.0.113.1:<n>`. OK / KO
- [ ] Ping inter-VLAN PC1 → PC2 réussit toujours (le NAT ne gêne pas le routage interne). OK / KO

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

- [ ] `no ip access-list standard ADMIN` sur un routeur neuf (l'ACL n'existe pas encore) : acceptée sans message ? OK / KO
- [ ] `no access-list 110` et `no access-list 10` sur un équipement neuf : acceptées sans message ? OK / KO
- [ ] `access-list 110 remark …` sur R1, `access-list 10 remark …` sur SW1 (2960), puis ` remark …` dans `ip access-list standard ADMIN` : acceptés ? Les remarques apparaissent-elles dans `show running-config` ? OK / KO
- [ ] `ip access-group 110 in` sur `Gi0/0.20` collé **avant** la définition de l'ACL 110 (l'ordre de la config) : accepté sans message ? OK / KO
- [ ] `access-class ADMIN in` (ACL nommée) sous `line vty 0 4` : accepté ? OK / KO
- [ ] ACL nommée sur le 2960 (Koala l'écrit quand l'élève choisit l'identification « nommée » sur un switch) : sur SW1, taper à la main `configure terminal`, `ip access-list standard TEST`, ` remark essai`, ` permit 192.168.10.0 0.0.0.255`, `exit`, `line vty 0 15`, ` access-class TEST in`, puis `end`. Chaque ligne est-elle acceptée par le 2960 ? Remettre ensuite `access-class 10 in` sur les VTY et supprimer `TEST` (`no ip access-list standard TEST`). OK / KO
- [ ] Changement de type d'une ACL nommée puis nouveau collage (Koala écrit `no ip access-list extended X` avant de redéfinir X en étendue) : sur R1, taper `ip access-list standard TEST`, ` permit any`, `exit`, puis `no ip access-list extended TEST`. L'ACL standard `TEST` a-t-elle disparu de `show access-lists` ? Si elle est toujours là, `ip access-list extended TEST` est-il refusé ? Noter le comportement, puis `no ip access-list standard TEST`. OK / KO

### `acl.R1.expected.txt` (2911)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé sans les lignes `!`)
- [ ] `show running-config` : `ip access-group 110 in` sous `interface GigabitEthernet0/0.20` (et nulle part ailleurs), `access-list 110` avec ses 4 règles et 2 `remark`, `ip access-list standard ADMIN` avec sa remarque et `permit 192.168.10.0 0.0.0.255`, `access-class ADMIN in` sous `line vty 0 4`. OK / KO
- [ ] `show ip interface GigabitEthernet0/0.20` : « Inbound access list is 110 » et « Outgoing access list is not set ». OK / KO
- [ ] `show access-lists` : `Extended IP access list 110` et `Standard IP access list ADMIN`, avec un compteur « (n match(es)) » qui augmente sur les bonnes lignes après les tests de bout en bout (`eq 80` / `eq 443` après le navigateur, `deny ip` après le ping refusé, `ADMIN` après le SSH depuis PC-ADMIN). OK / KO

Lignes refusées :

```
aucune
```

### `acl.SW1.expected.txt` (2960)

- [ ] Config collée sans erreur. OK / KO
- [ ] `show running-config` : `access-list 10 remark Administration depuis le VLAN Serveurs`, `access-list 10 permit 192.168.10.0 0.0.0.255` et `access-class 10 in` sous `line vty 0 15`. OK / KO
- [ ] `show access-lists` : `Standard IP access list 10`, compteur qui augmente après le SSH depuis PC-ADMIN (Packet Tracer peut ne pas compter les correspondances d'`access-class` : noter ce qui s'affiche). OK / KO
- [ ] `show vlan brief` : 10 Serveurs (Fa0/1-10), 20 Eleves (Fa0/11-20), 99 Natif. OK / KO

Lignes refusées :

```
(aucune / copier ici les lignes et le message exact)
```

### Tests de bout en bout

- [ ] PC-ADMIN et PC-ELEVE obtiennent une adresse en DHCP (192.168.10.11 et suivantes, 192.168.20.11 et suivantes) : le DHCP de PC-ELEVE traverse l'ACL 110 grâce au `permit ip any any` final. OK / KO
- [ ] PC-ELEVE : Desktop → Web Browser → `http://192.168.10.200` affiche la page du serveur. OK / KO
- [ ] PC-ELEVE : Web Browser → `https://192.168.10.200` affiche la page du serveur. OK / KO
- [ ] Ping PC-ELEVE → PC-ADMIN **échoue** (« Destination host unreachable » renvoyé par 192.168.20.1, ou délai dépassé). OK / KO
- [ ] Ping PC-ELEVE → 192.168.10.200 **échoue** aussi (seuls les ports 80 et 443 sont autorisés vers le serveur). OK / KO
- [ ] Ping PC-ADMIN → PC-ELEVE **échoue** également : la requête passe, mais la réponse entre par `Gi0/0.20` et tombe sur le `deny ip`. C'est attendu (l'ACL n'est pas « à états »). OK / KO
- [ ] SSH depuis PC-ADMIN : `ssh -l admin 192.168.10.1` (R1) puis `ssh -l admin 192.168.10.2` (SW1), mot de passe `Admin2026` : connexion ouverte. OK / KO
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

- [ ] `switchport trunk encapsulation dot1q` sur `Gi0/2` du 3560, **avant** `switchport mode trunk` : acceptée ? Et `switchport mode trunk` est-il accepté ensuite (sans « Command rejected: An interface whose trunk encapsulation is "Auto" can not be configured to "trunk" mode ») ? OK / KO
- [ ] `ip routing` sur le 3560 : accepté sans message ? OK / KO
- [ ] `no switchport` sur `Gi0/1` du 3560, puis `ip address 10.0.0.2 255.255.255.252` : acceptés ? (Sans `no switchport`, `ip address` serait refusé.) OK / KO
- [ ] `ip dhcp excluded-address` et `ip dhcp pool VLAN10` / `VLAN20` (avec `network`, `default-router`, `dns-server`, `domain-name`) sur le 3560 : acceptés ? Le 3560 de Packet Tracer sert-il vraiment le DHCP (voir les tests de bout en bout) ? OK / KO
- [ ] `interface vlan 10` et `interface vlan 20` de DSW1 : une SVI ne passe à `up / up` que si son VLAN existe **et** qu'au moins un port actif le transporte. DSW1 n'a **aucun** port access : ses SVI montent grâce au trunk `Gi0/2` vers SW1. Avant de brancher SW1, `show ip interface brief` sur DSW1 doit montrer `Vlan10` et `Vlan20` en `down / down` (ou `up / down`) ; une fois le trunk établi (voyants verts, compter jusqu'à 30 s de spanning-tree), en `up / up`. OK / KO
- [ ] Sur un vrai 3560-24PS (hors Packet Tracer), `Gi0/1` et `Gi0/2` sont des emplacements SFP : il faut un module SFP cuivre (ou fibre) pour les câbler. Dans Packet Tracer, noter le câble accepté par ces ports. OK / KO

### `l3.R1.expected.txt` (2911)

- [ ] Config collée sans erreur. OK / KO
- [ ] `show ip interface brief` : `Gi0/0` (10.0.0.1) et `Gi0/1` (203.0.113.2) en `up / up`. OK / KO
- [ ] `show ip route` : `C 10.0.0.0/30` sur `Gi0/0`, `C 203.0.113.0/30` sur `Gi0/1` (et les `L` des deux adresses), `S 192.168.10.0/24 [1/0] via 10.0.0.2`, `S 192.168.20.0/24 [1/0] via 10.0.0.2`, `S* 0.0.0.0/0 [1/0] via 203.0.113.1`. OK / KO
- [ ] `show ip nat statistics` : `Outside interfaces: GigabitEthernet0/1`, `Inside interfaces: GigabitEthernet0/0` ; après les pings vers 8.8.8.8, `show ip nat translations` montre des entrées `icmp 203.0.113.2:<n> 192.168.<10 ou 20>.<x>:<n> 8.8.8.8:<n> 8.8.8.8:<n>`. OK / KO

Lignes refusées :

```
(aucune / copier ici les lignes et le message exact)
```

### `l3.DSW1.expected.txt` (3560-24PS)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé sans les lignes `!`)
- [ ] `show vlan brief` : 10 Admin, 20 Eleves et 99 Natif existent **sans aucun port** ; `Fa0/1` à `Fa0/24`, non configurés, restent listés dans le VLAN 1. `Gi0/2` (trunk) et `Gi0/1` (port routé) n'apparaissent pas. OK / KO
- [ ] `show interfaces trunk` : `Gi0/2` en `trunking`, encapsulation `802.1q`, natif 99, VLANs autorisés 10,20,99. `Gi0/1` n'apparaît **pas**. OK / KO
- [ ] `show ip interface brief` : `Vlan10` (192.168.10.254), `Vlan20` (192.168.20.254) et `GigabitEthernet0/1` (10.0.0.2) en `up / up`. OK / KO
- [ ] `show ip route` : `Gateway of last resort is 10.0.0.1 to network 0.0.0.0` ; `C 10.0.0.0/30 is directly connected, GigabitEthernet0/1`, `C 192.168.10.0/24 is directly connected, Vlan10`, `C 192.168.20.0/24 is directly connected, Vlan20` ; `S* 0.0.0.0/0 [1/0] via 10.0.0.1`. Les lignes `L` (10.0.0.2/32, 192.168.10.254/32, 192.168.20.254/32) n'apparaissent qu'avec un IOS 15 : noter si elles sont présentes (l'IOS 12.2 du 3560 de Packet Tracer peut ne pas les afficher). OK / KO
- [ ] `show ip dhcp binding` (après les tests de bout en bout) : une entrée pour PC1 (192.168.10.11) et une pour PC2 (192.168.20.11). OK / KO

Lignes refusées :

```
aucune
```

### `l3.SW1.expected.txt` (2960)

- [ ] Config collée sans erreur. OK / KO
- [ ] `show vlan brief` : 10 Admin (Fa0/1-10), 20 Eleves (Fa0/11-20), 99 Natif. OK / KO
- [ ] `show interfaces trunk` : `Gi0/1` en trunking, natif 99, VLANs 10,20,99. OK / KO
- [ ] `ping 192.168.10.254` depuis SW1 (sa passerelle, la SVI 10 de DSW1) réussit. OK / KO

Lignes refusées :

```
(aucune / copier ici les lignes et le message exact)
```

### Tests de bout en bout

- [ ] PC2 (VLAN 20) obtient en DHCP une adresse 192.168.20.11 ou suivante, passerelle 192.168.20.254, DNS 8.8.8.8 (servis par DSW1, sans `ip helper-address` puisque le serveur est sur la SVI du VLAN). OK / KO
- [ ] PC1 (VLAN 10) obtient de même 192.168.10.11 ou suivante, passerelle 192.168.10.254. OK / KO
- [ ] Ping PC2 → PC1 réussit (le premier ping peut échouer à cause d'ARP). OK / KO
- [ ] `tracert <adresse de PC1>` sur PC2 : un seul saut intermédiaire, **192.168.20.254** (DSW1), puis PC1. Le trafic entre VLANs ne monte pas jusqu'à R1. OK / KO
- [ ] Ping PC1 → 8.8.8.8 et PC2 → 8.8.8.8 réussissent (routés par DSW1 vers R1, puis traduits par le PAT de R1). OK / KO
- [ ] `tracert 8.8.8.8` sur PC2 : 192.168.20.254 (DSW1), puis 10.0.0.1 (R1), puis 8.8.8.8. OK / KO
- [ ] SSH depuis PC1 : `ssh -l admin 192.168.10.254` (DSW1) puis `ssh -l admin 192.168.10.2` (SW1), mot de passe `Admin2026` : connexion ouverte. OK / KO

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

- [ ] `ip access-group 110 in` sur `interface vlan 20` : acceptée ? OK / KO
- [ ] Effet en `in` : ping PC2 (VLAN 20) → PC1 (VLAN 10) **bloqué** ; ping PC2 → 8.8.8.8 réussit toujours. Le ping PC1 → PC2 échoue aussi (les réponses de PC2 sont refusées à l'entrée de la SVI 20). OK / KO
- [ ] Toujours sous `interface vlan 20`, remplacer par `no ip access-group 110 in` puis `ip access-group 110 out` sur `interface vlan 20` : acceptée ? OK / KO
- [ ] Effet en `out` : ping PC2 → PC1 **réussit** (l'ACL ne voit plus que ce qui sort vers le VLAN 20, dont la source n'est pas 192.168.20.0/24). Puis prouver que `out` filtre : `access-list 111 deny icmp 192.168.10.0 0.0.0.255 192.168.20.0 0.0.0.255`, `access-list 111 permit ip any any`, et sur `interface vlan 20` `no ip access-group 110 out` puis `ip access-group 111 out` : ping PC1 → PC2 bloqué. OK / KO
- [ ] Retirer l'ACL (`no ip access-group 111 out`) : les pings repassent. OK / KO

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

- [ ] `ip helper-address` sur `interface vlan 20` : acceptée ? OK / KO
- [ ] PC2 relance le DHCP (Static puis DHCP) et obtient 192.168.20.11 ou suivante, passerelle 192.168.20.254 ; `show ip dhcp binding` sur **R1** montre l'entrée. OK / KO

**Route statique sans routage IP.** En dernier :

- [ ] `no ip routing`, puis `ip route 192.168.77.0 255.255.255.0 10.0.0.1` sur DSW1 : la commande est-elle acceptée ? Noter le message exact, si elle apparaît dans `show running-config`, et ce que montre `show ip route`. (Koala n'écrit pas les routes quand « ip routing » est décoché.) ACCEPTÉE / REFUSÉE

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

- [ ] `router rip`, `version 2`, `no auto-summary` et `network …` : acceptés sur les 2911 **et** sur le 3560 ? OK / KO
- [ ] `passive-interface GigabitEthernet0/1` sur R2 : accepté ? OK / KO
- [ ] `passive-interface Vlan10` et `passive-interface Vlan20` sur le 3560 : acceptés ? Noter la forme dans `show running-config`. OK / KO
- [ ] `default-information originate` sous `router rip` sur R1 : accepté ? OK / KO
- [ ] À noter : le 3560 de Packet Tracer échange-t-il bien ses routes en RIP sur son port routé `Gi0/1` (routes `R` dans les deux sens, voir ci-dessous) ? OUI / NON
- [ ] À noter : si une route `R` manque, attendre encore 30 s, puis relever `show ip protocols` et `show ip interface brief` sur l'équipement concerné : ..........

### `rip.R1.expected.txt` (2911)

- [ ] Config collée sans erreur. OK / KO
- [ ] `show ip interface brief` : `Gi0/0` (10.0.0.1), `Gi0/1` (10.0.0.5) et `Gi0/2` (203.0.113.2) en `up / up`. OK / KO
- [ ] `show ip protocols` : protocole `rip`, version 2 en émission et en réception sur `Gi0/0` et `Gi0/1` mais **pas** sur `Gi0/2` ; un seul réseau, `10.0.0.0` (**pas** `203.0.113.0`) ; aucune interface passive ; sources 10.0.0.2 et 10.0.0.6, distance 120. À noter : libellés exacts, et si le résumé automatique est indiqué comme inactif. OK / KO
- [ ] `show ip route rip` : `R` 172.16.30.0/24 `[120/1] via 10.0.0.2` ; `R` 172.16.10.0/24 et 172.16.20.0/24 `[120/1] via 10.0.0.6`. Aucune route 172.16.0.0/16 (le masque /24 peut figurer sur la ligne d'en-tête « is subnetted »). OK / KO
- [ ] `show ip route` : `S* 0.0.0.0/0 [1/0] via 203.0.113.1` ; aucune autre route `S`. OK / KO
- [ ] `show ip nat statistics` : `Outside interfaces: GigabitEthernet0/2`, `Inside interfaces: GigabitEthernet0/0, GigabitEthernet0/1`. OK / KO

Lignes refusées :

```
(aucune / copier ici les lignes et le message exact)
```

### `rip.R2.expected.txt` (2911)

- [ ] Config collée sans erreur. OK / KO
- [ ] `show ip protocols` : réseaux `10.0.0.0` et `172.16.0.0` ; `GigabitEthernet0/1` en interface passive ; source 10.0.0.1. OK / KO
- [ ] `show ip route rip` : `R` 10.0.0.4/30 `[120/1] via 10.0.0.1` ; `R` 172.16.10.0/24 et 172.16.20.0/24 `[120/2] via 10.0.0.1` ; `R* 0.0.0.0/0 [120/1] via 10.0.0.1`. À noter : si R* n'apparaît pas avec `show ip route rip`, la chercher dans `show ip route`. OK / KO
- [ ] `show ip route` : aucune route `S`, et le réseau 203.0.113.0/30 **n'apparaît pas** (non annoncé par R1). OK / KO
- [ ] `debug ip rip`, attendre 30 s : les mises à jour partent par `Gi0/0`, **aucune** par `Gi0/1` (passive) ; puis `undebug all`. À noter : le texte exact des messages. OK / KO

Lignes refusées :

```
(aucune / copier ici les lignes et le message exact)
```

### `rip.DSW1.expected.txt` (3560-24PS)

- [x] Config collée sans erreur. **OK** (PT 9.0.1, collé sans les lignes `!`)
- [ ] `show vlan brief` : 10 Admin (Fa0/1-10), 20 Eleves (Fa0/11-20) ; `Gi0/1` (port routé) n'apparaît pas. OK / KO
- [ ] `show ip interface brief` : `Vlan10` (172.16.10.254), `Vlan20` (172.16.20.254) et `GigabitEthernet0/1` (10.0.0.6) en `up / up` (PC1 et PC2 branchés). OK / KO
- [ ] `show ip protocols` : réseaux `10.0.0.0` et `172.16.0.0` ; `Vlan10` et `Vlan20` en interfaces passives ; source 10.0.0.5. OK / KO
- [ ] `show ip route rip` : `R` 10.0.0.0/30 `[120/1] via 10.0.0.5` ; `R` 172.16.30.0/24 `[120/2] via 10.0.0.5` ; `R* 0.0.0.0/0 [120/1] via 10.0.0.5` (même remarque que sur R2 pour R*). OK / KO

Lignes refusées :

```
aucune
```

### Tests de bout en bout

- [ ] Ping PC1 → PC2 réussit (routé par DSW1 ; le premier ping peut échouer à cause d'ARP). OK / KO
- [ ] Ping PC3 → PC1 (172.16.10.10) et PC3 → PC2 (172.16.20.10) réussissent, sans aucune route statique entre sites. OK / KO
- [ ] `tracert 172.16.10.10` sur PC3 : 172.16.30.1 (R2), 10.0.0.1 (R1), 10.0.0.6 (DSW1), puis PC1. OK / KO
- [ ] Les pings de PC1, PC2 et PC3 vers 8.8.8.8 réussissent (route par défaut R* apprise en RIP, puis PAT de R1). OK / KO
- [ ] Juste après, `show ip nat translations` sur R1 : des entrées `icmp 203.0.113.2:<n> 172.16.<10, 20 ou 30>.10:<n> 8.8.8.8:<n> 8.8.8.8:<n>`. OK / KO
- [ ] Sur ISP, `ping 172.16.30.10` **échoue** (réseau privé non routé : c'est attendu). OK / KO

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

- [ ] Les routes 172.16.10.0/24, 172.16.20.0/24 et 172.16.30.0/24 ont disparu ; à la place, **une seule destination, 172.16.0.0/16, avec deux chemins de même coût** : `R 172.16.0.0/16 [120/1] via 10.0.0.2` et `[120/1] via 10.0.0.6` (un de chaque voisin, dans un ordre quelconque). R1 ne sait plus derrière quel voisin se trouve chaque sous-réseau. OK / KO
- [ ] À noter : `clear ip route *` est-il accepté sur R1, et combien de temps faut-il pour que les /24 disparaissent ? ..........
- [ ] À noter : sur R2 et sur DSW1, que montre `show ip route` pour 172.16.0.0 (une route /16 apprise de R1 ? d'anciennes /24 encore présentes ?) ? ..........
- [ ] À noter : résultat des pings PC3 → PC1, PC3 → PC2 et PC1 → 8.8.8.8, à lancer deux fois chacun (réussis, intermittents ou en échec : R1 peut envoyer le trafic, retours de 8.8.8.8 compris, vers le mauvais voisin, selon sa façon de répartir entre les deux chemins). ..........

4. **Retour à la référence.** Sur **R2**, puis sur **DSW1** :

```
enable
configure terminal
router rip
 no auto-summary
 end
```

Puis `clear ip route *` sur R1, R2 et DSW1 et attendre une minute (commande refusée : attendre 5 minutes, le temps que la /16 expire).

- [ ] `show ip route rip` sur R1 : les trois /24 sont revenues (172.16.30.0 via 10.0.0.2, 172.16.10.0 et 172.16.20.0 via 10.0.0.6), la 172.16.0.0/16 a disparu. OK / KO
- [ ] Ping PC3 → PC1 réussit de nouveau. OK / KO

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

- [x] Aucune ligne refusée ; `show interfaces status` : Fa0/24 n'est plus `disabled` (`connected` si un PC est branché, sinon `notconnect`). **3560 OK** (Fa0/24 `notconnect`, VLAN 10) ; 2960 : accepté, affichage pas vérifié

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

- [x] Aucune ligne refusée ; `show access-lists` : `10` avec `deny any`. **2911 OK** ; 2960 : accepté, affichage pas vérifié

Sur le 2911 seulement : `no access-list 110`, puis `access-list 110 deny ip any any`.

- [x] Aucune ligne refusée ; `show access-lists` : `110` avec `deny ip any any`. **OK**

### Bannière et description de 200 caractères

Koala coupe la bannière et les descriptions à 200 caractères. Le texte ci-dessous en compte exactement 200 (`0123456789` vingt fois), sur une seule ligne.

Sur le 2960 et sur le 3560 :

```
banner motd #01234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789#
```

- [x] Aucune ligne refusée. **2960 OK — 3560 OK**
- [ ] `show banner motd` (ou `show running-config | include banner`) : les 200 caractères, sans coupure. 2960 OK / KO — 3560 OK / KO (pas encore vérifié)

Sur le 3560 (port routé) puis sur un 2911 :

```
interface GigabitEthernet0/1
 description 01234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789012345678901234567890123456789
 exit
```

(Sur le 3560, ajouter `no switchport` juste après `interface GigabitEthernet0/1`. Sur le 2911, `interface GigabitEthernet0/0`.)

- [x] Aucune ligne refusée. **3560 OK — 2911 OK**
- [ ] `show interfaces description` (ou `show running-config | include description`) : la description entière. Si l'IOS la coupe, noter la longueur gardée. 3560 OK / KO — 2911 OK / KO (pas encore vérifié)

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

- [x] Aucune ligne refusée ; `show vlan brief` : `98 NATIF98` et `99 NATIF99`, sans message de nom en double. **3560 OK** (essai fait sur Fa0/21 et Fa0/22) ; 2960 : accepté, affichage pas vérifié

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
- [x] `show access-lists` : `Standard IP access list FILTRE` avec `deny any`. **2911 OK** ; 2960 pas vérifié
- [ ] `show running-config | section line vty` : `access-class FILTRE in`. 2960 OK / KO — 2911 OK / KO (pas encore lancé)

### Exclusions DHCP d'un petit réseau

Coller [`docs/exemples/R1.txt`](../../docs/exemples/R1.txt) sur un 2911 neuf et [`docs/exemples/SW1.txt`](../../docs/exemples/SW1.txt) sur un 2960 neuf, reliés R1 Gi0/0 ↔ SW1 Gi0/1 (TP du lycée).

- [x] `ip dhcp excluded-address 172.16.0.193 172.16.0.199` et `ip dhcp excluded-address 172.16.0.222` acceptées. **OK**
- [x] Un PC du VLAN 10 Admin (derrière SW1, ports Fa0/1-4) reçoit une adresse entre 172.16.0.200 et 172.16.0.221, passerelle 172.16.0.222. **OK** (172.16.0.200)

Lignes refusées :

```
aucune
```

---

## Bilan

| Fichier | OK / KO | Lignes refusées |
|---|---|---|
| `roas.R1.expected.txt` | OK (collage, PT 9.0.1) | aucune |
| `roas.SW1.expected.txt` | OK (collage, PT 9.0.1) | aucune |
| `switch-seul.SW1.expected.txt` | | |
| `routeur-routes.R1.expected.txt` | | |
| `routeur-routes.R2.expected.txt` | | |
| `switch-trunk-defaut.SW1.expected.txt` | OK (collage, PT 9.0.1) | aucune |
| `nat.R1.expected.txt` | OK (collage, PT 9.0.1) | aucune |
| `nat.SW1.expected.txt` | | |
| `acl.R1.expected.txt` | OK (collage, PT 9.0.1) | aucune |
| `acl.SW1.expected.txt` | | |
| `l3.R1.expected.txt` | | |
| `l3.DSW1.expected.txt` | OK (collage, PT 9.0.1) | aucune |
| `l3.SW1.expected.txt` | | |
| `rip.R1.expected.txt` | | |
| `rip.R2.expected.txt` | | |
| `rip.DSW1.expected.txt` | OK (collage, PT 9.0.1) | aucune |
| Section 9 (essais à la main) | OK (PT 9.0.1) : lignes acceptées ; affichages bannière, description, `section line vty` et, sur le 2960, `none`, ACL, `show interfaces status` et `show vlan brief` pas vérifiés | aucune |
