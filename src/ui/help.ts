/**
 * Textes d'aide des infobulles (HelpTip) : ce que fait l'option, pourquoi on s'en sert en TP,
 * et la commande IOS générée entre « … ». Chaque clé est utilisée par au moins un HelpTip (vérifié par un test).
 */
export const HELP = {
  // Sections du formulaire d'équipement
  general:
    "Identité de l'équipement et confort de la console. La plupart de ces commandes se tapent en mode configuration globale, après « configure terminal » (« write memory » se tape en mode privilégié).",
  passwords:
    "Les trois accès à protéger : mode privilégié (enable), port console et accès à distance (lignes VTY). Sans mot de passe console, quiconque branche un câble console prend la main.",
  ssh:
    "Remplace Telnet, qui fait circuler les mots de passe en clair, par un accès à distance chiffré. Génère « ip domain-name », « username … secret … », « crypto key generate rsa general-keys modulus … », « ip ssh version 2 », puis « login local » et « transport input ssh » sur les lignes VTY.",
  switchVlans:
    "VLANs créés dans la base VLAN de ce switch. Sinon, l'IOS crée le VLAN dès qu'on lui affecte un port, avec un nom générique (VLAN0010) : le nommer garde « show vlan brief » lisible. Commandes : « vlan 10 » puis « name Admin ».",
  planVlans:
    "VLANs du plan d'adressage, utilisés par le router-on-a-stick et les pools DHCP. Le routeur ne crée pas de VLAN : ils sont créés sur les switchs.",
  accessPorts:
    "Ports où l'on branche les postes : chacun appartient à un seul VLAN. Commandes : « interface range FastEthernet0/1 - 10 », « switchport mode access », « switchport access vlan 10 ».",
  trunks:
    "Liens entre switchs, ou vers le routeur, qui transportent plusieurs VLANs sur un seul câble grâce à l'étiquetage 802.1Q. Commande : « switchport mode trunk » sur l'interface.",
  mgmt:
    "Un switch de niveau 2 n'a pas d'adresse IP sur ses ports : on en donne une à une interface VLAN (SVI) pour le joindre en Telnet ou SSH, ou faire un ping. Commandes : « interface vlan 10 », « ip address … », « no shutdown ».",
  park:
    "Bonne pratique de sécurité : les ports libres vont dans un VLAN « poubelle » inutilisé et sont éteints, pour qu'une prise oubliée ne donne pas accès au réseau. Commandes : « switchport access vlan 999 » puis « shutdown » sur chaque plage libre.",
  routerIfaces:
    "Interfaces physiques du routeur : chacune reçoit une adresse dans le réseau qu'elle dessert et en devient la passerelle. Elles sont éteintes par défaut, d'où le « no shutdown » généré.",
  sshEnable:
    "Les lignes VTY n'acceptent plus que SSH et vérifient le compte local ; le mot de passe VTY ne sert plus. Commandes : « login local » et « transport input ssh » sous « line vty … », avec la clé RSA et le compte ci-dessous.",
  mgmtEnable:
    "Crée l'interface VLAN qui donne une adresse au switch, pour le joindre par ping, Telnet ou SSH. Commandes : « interface vlan 10 », « ip address … », « no shutdown », et « ip default-gateway » si elle est remplie.",
  parkEnable:
    "Les ports qui ne sont ni des ports d'accès ni des trunks vont dans le VLAN poubelle, puis sont éteints. Commandes : « interface range … », « switchport mode access », « switchport access vlan 999 », « shutdown ».",
  roasEnable:
    "L'interface physique reliée en trunk au switch reçoit une sous-interface par VLAN coché, avec la passerelle du VLAN comme adresse. Commandes : « interface GigabitEthernet0/0.10 » puis « encapsulation dot1Q 10 » pour chaque VLAN.",
  comments:
    "Ajoute à la copie et au fichier téléchargé les lignes d'explication, qui commencent par un point d'exclamation. L'IOS ignore ces lignes de commentaire : la configuration commentée se colle sans erreur, elle est juste plus longue.",
  roas:
    "Router-on-a-stick : un seul câble trunk vers le switch, et une sous-interface par VLAN pour router entre les VLANs. Commandes : « interface GigabitEthernet0/0.10 », « encapsulation dot1Q 10 », « ip address … » (passerelle du VLAN dans le plan).",
  staticRoutes:
    "Le routeur ne connaît que ses réseaux directement connectés : une route statique lui indique par quel voisin joindre un réseau distant. Commande : « ip route 192.168.30.0 255.255.255.0 10.0.0.2 ».",
  dhcp:
    "Le routeur distribue automatiquement adresse, masque, passerelle et DNS aux postes d'un VLAN. Commandes : « ip dhcp pool VLAN10 », « network … », « default-router … ».",

  // Général
  model:
    "Modèle Cisco, à choisir identique à celui de Packet Tracer : il fixe les interfaces proposées (Fa0/1-24 et Gi0/1-2 sur un 2960, Gi0/0-2 sur un 2911) et la plage de lignes VTY. Aucune commande générée.",
  hostname:
    "Nom affiché dans l'invite (SW1#) : il évite de taper sur le mauvais équipement. SSH exige un nom différent de celui par défaut (Switch, Router). Commande : « hostname SW1 ».",
  motd:
    "Avertissement « accès réservé » affiché à la connexion : avant le mot de passe en console et en Telnet, après l'authentification en SSH. Commande : « banner motd #Acces reserve# », le premier caractère délimitant le message.",
  noDomainLookup:
    "Sans cette option, une commande mal tapée est prise pour un nom d'hôte : l'équipement cherche un serveur DNS et bloque la console une trentaine de secondes. Commande : « no ip domain-lookup ».",
  loggingSync:
    "Les messages système (une interface qui passe up, par exemple) ne coupent plus la commande en cours de frappe : elle est réaffichée sur une nouvelle ligne. Commande : « logging synchronous » sous « line console 0 ».",
  save:
    "Ajoute « write memory » à la fin : la configuration active (running-config) est copiée dans la startup-config et survit à un redémarrage. Équivaut à « copy running-config startup-config ».",

  // Mots de passe
  enableSecret:
    "Protège le passage en mode privilégié (commande enable, invite #). Le mot-clé « secret » enregistre un hachage, jamais le mot de passe en clair. Commande : « enable secret … ».",
  consolePassword:
    "Mot de passe demandé sur le port console (câble console). « login » oblige à le saisir : sans lui, le mot de passe est ignoré. Commandes : « line console 0 », « password … », « login ».",
  vtyPassword:
    "Mot de passe des connexions Telnet ; sans lui, Telnet est refusé, et quand SSH est activé c'est le compte utilisateur qui le remplace. Commandes : « line vty 0 4 » (routeur) ou « line vty 0 15 » (2960), puis « password … » et « login ».",
  encryptPasswords:
    "Masque les mots de passe console et VTY dans « show running-config ». Chiffrement faible (type 7, réversible) : il protège seulement d'un regard par-dessus l'épaule. Commande : « service password-encryption ».",

  // SSH
  sshDomain:
    "Nom de domaine (lab.local par exemple) : associé au hostname, il nomme la clé RSA, et l'IOS refuse de générer la clé sans lui. Commande : « ip domain-name lab.local ».",
  sshUser:
    "Compte local utilisé pour se connecter en SSH : « login local » sur les lignes VTY vérifie ce compte. Commande : « username admin secret … ».",
  sshUserSecret:
    "Mot de passe du compte SSH, enregistré sous forme de hachage grâce au mot-clé « secret ». Commande : « username admin secret … ».",
  sshModulus:
    "Taille de la clé RSA. SSH version 2 exige au moins 768 bits ; 2048 est plus sûr, 1024 se génère plus vite. Commande : « crypto key generate rsa general-keys modulus 2048 ».",

  // Switch
  accessPortsSpec:
    "Ports concernés : « Fa0/1-10 » pour une plage, « Fa0/5 » pour un seul port (Gi0/1 pour un port Gigabit). Koala génère « interface range FastEthernet0/1 - 10 » ou « interface FastEthernet0/5 ».",
  accessVlan:
    "VLAN de ces ports. Le poste branché n'a rien à configurer : c'est le switch qui le place dans le VLAN. Commande : « switchport access vlan 10 ».",
  trunkIface:
    "Port du switch qui porte le trunk, en général un port Gigabit relié à l'autre switch ou au routeur. Commandes : « interface GigabitEthernet0/1 » puis « switchport mode trunk ».",
  trunkAllowed:
    "VLANs autorisés à traverser le trunk : seulement ceux utiles en face, avec la même liste des deux côtés. Commande : « switchport trunk allowed vlan 10,20 ».",
  trunkNative:
    "VLAN dont les trames passent sans étiquette 802.1Q (1 par défaut). Il doit être identique aux deux bouts, sinon CDP signale un « native VLAN mismatch ». Commande : « switchport trunk native vlan 99 ».",
  link:
    "Équipement et interface branchés en face. Koala s'en sert pour vérifier que les deux bouts concordent (lien réciproque, VLAN natif, VLANs autorisés) ; aucune commande n'est générée.",
  mgmtVlan:
    "VLAN dans lequel le switch est joignable, souvent un VLAN d'administration dédié. Commande : « interface vlan 10 ».",
  mgmtIp:
    "Adresse du switch dans ce VLAN, avec son masque en notation CIDR (/24). Commande : « ip address 192.168.10.2 255.255.255.0 » sous l'interface VLAN, puis « no shutdown ».",
  mgmtGateway:
    "Routeur à qui le switch envoie ses réponses vers les autres réseaux ; sans elle, on ne peut l'administrer que depuis son propre VLAN. Commande : « ip default-gateway 192.168.10.1 ».",
  parkVlan:
    "Numéro du VLAN « poubelle », qui ne doit servir à rien d'autre (999 par exemple). Commandes : « vlan 999 » puis « switchport access vlan 999 » sur les ports libres.",
  parkName:
    "Nom donné au VLAN poubelle, visible dans « show vlan brief ». Commande : « name Inutilises » sous « vlan 999 ».",

  // Routeur
  ifaceName:
    "Interface physique du routeur, selon le modèle (Gi0/0, Gi0/1…). Commande : « interface GigabitEthernet0/0 ».",
  ifaceIp:
    "Adresse de l'interface avec son masque en notation CIDR : elle sert de passerelle aux machines de ce réseau. Commande : « ip address 192.168.1.1 255.255.255.0 », suivie de « no shutdown ».",
  ifaceDescription:
    "Commentaire libre (« Vers SW1 » par exemple), visible dans « show running-config » et « show interfaces description ». Commande : « description Vers SW1 ».",
  roasIface:
    "Interface physique reliée au trunk du switch. Elle n'a pas d'adresse IP : seules ses sous-interfaces en ont. Commandes : « interface GigabitEthernet0/0 » puis « no shutdown ».",
  roasVlans:
    "Une sous-interface est créée pour chaque VLAN coché, avec la passerelle du VLAN tirée du plan comme adresse. Commandes : « interface GigabitEthernet0/0.10 », « encapsulation dot1Q 10 », « ip address … ».",
  roasNative:
    "VLAN reçu sans étiquette sur le trunk ; il doit correspondre au VLAN natif du trunk côté switch. Commande : « encapsulation dot1Q 99 native » sur sa sous-interface.",
  roasHelper:
    "Adresse d'un serveur DHCP situé dans un autre réseau : le routeur lui relaie les demandes DHCP (diffusions) des postes. Laisser vide si le routeur distribue lui-même. Commande : « ip helper-address 192.168.99.10 » sur chaque sous-interface.",
  routeNetwork:
    "Réseau distant à joindre, en notation CIDR. Commande : « ip route 192.168.30.0 255.255.255.0 … ».",
  routeNextHop:
    "Adresse du routeur voisin, en général directement connecté, à qui transmettre les paquets pour ce réseau. Commande : « ip route … 10.0.0.2 ».",
  defaultRoute:
    "Prochain saut pour toutes les destinations inconnues, souvent le routeur vers Internet. Commande : « ip route 0.0.0.0 0.0.0.0 10.0.0.2 ».",
  dhcpVlan:
    "VLAN servi par le nouveau pool : son réseau et sa passerelle viennent du plan d'adressage. Commandes : « ip dhcp pool VLAN10 », « network 192.168.10.0 255.255.255.0 », « default-router … ».",
  dhcpDns:
    "Serveur DNS donné aux postes avec leur adresse. Commande : « dns-server 8.8.8.8 » dans le pool.",
  dhcpDomain:
    "Suffixe DNS donné aux postes (lab.local par exemple). Commande : « domain-name lab.local » dans le pool.",
  dhcpExclusions:
    "Adresses que le pool ne distribue jamais, réservées à la passerelle, aux serveurs et aux imprimantes. Par défaut : les 10 premières adresses et la passerelle. Commande : « ip dhcp excluded-address 192.168.10.1 192.168.10.10 ».",

  // Plan d'adressage
  planId:
    "Numéro du VLAN, de 1 à 4094 (1002 à 1005 sont réservés). Il sert sur les switchs (« vlan 10 ») et au router-on-a-stick (« encapsulation dot1Q 10 »).",
  planName:
    "Nom du VLAN, repris sur les switchs. Commande : « name Admin » sous « vlan 10 ».",
  planNetwork:
    "Réseau du VLAN en notation CIDR (192.168.10.0/24). Il sert aux pools DHCP (« network … ») et à vérifier les adresses saisies dans les équipements.",
  planGateway:
    "Passerelle du VLAN : l'adresse du routeur dans ce réseau. Elle devient l'adresse de la sous-interface ROAS et le « default-router » du pool DHCP.",

  // Assistant VLSM
  vlsmBase:
    "Bloc d'adresses à découper, en notation CIDR (192.168.1.0/24). L'adresse doit être celle du réseau, pas celle d'un hôte.",
  vlsmGateway:
    "Adresse réservée à la passerelle dans chaque sous-réseau : la première utilisable ou la dernière (192.168.1.1 ou 192.168.1.126 pour 192.168.1.0/25). Les deux conventions existent : suis celle de ton TP.",
  vlsmHosts:
    "Nombre de machines à adresser, passerelle comprise. L'assistant prend le plus petit masque qui suffit, en retirant l'adresse réseau et la diffusion (un /26 offre 62 adresses utilisables).",
  vlsmKind:
    "VLAN : un réseau de postes, reporté dans le plan. Liaison : un réseau point à point entre deux routeurs (souvent un /30), calculé mais non ajouté au plan.",
  vlsmVlan:
    "Numéro du VLAN qui recevra ce sous-réseau dans le plan ; laisse vide pour un simple calcul.",
} as const satisfies Record<string, string>;

export type HelpKey = keyof typeof HELP;
