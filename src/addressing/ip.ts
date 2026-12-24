export type Cidr = { network: number; prefix: number };

/** Analyse une adresse IPv4 en entier non signé 32 bits ; null si invalide. */
export function parseIp(s: string): number | null {
  // Lue caractère par caractère : appelée des centaines de milliers de fois sur un grand projet.
  const text = s.trim();
  let n = 0;
  let part = -1;
  let dots = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i) - 48;
    if (c === -2) {
      if (part < 0 || ++dots > 3) return null;
      n = n * 256 + part;
      part = -1;
    } else {
      // Ni signe, ni zéro en tête.
      if (c < 0 || c > 9 || part === 0) return null;
      part = part < 0 ? c : part * 10 + c;
      if (part > 255) return null;
    }
  }
  return dots === 3 && part >= 0 ? (n * 256 + part) >>> 0 : null;
}

export function formatIp(n: number): string {
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
}

/** Analyse « a.b.c.d/p » (l'adresse peut être un hôte) ; null si invalide. */
export function parseCidr(s: string): { ip: number; prefix: number } | null {
  const text = s.trim();
  const slash = text.indexOf('/');
  if (slash < 0 || !/^(0|[1-9]\d?)$/.test(text.slice(slash + 1))) return null;
  const prefix = Number(text.slice(slash + 1));
  const ip = parseIp(text.slice(0, slash));
  if (ip === null || prefix > 32) return null;
  return { ip, prefix };
}

/** prefix doit être un entier entre 0 et 32. */
function maskOf(prefix: number): number {
  return prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
}

/** prefix doit être un entier entre 0 et 32. */
export function networkOf(ip: number, prefix: number): number {
  return (ip & maskOf(prefix)) >>> 0;
}

/** prefix doit être un entier entre 0 et 32. */
export function broadcastOf(network: number, prefix: number): number {
  return (network | ~maskOf(prefix)) >>> 0;
}

/** prefix doit être un entier entre 0 et 32. */
export function prefixToMask(prefix: number): string {
  return formatIp(maskOf(prefix));
}

/** Masque inversé (wildcard) des ACL ; prefix doit être un entier entre 0 et 32. */
export function prefixToWildcard(prefix: number): string {
  return formatIp(~maskOf(prefix) >>> 0);
}

/** prefix doit être un entier entre 0 et 32. */
export function inNetwork(ip: number, network: number, prefix: number): boolean {
  return networkOf(ip, prefix) === networkOf(network, prefix);
}

/** prefix doit être un entier entre 0 et 32. */
export function overlaps(a: Cidr, b: Cidr): boolean {
  const p = Math.min(a.prefix, b.prefix);
  return networkOf(a.network, p) === networkOf(b.network, p);
}

/**
 * Adresse acceptée par l'IOS sur une interface Ethernet ou VLAN : préfixe de 1 à 30, premier octet de 1 à 223 hors 127
 * (classe A, B ou C), ni l'adresse du réseau ni celle de diffusion.
 */
export function isHostAddress(ip: number, prefix: number): boolean {
  if (!Number.isInteger(prefix) || prefix < 1 || prefix > 30 || classfulNetwork(ip) === null) return false;
  const net = networkOf(ip, prefix);
  return ip !== net && ip !== broadcastOf(net, prefix);
}

/** Réseau de classe A (/8), B (/16) ou C (/24) d'une adresse ; null hors de ces classes (0, boucle locale, multicast…). */
export function classfulNetwork(ip: number): number | null {
  const first = ip >>> 24;
  if (first === 0 || first === 127 || first > 223) return null;
  return networkOf(ip, first < 128 ? 8 : first < 192 ? 16 : 24);
}

/** Adresse privée (RFC 1918) : 10.0.0.0/8, 172.16.0.0/12 ou 192.168.0.0/16. */
export function isPrivateIp(ip: number): boolean {
  return inNetwork(ip, 0x0a000000, 8) || inNetwork(ip, 0xac100000, 12) || inNetwork(ip, 0xc0a80000, 16);
}

export type NetworkInfo = { network: string; mask: string; first: string; last: string; broadcast: string; usable: number; hosts: number };

/**
 * Détails d'un réseau « a.b.c.d/p » à afficher ; null s'il est illisible ou inutilisable pour un VLAN (/31, multicast…).
 * usable : adresses utilisables ; hosts : celles qui restent aux postes une fois la passerelle retirée.
 */
export function networkInfo(cidr: string, gateway = ''): NetworkInfo | null {
  const c = parseCidr(cidr);
  if (!c) return null;
  const network = networkOf(c.ip, c.prefix);
  const broadcast = broadcastOf(network, c.prefix);
  // Les deux bouts : un réseau très large (/1, /2) peut déborder sur la boucle locale ou le multicast.
  if (!isHostAddress(network + 1, c.prefix) || !isHostAddress(broadcast - 1, c.prefix)) return null;
  const usable = broadcast - network - 1;
  const gw = parseIp(gateway);
  const hasGateway = gw !== null && inNetwork(gw, network, c.prefix) && isHostAddress(gw, c.prefix);
  return {
    network: `${formatIp(network)}/${c.prefix}`,
    mask: prefixToMask(c.prefix),
    first: formatIp(network + 1),
    last: formatIp(broadcast - 1),
    broadcast: formatIp(broadcast),
    usable,
    hosts: hasGateway ? usable - 1 : usable,
  };
}
