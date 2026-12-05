/**
 * Aides essentielles des infobulles (HelpTip) : 32 « ? » seulement, 2 phrases au plus chacune
 * (ce que fait l'option + la commande IOS générée entre « … »). La liste exacte est figée par un test.
 */
export const ESSENTIAL_HELP_KEYS = [
  'noDomainLookup', 'loggingSync', 'save', 'enableSecret', 'encryptPasswords',
  'sshEnable', 'sshModulus', 'vtyPassword',
  'accessPortsSpec', 'trunkAllowed', 'trunkNative', 'link', 'parkEnable', 'mgmtGateway',
  'roasEnable', 'roasNative', 'roasHelper', 'dhcpExclusions',
  'routeNextHop', 'defaultRoute', 'ipRouting', 'routedPort', 'ripNetworks', 'ripPassive',
  'natRole', 'natPat', 'natStatic',
  'aclType', 'aclDirection', 'aclVty',
  'vlsmHosts', 'vlsmGateway',
] as const;

export type HelpKey = (typeof ESSENTIAL_HELP_KEYS)[number];

export const HELP: Record<HelpKey, string> = {
  noDomainLookup:
    "Évite qu'une commande mal tapée soit prise pour un nom d'hôte, ce qui bloque la console le temps d'une recherche DNS. Commande : « no ip domain-lookup ».",
  loggingSync:
    "Les messages système ne coupent plus la commande en cours de frappe : elle est réaffichée sur une nouvelle ligne. Commande : « logging synchronous » sous « line console 0 ».",
  save:
    "Copie la configuration active dans la startup-config pour qu'elle survive à un redémarrage. Commande : « write memory » (équivaut à « copy running-config startup-config »).",
  enableSecret:
    "Protège le passage en mode privilégié et enregistre un hachage, jamais le mot de passe en clair. Commande : « enable secret … ».",
  encryptPasswords:
    "Masque les mots de passe console et VTY dans « show running-config » (type 7, réversible : ce n'est qu'un masquage). Commande : « service password-encryption ».",
  sshEnable:
    "Les lignes VTY n'acceptent plus que SSH et vérifient le compte local ; le mot de passe VTY ne sert plus. Commandes : « login local » et « transport input ssh » sous « line vty … ».",
  sshModulus:
    "Taille de la clé RSA : SSH version 2 exige au moins 768 bits, et 2048 est plus sûr. Commande : « crypto key generate rsa general-keys modulus 2048 ».",
  vtyPassword:
    "Mot de passe de Telnet sur les lignes VTY ; avec SSH activé, c'est le compte utilisateur qui le remplace. Commandes : « line vty 0 4 » (routeur) ou « line vty 0 15 » (switch 2960 ou 3560), puis « password … » et « login ».",
  accessPortsSpec:
    "Plage « Fa0/1-10 » ou port seul « Fa0/5 », placés dans le VLAN choisi. Commande : « interface range FastEthernet0/1 - 10 » puis « switchport access vlan 10 ».",
  trunkAllowed:
    "VLANs autorisés à traverser le trunk : seulement ceux utiles en face, avec la même liste des deux côtés. Commande : « switchport trunk allowed vlan 10,20 ».",
  trunkNative:
    "VLAN dont les trames passent sans étiquette 802.1Q (1 par défaut) ; il doit être identique aux deux bouts, sinon CDP signale un « native VLAN mismatch ». Commande : « switchport trunk native vlan 99 ».",
  link:
    "Équipement et interface branchés en face : Koala vérifie que les deux bouts concordent (lien réciproque, VLAN natif, VLANs autorisés). Aucune commande n'est générée.",
  parkEnable:
    "Les ports ni d'accès ni trunk vont dans un VLAN inutilisé puis sont éteints, pour qu'une prise oubliée ne donne pas accès au réseau. Commandes : « switchport access vlan 999 » puis « shutdown ».",
  mgmtGateway:
    "Routeur à qui le switch envoie ses réponses vers les autres réseaux ; sans passerelle, il n'est joignable que depuis son propre VLAN. Commande : « ip default-gateway 192.168.10.1 ».",
  roasEnable:
    "L'interface reliée en trunk au switch reçoit une sous-interface par VLAN coché, avec la passerelle du VLAN comme adresse. Commandes : « interface GigabitEthernet0/0.10 » puis « encapsulation dot1Q 10 ».",
  roasNative:
    "VLAN reçu sans étiquette sur le trunk, identique au VLAN natif côté switch. Commande : « encapsulation dot1Q 99 native » sur sa sous-interface.",
  roasHelper:
    "Adresse d'un serveur DHCP situé dans un autre réseau : le routeur lui relaie les demandes des postes (vide si le routeur distribue lui-même). Commande : « ip helper-address 192.168.99.10 » sur chaque sous-interface.",
  dhcpExclusions:
    "Adresses que le pool ne distribue jamais (passerelle, serveurs, imprimantes) ; par défaut, les premières adresses (un quart du réseau au plus, 10 au maximum) et la passerelle. Commande : « ip dhcp excluded-address 192.168.10.1 192.168.10.10 ».",
  routeNextHop:
    "Adresse du routeur voisin, en général directement connecté, à qui transmettre les paquets pour ce réseau. Commande : « ip route … 10.0.0.2 ».",
  defaultRoute:
    "Prochain saut pour toutes les destinations inconnues, souvent le routeur vers Internet. Commande : « ip route 0.0.0.0 0.0.0.0 10.0.0.2 ».",
  ipRouting:
    "« ip routing » active le routage entre les VLANs du switch ; chaque SVI de routage devient la passerelle de son VLAN.",
  routedPort:
    "« no switchport » transforme le port en interface de routeur qui reçoit une adresse IP, par exemple pour le lien vers le routeur de bordure.",
  ripNetworks:
    "« network » est classful : il active RIP sur toutes les interfaces du réseau de classe A, B ou C. Commande : « network 172.16.0.0 ».",
  ripPassive:
    "L'interface n'envoie plus de mises à jour RIP mais en reçoit encore, et son réseau reste annoncé. Commande : « passive-interface GigabitEthernet0/0.10 ».",
  natRole:
    "Inside : côté LAN, dont les adresses privées sont traduites ; outside : côté FAI, vers Internet. Commandes : « ip nat inside » ou « ip nat outside » sur l'interface.",
  natPat:
    "Plusieurs postes partagent l'adresse IP de l'interface outside, distingués par leurs numéros de port. Commande : « ip nat inside source list 1 interface … overload ».",
  natStatic:
    "Associe en permanence une IP (et un port) privée à une IP (et un port) publique, pour publier un serveur sur Internet. Commande : « ip nat inside source static tcp 172.16.0.200 80 203.0.113.2 80 ».",
  aclType:
    "Une ACL standard filtre sur la seule adresse source (numéros 1 à 99) ; une étendue filtre sur le protocole, la source, la destination et le port (numéros 100 à 199). Exemple : « access-list 110 permit tcp any host 192.168.20.10 eq 443 ».",
  aclDirection:
    "In filtre le trafic qui entre dans l'équipement par cette interface (routeur, ou SVI et port routé d'un 3560), out celui qui en sort. Commande : « ip access-group 110 in » sur l'interface.",
  aclVty:
    "Limite les adresses autorisées à ouvrir une session SSH ou Telnet sur l'équipement. Commande : « access-class 10 in » sous « line vty … ».",
  vlsmHosts:
    "Nombre de machines à adresser, passerelle comprise ; l'assistant retient le plus petit masque qui suffit, adresses réseau et diffusion déduites. Exemple : un /26 offre 62 adresses utilisables.",
  vlsmGateway:
    "Adresse réservée à la passerelle dans chaque sous-réseau : la première ou la dernière utilisable (192.168.1.1 ou 192.168.1.126 pour 192.168.1.0/25). Les deux conventions existent : suis celle de ton TP.",
};
