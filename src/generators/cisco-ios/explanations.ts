import type { BlockId } from '../types';

/* Fragments partagés entre les explications d'un routeur et d'un switch de niveau 3. */

const ACL_RULES_TEXT =
  "Une ACL est lue de haut en bas : la première règle qui correspond au paquet s'applique et les suivantes sont ignorées. Toute ACL se termine par un refus implicite (deny implicite) : ce qui n'est autorisé par aucune règle est rejeté, d'où l'éventuel « permit any » (standard) ou « permit ip any any » (étendue) final. Une ACL standard (1 à 99) ne filtre que l'adresse source : on la place près de la destination, pour ne pas bloquer d'autres trafics. Une ACL étendue (100 à 199) filtre le protocole, la source, la destination et le port : on la place près de la source, pour arrêter le trafic au plus tôt. Le wildcard est l'inverse du masque (/24 donne 0.0.0.255) ; « host » désigne une seule adresse et « any » toutes. « no access-list » (ou « no ip access-list » pour une ACL nommée) repart d'une liste vide, et « remark » ajoute un commentaire.";

const ACL_IN_TEXT =
  "En entrée, une ACL filtre aussi ce qui est destiné à l'équipement lui-même : les demandes DHCP des postes (de 0.0.0.0 vers 255.255.255.255, port UDP 67) et les mises à jour RIP des voisins (vers 224.0.0.9, port UDP 520) doivent être autorisées.";

const ACL_VTY_TEXT =
  "« access-class … in » sur les lignes VTY filtre qui peut ouvrir une session à distance. Colle la configuration par la console : en SSH, une ACL qui se reconstruit ligne par ligne peut couper ta session.";

const ROUTES_TEXT =
  "ne connaît que les réseaux directement connectés. Les routes statiques lui indiquent par quel voisin (prochain saut) joindre les autres réseaux, et la route par défaut sert pour toute destination inconnue.";

const ROUTING_ON_TEXT =
  "« ip routing » transforme le switch en routeur entre ses VLANs. Chaque SVI de routage (« interface vlan N ») devient la passerelle de son VLAN : son adresse est celle que les postes du VLAN utilisent comme passerelle.";

const ROUTING_OFF_TEXT =
  "« ip routing » n'est pas activé : sans ip routing, les SVI ont une adresse mais les VLANs ne sont pas routés entre eux.";

const STATIC_DEFAULT_TEXT = "c'est la route par défaut (« ip route 0.0.0.0 0.0.0.0 … ») qui compte";
const RIP_DEFAULT_TEXT = "c'est la route par défaut (« ip route 0.0.0.0 0.0.0.0 … » en statique, ou apprise par RIP) qui compte";

const routingCommonText = (defaultRoute: string): string =>
  `Sur un switch de niveau 3, la SVI d'un VLAN ne passe à l'état up que si ce VLAN existe sur le switch et qu'au moins un port actif (access ou trunk) le transporte. « no switchport » fait d'un port un port de routeur : il quitte les VLANs et reçoit directement une adresse IP. Avec le routage actif, « ip default-gateway » est ignoré et ${defaultRoute}. Ce switch ne fait pas de NAT : c'est le routeur de bordure qui s'en charge.`;

const NAT_TEXT =
  "Les adresses privées (RFC 1918 : 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16) ne sont pas routées sur Internet : pour sortir, le routeur doit les traduire en adresse publique. « ip nat inside » marque l'interface côté réseau local (LAN) et « ip nat outside » celle côté fournisseur d'accès (FAI).";

const NAT_PAT_TEXT =
  "Une liste d'accès standard désigne les réseaux autorisés à être traduits ; son wildcard est l'inverse du masque (/24 donne 0.0.0.255), et « no access-list » permet de repartir d'une liste vide pour ne pas empiler d'anciennes lignes. Avec « overload » (PAT), tous les postes partagent la seule adresse publique de l'interface outside, le routeur les distinguant par les numéros de port.";

const NAT_STATIC_TEXT =
  "Un NAT statique associe de façon fixe une adresse (et éventuellement un port) privée à une adresse publique : il sert à rendre un serveur joignable depuis l'extérieur.";

/** Phrases du bloc « Sécurité des accès », une par ligne qu'il peut contenir. */
const SECURITY_TEXT = {
  enable: "« enable secret » protège le mode privilégié avec un vrai hachage, contrairement à « enable password » qui est stocké en clair.",
  encryption: "« service password-encryption » chiffre les autres mots de passe en type 7, mais ce chiffrement est réversible : il ne protège que d'un regard par-dessus l'épaule.",
  console: "Sur la console (line console 0), « password » et « login » protègent l'accès physique.",
  logging: "« logging synchronous » empêche les messages du système de couper ce que tu es en train de taper.",
};

/** Explication du bloc « Sécurité des accès » (mots de passe actifs) : ne parle que des lignes écrites. */
export function securityExplanation(lines: string[]): string {
  const parts: string[] = [];
  if (lines.some((l) => l.startsWith('enable secret '))) parts.push(SECURITY_TEXT.enable);
  if (lines.includes('service password-encryption')) parts.push(SECURITY_TEXT.encryption);
  if (lines.includes(' login')) parts.push(SECURITY_TEXT.console);
  if (lines.includes(' logging synchronous')) parts.push(SECURITY_TEXT.logging);
  return parts.join(' ');
}

export const EXPLANATIONS: Record<BlockId, { title: string; text: string }> = {
  base: {
    title: 'Configuration de base',
    text: "Le nom d'équipement (hostname) permet de reconnaître la machine dans l'invite de commandes et dans les journaux. « no ip domain-lookup » évite que l'IOS tente une résolution DNS (et reste bloqué un long moment) quand on tape une commande avec une faute. La bannière s'affiche à la connexion et sert d'avertissement légal.",
  },
  security: {
    title: 'Sécurité des accès',
    text: `${SECURITY_TEXT.enable} ${SECURITY_TEXT.encryption} ${SECURITY_TEXT.console} ${SECURITY_TEXT.logging}`,
  },
  ssh: {
    title: 'Accès distant SSH',
    text: "Telnet fait circuler les mots de passe en clair sur le réseau ; SSH chiffre toute la session. Il faut un nom de domaine, un utilisateur local et une clé RSA d'au moins 768 bits pour pouvoir utiliser SSH version 2. La génération de la clé exige aussi un nom d'équipement (hostname) autre que celui par défaut.",
  },
  vty: {
    title: 'Lignes VTY (accès distant)',
    text: "Les lignes VTY reçoivent les connexions distantes (Telnet ou SSH). « login » impose une authentification : sans mot de passe défini, la connexion est refusée ; avec « no login », elle serait acceptée sans aucun contrôle. « login local » utilise les comptes créés par « username », et « transport input ssh » interdit Telnet.",
  },
  vlans: {
    title: 'Création des VLAN',
    text: "Un VLAN découpe le switch en réseaux logiques séparés, même s'ils partagent le même matériel. On le crée et on le nomme explicitement pour garder un plan lisible ; sinon, l'IOS le crée dès qu'on lui affecte un port, avec un nom générique (VLAN0010).",
  },
  access: {
    title: "Ports d'accès",
    text: "Un port en mode access appartient à un seul VLAN et sert à brancher un poste ou un serveur. Le switch ajoute ou retire l'étiquette VLAN lui-même, la machine n'a rien à configurer. « no shutdown » rallume un port qui aurait été éteint (port inutilisé, puis réaffecté).",
  },
  trunks: {
    title: 'Liens trunk',
    text: "Un trunk transporte plusieurs VLAN sur un seul câble entre deux équipements, grâce à l'étiquetage 802.1Q. On limite les VLAN autorisés au strict nécessaire, et le VLAN natif (non étiqueté) doit être identique des deux côtés. « no shutdown » rallume un port qui aurait été éteint.",
  },
  unused: {
    title: 'Ports inutilisés',
    text: "Les ports libres sont placés dans un VLAN « poubelle » sans accès au réseau, puis désactivés avec « shutdown ». Ainsi, personne ne peut brancher un appareil sur une prise oubliée pour entrer dans le réseau.",
  },
  mgmt: {
    title: 'Administration du switch',
    text: "Un switch de niveau 2 n'a pas d'adresse IP sur ses ports : on en donne une à une interface VLAN pour pouvoir l'administrer à distance. La passerelle par défaut lui permet de répondre à des réseaux autres que le sien.",
  },
  interfaces: {
    title: 'Interfaces du routeur',
    text: "Chaque interface du routeur reçoit une adresse IP dans le réseau qu'elle dessert, et devient la passerelle de ce réseau. Une interface est éteinte par défaut : « no shutdown » est indispensable pour l'activer.",
  },
  roas: {
    title: 'Router on a stick (ROAS)',
    text: "Avec un seul câble vers le switch, le routeur crée une sous-interface par VLAN, chacune étiquetée en 802.1Q avec « encapsulation dot1Q ». Cela permet le routage entre VLAN avec une seule interface physique. Le VLAN natif se déclare avec le mot-clé « native ».",
  },
  routing: {
    title: 'Routage entre VLAN (switch de niveau 3)',
    text: `${ROUTING_ON_TEXT} ${routingCommonText(STATIC_DEFAULT_TEXT)}`,
  },
  routes: {
    title: 'Routage statique',
    text: `Un routeur ${ROUTES_TEXT}`,
  },
  rip: {
    title: 'Routage dynamique RIPv2',
    text: "Avec RIP, les équipements voisins s'échangent toutes les 30 s les réseaux qu'ils connaissent. « network » est classful : il active RIP sur toutes les interfaces qui appartiennent à ce réseau de classe A, B ou C. « version 2 » transmet les masques avec les réseaux, et « no auto-summary » garde les sous-réseaux au lieu de les résumer à leur classe, ce qui est utile quand ils sont discontigus. RIP compte les routeurs traversés : 15 sauts au plus, au-delà le réseau est considéré comme injoignable. Le réseau d'une interface passive (« passive-interface ») est annoncé ; cette interface n'émet pas de mises à jour, mais en reçoit encore : c'est le choix normal côté postes. « default-information originate » diffuse la route par défaut aux voisins. Ce bloc ne fait qu'ajouter des lignes : ce que tu enlèves après un premier collage (réseau décoché, interface redevenue active, route par défaut qui n'est plus annoncée) doit être retiré à la main sur l'équipement, sous « router rip » (« no network … », « no passive-interface … », « no default-information originate »).",
  },
  dhcp: {
    title: 'Serveur DHCP',
    text: "Le DHCP distribue automatiquement adresse, passerelle et DNS aux postes. Les adresses exclues sont réservées aux équipements fixes (passerelle, serveurs) pour éviter qu'elles soient attribuées par erreur.",
  },
  acl: {
    title: "Listes de contrôle d'accès (ACL)",
    text: `${ACL_RULES_TEXT} « ip access-group … in » filtre ce qui entre dans le routeur par l'interface, « out » ce qui en sort ; une ACL sortante sur l'interface outside du NAT voit les adresses déjà traduites. ${ACL_IN_TEXT} ${ACL_VTY_TEXT}`,
  },
  nat: {
    title: "NAT et PAT (traduction d'adresses)",
    text: `${NAT_TEXT} ${NAT_PAT_TEXT}`,
  },
  save: {
    title: 'Sauvegarde',
    text: "La configuration en cours (running-config) est en mémoire vive et disparaît au redémarrage. « write memory » la copie dans la mémoire permanente (startup-config).",
  },
};

/** Complément de l'explication du bloc trunks sur un switch qui connaît aussi l'ISL. */
export const L3_TRUNK_TEXT =
  "Ce modèle connaît deux encapsulations (ISL et 802.1Q) : « switchport trunk encapsulation dot1q » choisit 802.1Q, sans quoi l'IOS refuse « switchport mode trunk ».";

/** Explication du bloc acl d'un switch de niveau 3 : filtrage du trafic routé par les SVI et les ports routés. */
export const L3_SWITCH_ACL_TEXT =
  `${ACL_RULES_TEXT} Sur ce switch de niveau 3, « ip access-group … in » appliqué à une SVI de routage ou à un port routé filtre ce qui entre dans le switch par cette interface, « out » ce qui sort du switch par cette interface (le trafic qui reste dans le VLAN n'est pas filtré : seul le trafic routé passe par la SVI). ${ACL_IN_TEXT} ${ACL_VTY_TEXT}`;

/** Explication du bloc routes d'un switch de niveau 3. */
export const L3_ROUTES_TEXT = `Un équipement de niveau 3 ${ROUTES_TEXT}`;

/** Explication du bloc routing, selon que le routage et RIP sont actifs ou non. */
export function routingExplanation(active: boolean, rip: boolean): string {
  if (!active) return `${ROUTING_OFF_TEXT} ${routingCommonText(STATIC_DEFAULT_TEXT)}`;
  return rip ? `${ROUTING_ON_TEXT} ${routingCommonText(RIP_DEFAULT_TEXT)}` : EXPLANATIONS.routing.text;
}

/** Titre du bloc nat sans PAT. */
export const NAT_ONLY_TITLE = "NAT (traduction d'adresses)";

/** Explication du bloc nat : le PAT et le NAT statique ne sont cités que si leurs lignes sont écrites. */
export function natExplanation(withPat: boolean, withStatic: boolean): string {
  return [NAT_TEXT, withPat && NAT_PAT_TEXT, withStatic && NAT_STATIC_TEXT].filter(Boolean).join(' ');
}

/** Explication du bloc mgmt d'un switch de niveau 3, selon que le routage est actif ou non. */
export function l3MgmtExplanation(routing: boolean): string {
  const base = "Sur un switch de niveau 3, l'interface VLAN (SVI) d'administration porte l'adresse IP qui sert à administrer le switch à distance.";
  return routing
    ? `${base} Le routage étant actif, le switch joint les autres réseaux par ses propres routes (route par défaut comprise) : pas besoin d'« ip default-gateway », qui serait de toute façon ignoré.`
    : `${base} Le routage étant désactivé, le switch se comporte comme un switch d'accès : la passerelle par défaut (« ip default-gateway ») lui permet de répondre à des réseaux autres que le sien.`;
}

/** Complément de l'explication du bloc vlans quand un VLAN étendu est créé. */
export const EXTENDED_VLANS_TEXT =
  "Les VLAN étendus (1006 à 4094) ne peuvent être créés qu'en mode VTP transparent : « vtp mode transparent » est donc placé en tête. Le switch ne partage alors plus ses VLAN par VTP avec ses voisins.";

const VTY_PASSWORD_TEXT =
  "Les lignes VTY reçoivent les connexions distantes. « login » impose le mot de passe défini sur les lignes VTY ; sans mot de passe, la connexion est refusée, et avec « no login » elle serait acceptée sans contrôle. Ici Telnet reste possible : active SSH pour chiffrer la session.";

const VTY_ACL_TEXT =
  "« access-class … in » n'accepte une session distante que si l'adresse de l'hôte qui se connecte est autorisée par l'ACL.";

const VTY_ACL_ONLY_TEXT =
  "Les lignes VTY reçoivent les connexions distantes. Aucun mot de passe VTY ni SSH n'est écrit : « login », actif par défaut, refuse donc toute connexion (« Password required, but none set »). « access-class … in » ne limitera les hôtes autorisés qu'une fois les mots de passe activés (avec un mot de passe VTY) ou SSH configuré.";

/** Explication du bloc ACL d'un switch : ACL standard réservée aux lignes VTY. */
export const SWITCH_ACL_TEXT =
  "Sur ce switch, une ACL standard sert uniquement à filtrer l'accès aux lignes VTY avec « access-class » : elle ne regarde que l'adresse source de l'hôte qui se connecte. Elle est lue de haut en bas, la première règle qui correspond s'applique, et un refus implicite (deny implicite) termine la liste. Le wildcard est l'inverse du masque (/24 donne 0.0.0.255) ; « host » désigne une seule adresse et « any » toutes. Aucune ACL de filtrage du trafic n'est appliquée ici aux interfaces de ce switch de niveau 2. Colle la configuration par la console : en SSH, une ACL qui se reconstruit ligne par ligne peut couper ta session.";

/**
 * Bloc « Sécurité des accès » quand les mots de passe sont désactivés (seul « logging synchronous » peut y rester).
 * Les lignes VTY gardent « login » par défaut : sans SSH, elles refusent toute connexion ; avec SSH, « enable » y est refusé.
 */
export function securityNoPasswordText(sshEnabled: boolean, loggingSync: boolean): string {
  const parts = ['Les mots de passe sont désactivés : la console et le mode privilégié ne sont pas protégés. À réserver aux maquettes, jamais sur un vrai réseau.'];
  parts.push(sshEnabled
    ? "L'accès à distance reste protégé par le compte SSH, mais sans « enable secret » la commande « enable » y est refusée (« % No password set ») : configure l'équipement par la console."
    : 'Les lignes VTY gardent « login » par défaut : sans mot de passe, elles refusent toute connexion à distance.');
  if (loggingSync) parts.push('« logging synchronous » empêche les messages du système de couper ce que tu es en train de taper.');
  return parts.join(' ');
}

/**
 * Explication du bloc VTY selon la variante générée : SSH ou mot de passe, avec ou sans access-class.
 * `authenticated` : un mot de passe VTY ou SSH est configuré.
 */
export function vtyExplanation(sshEnabled: boolean, withAcl = false, authenticated = true): string {
  if (withAcl && !authenticated) return VTY_ACL_ONLY_TEXT;
  const text = sshEnabled ? EXPLANATIONS.vty.text : VTY_PASSWORD_TEXT;
  return withAcl ? `${text} ${VTY_ACL_TEXT}` : text;
}
