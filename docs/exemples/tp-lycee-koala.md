# TP — Réseau du lycée Koala (router-on-a-stick, VLSM, DHCP, SSH, NAT/PAT, ACL)

## Contexte

Le lycée Koala refait son réseau. Il veut séparer trois populations sur un seul réseau physique :

| Service | VLAN | Postes à prévoir |
|---|---|---|
| Administration | 10 — Admin | 20 |
| Professeurs | 20 — Profs | 50 |
| Élèves | 30 — Eleves | 100 |

Le fournisseur d'accès a attribué au lycée le réseau privé **172.16.0.0/24**, à découper au plus juste (VLSM). Un seul routeur Cisco 2911 assure le routage entre les VLANs (router-on-a-stick) et sert de serveur DHCP. Il est relié au FAI par un lien 203.0.113.0/30, et traduit les adresses privées des trois VLANs vers son adresse publique 203.0.113.2 (PAT) pour que les postes sortent sur Internet.

Contraintes de sécurité imposées par le proviseur :
- mot de passe du mode privilégié chiffré (`enable secret`), mots de passe console et distants ;
- administration à distance **uniquement en SSH** (compte `admin`, domaine `lycee.local`) ;
- SSH vers R1, SW1 et SW2 **réservé au VLAN 10 Admin** (172.16.0.192/27) : une ACL standard sur les lignes VTY refuse les autres VLANs ;
- bannière d'avertissement « Acces reserve au personnel du lycee » ;
- les ports inutilisés des switchs sont éteints et placés dans un VLAN « Parking » (999) ;
- le VLAN natif des trunks est le VLAN 99 (et non le VLAN 1).

## Topologie

```
                 FAI (203.0.113.1)
                        │
                     Gi0/1  203.0.113.2/30
                  ┌───────────┐
                  │  R1 2911  │
                  └───────────┘
                     Gi0/0   (trunk 802.1Q : sous-interfaces .10 .20 .30 .99)
                        │
                     Gi0/1
                  ┌───────────┐ Fa0/1-4   → VLAN 10 Admin
                  │ SW1 2960  │ Fa0/5-12  → VLAN 20 Profs
                  └───────────┘ Fa0/13-20 → VLAN 30 Eleves
                     Gi0/2
                        │       (trunk)
                     Gi0/1
                  ┌───────────┐ Fa0/1-20  → VLAN 30 Eleves
                  │ SW2 2960  │ Fa0/21-22 → VLAN 20 Profs
                  └───────────┘
```

Câblage Packet Tracer : câble droit routeur ↔ switch et PC ↔ switch, câble croisé switch ↔ switch (ou le câble automatique).

## Plan d'adressage (VLSM, passerelle = dernière adresse utilisable)

| VLAN | Réseau | Masque | Passerelle (R1) | Plage DHCP distribuée |
|---|---|---|---|---|
| 30 Eleves (100 hôtes) | 172.16.0.0/25 | 255.255.255.128 | 172.16.0.126 | .11 à .125 |
| 20 Profs (50 hôtes) | 172.16.0.128/26 | 255.255.255.192 | 172.16.0.190 | .139 à .189 |
| 10 Admin (20 hôtes) | 172.16.0.192/27 | 255.255.255.224 | 172.16.0.222 | .200 à .221 (22 adresses) |
| 99 Natif | — | — | — | — |

Adresses fixes : SW1 = 172.16.0.193/27, SW2 = 172.16.0.194/27 (VLAN 10), lien FAI R1 = 203.0.113.2/30.
La passerelle et les premières adresses de chaque réseau sont exclues du DHCP (réservées aux équipements à adresse fixe) : 10 adresses au plus, et jamais plus d'un quart du réseau. Pour l'Admin (/27, 30 adresses utilisables), Koala exclut donc .193 à .199 : il reste 22 adresses pour les 20 postes.

Le tableau de calcul VLSM produit par Koala est dans [vlsm.txt](vlsm.txt).

## Réaliser le TP avec Koala

Le plus rapide : **Ouvrir** → [lycee-koala.json](lycee-koala.json) (le projet complet, mots de passe inclus).

Pour le refaire soi-même :

1. **Nouveau projet**, nom « Lycee Koala - TP ROAS ».
2. **Assistant VLSM** : réseau de départ `172.16.0.0/24`, trois besoins de type VLAN :
   Eleves 100 hôtes VLAN 30, Profs 50 hôtes VLAN 20, Admin 20 hôtes VLAN 10.
   Passerelle « Dernière adresse utilisable » (choix par défaut) → **Calculer** → **Appliquer au plan**.
3. **+ VLAN** : ajouter le VLAN 99 « Natif », sans réseau ni passerelle.
4. **+ Routeur** (modèle 2911, hostname R1) :
   - Général : bannière, mots de passe (enable `Lycee2026`, console `Console2026`, VTY `Distant2026`), SSH activé (domaine `lycee.local`, utilisateur `admin`, mot de passe `Admin2026`) ;
   - Interfaces : Gi0/1, `203.0.113.2/30`, description « Vers FAI », NAT `outside` ;
   - Router-on-a-stick : interface Gi0/0, cocher les VLANs 10, 20, 30 et 99, puis choisir le VLAN natif 99 (la liste ne propose que les VLANs cochés), relié à SW1 Gi0/1, cocher « Sous-interfaces côté LAN (NAT inside) » ;
   - Route par défaut : `203.0.113.1` ;
   - DHCP : un pool par VLAN 10, 20, 30 (DNS `8.8.8.8`, domaine `lycee.local`, exclusions proposées par défaut) ;
   - NAT / PAT : cocher « Activer le NAT » ; le PAT est coché, avec l'ACL n° 1, et les trois réseaux des VLANs (`172.16.0.192/27`, `172.16.0.128/26`, `172.16.0.0/25`) sont proposés comme sources et déjà cochés ; aucun NAT statique ;
   - ACL : **+ ACL standard**, identification « nommée », nom `ADMIN`, une règle `permit` avec la source « réseau » `172.16.0.192/27` (VLAN 10 Admin) ; puis « ACL sur les lignes VTY » : `ACL ADMIN`.
5. **+ Switch** (2960, hostname SW1) : mêmes mots de passe et SSH ; VLANs 10, 20, 30, 99 ; ports access Fa0/1-4 → 10, Fa0/5-12 → 20, Fa0/13-20 → 30 ; trunks Gi0/1 (vers R1 Gi0/0) et Gi0/2 (vers SW2 Gi0/1), VLANs autorisés 10, 20, 30, natif 99 ; administration VLAN 10 `172.16.0.193/27`, passerelle `172.16.0.222` ; ports inutilisés dans le VLAN 999 « Parking » ; ACL : **+ ACL standard (administration)**, numéro `10`, une règle `permit` avec la source « réseau » `172.16.0.192/27`, puis « ACL sur les lignes VTY » : `ACL 10`.
6. **+ Switch** (SW2) : idem, ports Fa0/1-20 → 30 et Fa0/21-22 → 20 ; trunk Gi0/1 vers SW1 Gi0/2 ; administration `172.16.0.194/27` ; même ACL standard 10 sur les lignes VTY.
7. Le bandeau doit afficher **« Aucune alerte. »** et chaque carte **« ✓ Prêt »**.
8. Pour chaque équipement : **Copier** et coller dans la CLI de Packet Tracer (sur un équipement vierge, répondre `no` au dialogue initial du routeur).

## Configurations attendues

Générées par Koala, sans commentaires :
- [R1.txt](R1.txt)
- [SW1.txt](SW1.txt)
- [SW2.txt](SW2.txt)

## Vérifications

| Où | Commande / action | Résultat attendu |
|---|---|---|
| SW1, SW2 | `show vlan brief` | VLANs 10, 20, 30, 99, 999 et leurs ports |
| SW1, SW2 | `show interfaces trunk` | Gi0/1 (et Gi0/2 sur SW1) en trunk, natif 99, VLANs 10,20,30,99 |
| R1 | `show ip interface brief` | Gi0/0 et ses sous-interfaces .10 .20 .30 « up/up » |
| R1 | `show ip dhcp binding` | une adresse par PC client |
| PC (VLAN 30) | IP en DHCP | adresse entre 172.16.0.11 et .125, passerelle .126 |
| PC élève → PC prof | `ping` | réussi (routage inter-VLAN par R1) |
| PC admin | `ssh -l admin 172.16.0.193` | connexion SSH à SW1 |
| PC admin | `telnet 172.16.0.193` | refusé (SSH uniquement) |
| PC admin | `ssh -l admin 172.16.0.222` puis `ssh -l admin 172.16.0.194` | connexion SSH à R1 puis à SW2 |
| PC élève (VLAN 30) | `ssh -l admin 172.16.0.126`, puis `ssh -l admin 172.16.0.193` | refusé (« % Connection refused by remote host » ou délai dépassé) : l'ACL des lignes VTY n'autorise que le VLAN 10 |
| R1, SW1, SW2 | `show access-lists` | `ADMIN` (R1) ou `10` (switchs) avec `permit 172.16.0.192 0.0.0.31` ; le compteur de correspondances augmente après une connexion SSH depuis le VLAN 10 |
| PC (n'importe quel VLAN) | `ping 8.8.8.8` | réussi, avec le routeur FAI simulé décrit ci-dessous |
| R1 | `show ip nat translations` | après le ping, une entrée `icmp 203.0.113.2:… 172.16.0.x:… 8.8.8.8:…` |
| R1 | `show ip nat statistics` | Gi0/1 en outside, Gi0/0.10 .20 .30 en inside, compteur `Hits` qui augmente |

Pour tester la sortie vers Internet dans Packet Tracer, ajouter un routeur 2911 « ISP » relié à R1 Gi0/1 par son Gi0/0, et le configurer à la main (réponds `no` au dialogue initial, puis colle) :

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
end
```

L'ISP n'a aucune route vers 172.16.0.0/24 : il ne voit que l'adresse 203.0.113.2, à laquelle il est directement relié. Le ping vers 8.8.8.8 ne réussit donc que si le PAT fonctionne.
