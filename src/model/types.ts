export type Vlan = { id: number; name: string; network: string; gateway?: string; hostsWanted?: number };
export type LinkRef = { deviceId: string; iface: string };
export type Security = {
  enableSecret: string; consolePassword: string; vtyPassword: string;
  encryptPasswords: boolean;
  ssh: { enabled: boolean; domainName: string; username: string; userSecret: string; modulus: 1024 | 2048 };
};
type DeviceBase = {
  id: string; model: string; hostname: string; motd: string;
  noDomainLookup: boolean; loggingSync: boolean; save: boolean; security: Security;
};
export type AccessPort = { ports: string; vlanId: number };          // ports = "Fa0/1-10" ou "Fa0/5"
export type TrunkPort = { iface: string; allowedVlans: number[]; nativeVlan: number; link?: LinkRef };
export type SwitchDevice = DeviceBase & {
  kind: 'switch'; vlanIds: number[]; access: AccessPort[]; trunks: TrunkPort[];
  mgmt?: { vlanId: number; ip: string; defaultGateway: string };   // ip = "192.168.10.2/24"
  parkUnused?: { vlanId: number; name: string };
};
export type NatRole = 'inside' | 'outside';
export type NatStatic = { protocol: 'ip' | 'tcp' | 'udp'; localIp: string; localPort: number | null; publicIp: string; publicPort: number | null };
export type NatConfig = { pat: boolean; aclNumber: number; sources: string[]; statics: NatStatic[] };
export type RouterIface = { iface: string; ip: string; description: string; link?: LinkRef; nat?: NatRole };
export type DhcpPool = { vlanId: number; dns: string; domainName: string; excluded: { from: string; to: string }[] };
export type RouterDevice = DeviceBase & {
  kind: 'router'; interfaces: RouterIface[];
  roas?: { iface: string; vlanIds: number[]; nativeVlan?: number; helperAddress: string; link?: LinkRef; natInside?: boolean };
  staticRoutes: { network: string; nextHop: string }[]; defaultRoute: string; dhcp: DhcpPool[]; nat?: NatConfig;
};
export type Device = SwitchDevice | RouterDevice;
export type Project = { app: 'koala'; schemaVersion: 1; name: string; mode: 'project' | 'single'; vlans: Vlan[]; devices: Device[] };
