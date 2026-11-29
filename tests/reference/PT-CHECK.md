# Vérification des configs de référence dans Packet Tracer

À faire dans **la plus ancienne version de Packet Tracer utilisée à l'école (8.6 à 8.9)**.
Les configs à coller sont les fichiers `*.expected.txt` de ce dossier (générés à partir des `*.project.json`).

- Version de Packet Tracer : ..........
- Date : ..........
- Testeur : ..........

## Mode opératoire commun

Pour chaque équipement :

1. Poser l'équipement du bon modèle (indiqué dans la section).
2. Ouvrir l'onglet **CLI**. Sur un **routeur** neuf, le message « Would you like to enter the initial configuration dialog? » apparaît : répondre `no`, puis attendre l'invite `Router>` (les switchs affichent directement `Switch>`, sans cette question).
3. Copier **tout** le contenu du fichier `.expected.txt` et le coller dans la CLI.
4. Noter dans « Lignes refusées » chaque ligne qui provoque `% Invalid input`, `% Incomplete command` ou une invite inattendue (avec le message exact).
5. Lancer les commandes `show` de la section et cocher OK ou KO.

Mots de passe des projets : enable `Classe2026`, console `Console2026`, VTY `Distant2026`, utilisateur SSH `admin` / `Admin2026`.

> Attention : coller une deuxième fois la config sur un équipement déjà configuré ne marche pas tel quel : la ligne `enable` demande alors le mot de passe enable et consomme la ligne suivante. De même, sur un équipement qui a déjà des clés RSA, `crypto key generate rsa` demande « replace them? [yes/no] » et consomme la ligne suivante comme réponse. Repartir d'un équipement neuf (ou supprimer la config avec `erase startup-config` + `reload`).

## Points de doute connus

À surveiller en particulier :

- [ ] `crypto key generate rsa general-keys modulus 2048` : une invite (confirmation ou taille de clé) apparaît-elle ? La clé est-elle générée (`show ip ssh` indique « SSH Enabled - version 2.0 ») ? OK / KO
- [ ] `line vty 0 15` sur le 2960 et `line vty 0 4` sur les routeurs 1941 et 2911 : acceptés ? OK / KO
- [ ] `encapsulation dot1Q 99 native` sur la sous-interface `GigabitEthernet0/0.99` du 2911 : acceptée ? OK / KO
- [ ] `domain-name lab.local` dans les pools DHCP du 2911 : accepté ? OK / KO
- [ ] Trunk avec le VLAN natif par défaut (projet `switch-trunk-defaut`) : `switchport trunk native vlan 1` et `switchport trunk allowed vlan 1,10,20` acceptés, **aucun** bloc `vlan 1` dans la config, et pas de message « Default VLAN 1 may not have its name changed ». OK / KO
- [ ] Les lignes de commentaire `!` (dont celles avec accents) : ignorées sans erreur, y compris celles collées après `end` (en mode exec, avant `write memory`) ? OK / KO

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

- [ ] Config collée sans erreur. OK / KO
- [ ] `show running-config` : sous-interfaces `Gi0/0.10`, `Gi0/0.20`, `Gi0/0.99`, pools `VLAN10` et `VLAN20`, `line vty 0 4` avec `login local` et `transport input ssh`. OK / KO
- [ ] `show ip interface brief` : `Gi0/0`, `Gi0/0.10` (192.168.1.1), `Gi0/0.20` (192.168.1.129) en `up / up`. OK / KO
- [ ] `show ip dhcp binding` (après le test DHCP des PC) : une adresse par PC. OK / KO

Lignes refusées :

```
(aucune / copier ici les lignes et le message exact)
```

### `roas.SW1.expected.txt` (2960)

- [ ] Config collée sans erreur. OK / KO
- [ ] `show running-config` : trunk `Gi0/1` avec natif 99 et `allowed vlan 10,20,99`, `interface vlan 10`, `line vty 0 15`. OK / KO
- [ ] `show vlan brief` : VLAN 10 Eleves (Fa0/1-10), 20 Profs (Fa0/11-20), 99 Natif. OK / KO
- [ ] `show ip interface brief` : `Vlan10` 192.168.1.2 en `up / up`. OK / KO
- [ ] `show interfaces trunk` : `Gi0/1` en trunking, natif 99, VLANs 10,20,99. OK / KO

Lignes refusées :

```
(aucune / copier ici les lignes et le message exact)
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

- [ ] Config collée sans erreur (en particulier aucune erreur sur le VLAN 1). OK / KO
- [ ] `show running-config` : trunk `Gi0/1` avec `switchport trunk native vlan 1` (ou natif non affiché, car c'est la valeur par défaut) et `allowed vlan 1,10,20` ; aucune section `vlan 1`. OK / KO
- [ ] `show vlan brief` : VLAN 1 toujours nommé `default`, 10 Eleves (Fa0/1-10), 20 Profs (Fa0/11-20), 999 Parking (Fa0/21-24, Gi0/2). OK / KO
- [ ] `show interfaces trunk` : `Gi0/1` en trunking, natif 1, VLANs autorisés 1,10,20. OK / KO
- [ ] `show ip interface brief` : `Vlan10` 192.168.10.2 en `up / up` ; Fa0/21-24 et Gi0/2 en `administratively down`. OK / KO
- [ ] Ping PC1 → 192.168.10.2 réussit. OK / KO
- [ ] Telnet PC1 → 192.168.10.2 : demande `Distant2026`. OK / KO

Pas de routeur, de DHCP ni de SSH dans ce projet.

Lignes refusées :

```
(aucune / copier ici les lignes et le message exact)
```

---

## Bilan

| Fichier | OK / KO | Lignes refusées |
|---|---|---|
| `roas.R1.expected.txt` | | |
| `roas.SW1.expected.txt` | | |
| `switch-seul.SW1.expected.txt` | | |
| `routeur-routes.R1.expected.txt` | | |
| `routeur-routes.R2.expected.txt` | | |
| `switch-trunk-defaut.SW1.expected.txt` | | |
