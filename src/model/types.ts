export type Vlan = { id: number; name: string; network: string; gateway?: string; hostsWanted?: number };
export type LinkRef = { deviceId: string; iface: string };
export type Security = {
  enableSecret: string; consolePassword: string; vtyPassword: string;
  encryptPasswords: boolean;
  passwordsEnabled: boolean;                 // false : ni enable, ni console, ni VTY, ni chiffrement (le compte SSH reste)
  ssh: { enabled: boolean; domainName: string; username: string; userSecret: string; modulus: 1024 | 2048 };
};
/** Place d'un équipement sur le schéma : son centre, en pixels à 100 %. */
export type Place = { x: number; y: number };
/** Zone du schéma (« Bâtiment A ») : seulement un nom, ses équipements la citent. */
export type Zone = { id: string; name: string };
type DeviceBase = {
  id: string; model: string; hostname: string; motd: string;
  noDomainLookup: boolean; loggingSync: boolean; save: boolean; security: Security;
  pos?: Place; facePos?: Place; zone?: string; // schéma seulement, sans effet sur la configuration ; zone : id dans Project.zones
};
export type AccessPort = { ports: string; vlanId: number };          // ports = "Fa0/1-10" ou "Fa0/5"
export type TrunkPort = { iface: string; allowedVlans: number[]; nativeVlan: number; link?: LinkRef };
export type AclAddr = { kind: 'any' } | { kind: 'host'; ip: string } | { kind: 'net'; cidr: string };
export type AclRule = {
  action: 'permit' | 'deny';
  protocol: 'ip' | 'tcp' | 'udp' | 'icmp';   // ignoré pour une ACL standard
  src: AclAddr;
  dst: AclAddr;                               // ignoré pour une ACL standard
  port: number | null;                        // eq <port>, tcp/udp seulement ; null = tous ; 0 = vide ou illisible (signalé)
  remark: string;                             // '' = pas de remark
};
export type Acl = {
  id: string;                                 // newId(), référencé par les applications
  type: 'standard' | 'extended' | '';         // '' : illisible (signalé), écrite comme un refus de tout
  naming: 'numbered' | 'named';
  number: number;                             // utilisé si numbered
  name: string;                               // utilisé si named
  rules: AclRule[];
};
export type AclBinding = { aclId: string; iface: string; direction: 'in' | 'out' | '' }; // iface : « Gi0/1 » ou « Gi0/0.10 » ; '' : sens illisible (signalé)
export type RoutedPort = { iface: string; ip: string; description: string; link?: LinkRef };
export type RipConfig = {
  excluded: string[];                                  // réseaux classful décochés, ex. "203.0.113.0"
  passive: { iface: string; passive: boolean | null }[]; // choix explicites, sinon valeur par défaut calculée ; null : valeur illisible d'un fichier (traitée passive)
  defaultOriginate: boolean;
};
export type SwitchL3 = {
  ipRouting: boolean;
  svis: { vlanId: number; helperAddress: string }[];   // IP = passerelle du VLAN au plan
  routedPorts: RoutedPort[];
  staticRoutes: { network: string; nextHop: string }[];
  defaultRoute: string;
  dhcp: DhcpPool[];
  rip?: RipConfig;
};
export type SwitchDevice = DeviceBase & {
  kind: 'switch'; vlanIds: number[]; access: AccessPort[]; trunks: TrunkPort[];
  mgmt?: { vlanId: number; ip: string; defaultGateway: string };   // ip = "192.168.10.2/24"
  parkUnused?: { vlanId: number; name: string };
  acls?: Acl[]; vtyAcl?: string;             // standard seulement (la validation signale le reste)
  l3?: SwitchL3; aclBindings?: AclBinding[]; // utilisés seulement si le modèle est de niveau 3
};
export type NatRole = 'inside' | 'outside';
export type NatStatic = { protocol: 'ip' | 'tcp' | 'udp'; localIp: string; localPort: number | null; publicIp: string; publicPort: number | null };
export type NatConfig = { pat: boolean; aclNumber: number; sources: string[]; statics: NatStatic[] };
export type RouterIface = { iface: string; ip: string; description: string; link?: LinkRef; nat?: NatRole };
export type DhcpPool = { vlanId: number; dns: string; domainName: string; excluded: { from: string; to: string }[] };
export type RouterDevice = DeviceBase & {
  kind: 'router'; interfaces: RouterIface[];
  roas?: { iface: string; vlanIds: number[]; nativeVlan?: number; helperAddress: string; link?: LinkRef; natInside?: boolean };
  staticRoutes: { network: string; nextHop: string }[]; defaultRoute: string; dhcp: DhcpPool[]; nat?: NatConfig; rip?: RipConfig;
  acls?: Acl[]; aclBindings?: AclBinding[]; vtyAcl?: string;
};
export type Device = SwitchDevice | RouterDevice;
/** Poste ou serveur du schéma : aucune commande Cisco. Son VLAN, son masque et sa passerelle se lisent sur le port où il est branché (hostNet). */
export type Host = {
  id: string; name: string; kind: 'pc' | 'server';
  link?: LinkRef;                            // port du switch ou du routeur ; décrit de ce seul côté
  dhcp: boolean; ip: string;                 // ip sans masque, gardée mais ignorée en DHCP
  dns: string;                               // '' : celui du pool DHCP de son réseau
  pos?: Place; facePos?: Place; zone?: string;
};
/** Bout d'un test. name : dernier nom connu de la machine, affiché si elle n'existe plus. */
export type TestEnd = { kind: 'host'; id: string; name: string } | { kind: 'ip'; ip: string } | { kind: 'internet' };
/** Ce que le réseau doit faire, écrit par l'étudiant. Le résultat n'est jamais enregistré : il est recalculé. */
export type NetTest = {
  id: string; from: TestEnd; to: TestEnd;
  protocol: 'icmp' | 'tcp' | 'udp'; port: number | null;
  expect: 'pass' | 'block' | '';             // '' : pas encore choisi, ou illisible
};
export type Project = { app: 'koala'; schemaVersion: 1; name: string; mode: 'project' | 'single'; vlans: Vlan[]; devices: Device[]; zones?: Zone[]; hosts?: Host[]; tests?: NetTest[] };
