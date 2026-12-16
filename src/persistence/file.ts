import { newId, newRouter, newSwitch } from '../model/factories';
import type { Acl, AclAddr, AclBinding, AclRule, Device, LinkRef, NatConfig, NatRole, NatStatic, Project, RipConfig, SwitchL3, Vlan } from '../model/types';
import { toIosWord } from '../generators/sanitize';

const NOT_KOALA = "Ce fichier n'est pas un projet Koala.";

/** Copie profonde par JSON : fonctionne aussi sur les proxys `$state` de Svelte. */
export function stripPasswords(p: Project): Project {
  const copy: Project = JSON.parse(JSON.stringify(p));
  for (const d of copy.devices) {
    d.security.enableSecret = '';
    d.security.consolePassword = '';
    d.security.vtyPassword = '';
    d.security.ssh.userSecret = '';
  }
  return copy;
}

export function serializeProject(p: Project, opts: { includePasswords: boolean }): string {
  return JSON.stringify(opts.includePasswords ? p : stripPasswords(p), null, 2);
}

/** Contenu d'un projet, à comparer : ni l'ordre des champs, ni un champ vide plutôt qu'absent n'y changent rien. */
export function projectKey(p: Project): string {
  return JSON.stringify(p, (_, v) => (isObject(v)
    ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== '' && v[k] !== null).map((k) => [k, v[k]]))
    : v));
}

export function projectFileName(p: Project): string {
  return (toIosWord(p.name, 60).replace(/^\.+/, '') || 'projet') + '.json';
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const kindOf = (v: unknown): string => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);

/** Pour chaque clé des valeurs par défaut, garde la valeur brute si son type correspond, sinon le défaut. */
function normalize<T extends object>(raw: Record<string, unknown>, defaults: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, def] of Object.entries(defaults)) {
    out[k] = kindOf(raw[k]) === kindOf(def) ? raw[k] : def;
  }
  return out as T;
}

/** Numéro absent ou illisible : NaN, que la validation signale (vlan-id-invalid) et que le générateur ignore. */
const NO_ID = Number.NaN;

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Garde les seuls éléments objets du tableau, chacun complété par normalize(). */
function objects<T extends object>(raw: unknown, defaults: T): T[] {
  return Array.isArray(raw) ? raw.filter(isObject).map((x) => normalize(x, defaults)) : [];
}

/** Liste lue : absente ou null, vide ; valeur seule, liste d'un élément (rien n'est perdu en silence). */
const listOrOne = (v: unknown): unknown[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);

/** Sans doublon : les listes du formulaire sont indexées par valeur. */
const unique = <T>(list: T[]): T[] => [...new Set(list)];

/** Numéro présent mais illisible : gardé invalide (NO_ID). */
const numberOrNoId = (v: unknown): number => (isNumber(v) ? v : NO_ID);

/** Liste de numéros : ses éléments illisibles, ou la liste entière, sont gardés invalides (NO_ID) ; absente : vide. */
function numbers(raw: unknown): number[] {
  if (raw === undefined || raw === null) return [];
  return Array.isArray(raw) ? unique(raw.map(numberOrNoId)) : [NO_ID];
}

/** Identifiant absent, vide ou déjà pris : un neuf, pour que chaque élément reste adressable. */
function uniqueId(raw: unknown, seen: Set<string>): string {
  // « constructor », « __proto__ »… : clés d'objet piégées (les choix par équipement sont rangés par identifiant).
  const id = typeof raw === 'string' && raw !== '' && !seen.has(raw) && !(raw in Object.prototype) ? raw : newId();
  seen.add(id);
  return id;
}

/** Copie owner.link normalisé dans out s'il s'agit d'un objet. */
function withLink<T extends object>(out: T, raw: Record<string, unknown>): T {
  if (isObject(raw.link)) (out as { link?: LinkRef }).link = normalize(raw.link, { deviceId: '', iface: '' });
  return out;
}

function linked<T extends object>(raw: unknown, defaults: T, extra?: (raw: Record<string, unknown>, out: T) => void): T[] {
  return Array.isArray(raw)
    ? raw.filter(isObject).map((x) => {
      const out = withLink(normalize(x, defaults), x);
      extra?.(x, out);
      return out;
    })
    : [];
}

/** Adresse absente ou de forme inconnue : réseau vide, que la validation signale ; jamais « any », qui ouvrirait la règle. */
function normalizeAddr(raw: unknown): AclAddr {
  if (!isObject(raw)) return { kind: 'net', cidr: '' };
  if (raw.kind === 'host') return { kind: 'host', ip: typeof raw.ip === 'string' ? raw.ip : '' };
  if (raw.kind === 'any') return { kind: 'any' };
  return { kind: 'net', cidr: raw.kind === 'net' && typeof raw.cidr === 'string' ? raw.cidr : '' };
}

/** Port d'une règle : absent ou null = tous les ports ; illisible = 0, refusé par validPort, qui survit à l'enregistrement. */
const aclPort = (v: unknown): number | null => (v === undefined || v === null ? null : isNumber(v) ? v : 0);

function normalizeAclRule(raw: Record<string, unknown>): AclRule {
  const known = raw.protocol === 'ip' || raw.protocol === 'tcp' || raw.protocol === 'udp' || raw.protocol === 'icmp';
  const protocol = known ? raw.protocol as AclRule['protocol'] : 'ip';
  return {
    // Action ou protocole inconnu : refus (échec fermé), un « permit ip » ouvrirait plus que prévu.
    action: known && raw.action === 'permit' ? 'permit' : 'deny',
    protocol,
    src: normalizeAddr(raw.src),
    dst: normalizeAddr(raw.dst),
    port: aclPort(raw.port),
    remark: typeof raw.remark === 'string' ? raw.remark : '',
  };
}

function normalizeAcls(raw: unknown): Acl[] {
  const seen = new Set<string>();
  return listOrOne(raw).filter(isObject).map((a): Acl => ({
    id: uniqueId(a.id, seen),
    // Type illisible ou absent : '' ; lue comme standard, une ACL étendue laisserait passer plus que prévu.
    type: a.type === 'extended' || a.type === 'standard' ? a.type : '',
    naming: a.naming === 'named' ? 'named' : 'numbered',
    number: numberOrNoId(a.number),
    name: typeof a.name === 'string' ? a.name : '',
    // Règle illisible (non objet) gardée : refus à l'adresse vide, signalé sur sa ligne et jamais écrit.
    rules: listOrOne(a.rules).map((x) => normalizeAclRule(isObject(x) ? x : {})),
  }));
}

/**
 * Applications d'ACL : une application seule compte comme une liste d'un élément ; un élément illisible (non objet)
 * reste une application vide, signalée (ACL, interface et sens manquants) : jamais une ligne de filtrage perdue en silence.
 */
function normalizeAclBindings(raw: unknown): AclBinding[] {
  return listOrOne(raw).map((x) => {
    const b = isObject(x) ? x : {};
    return {
      aclId: typeof b.aclId === 'string' ? b.aclId : '',
      iface: typeof b.iface === 'string' ? b.iface : '',
      direction: b.direction === 'in' || b.direction === 'out' ? b.direction : '',
    };
  });
}

/** Les champs ACL sont optionnels : absents du fichier (ou null), absents du projet. */
function completeAcls(raw: Record<string, unknown>, device: Record<string, unknown>): void {
  if (raw.acls !== undefined && raw.acls !== null) device.acls = normalizeAcls(raw.acls);
  if (raw.aclBindings !== undefined && raw.aclBindings !== null) device.aclBindings = normalizeAclBindings(raw.aclBindings);
  // ACL des VTY illisible : un identifiant neuf, qui ne désigne aucune ACL, signalé (acl-binding-missing) et non écrit.
  if (typeof raw.vtyAcl === 'string') device.vtyAcl = raw.vtyAcl;
  else if (raw.vtyAcl !== undefined && raw.vtyAcl !== null) device.vtyAcl = newId();
}

function completeSwitch(raw: Record<string, unknown>, device: Record<string, unknown>): void {
  device.vlanIds = numbers(raw.vlanIds);
  device.access = objects(raw.access, { ports: '', vlanId: NO_ID });
  device.trunks = linked(raw.trunks, { iface: '', allowedVlans: [] as number[], nativeVlan: 1 }, (x, out) => {
    out.allowedVlans = numbers(x.allowedVlans);
    if (x.nativeVlan !== undefined) out.nativeVlan = numberOrNoId(x.nativeVlan);
  });
  if (isObject(raw.mgmt)) device.mgmt = normalize(raw.mgmt, { vlanId: NO_ID, ip: '', defaultGateway: '' });
  if (isObject(raw.parkUnused)) device.parkUnused = normalize(raw.parkUnused, { vlanId: NO_ID, name: '' });
  if (isObject(raw.l3)) device.l3 = normalizeL3(raw.l3);
}

const natRole = (v: unknown): NatRole | undefined => (v === 'inside' || v === 'outside' ? v : undefined);

const portOrNull = (v: unknown): number | null => (isNumber(v) ? v : null);

function normalizeStatic(raw: Record<string, unknown>): NatStatic {
  const s = normalize(raw, { localIp: '', publicIp: '' });
  const protocol = raw.protocol === 'tcp' || raw.protocol === 'udp' ? raw.protocol : 'ip';
  // En « ip », pas de ports (comme dans le formulaire) : ceux du fichier sont ignorés.
  const port = (v: unknown) => (protocol === 'ip' ? null : portOrNull(v));
  return { protocol, ...s, localPort: port(raw.localPort), publicPort: port(raw.publicPort) };
}

function normalizeNat(raw: Record<string, unknown>): NatConfig {
  return {
    // Seule la valeur true active le PAT : illisible ou absente, pas de traduction (échec fermé).
    pat: raw.pat === true,
    aclNumber: raw.aclNumber === undefined ? 1 : numberOrNoId(raw.aclNumber),
    sources: Array.isArray(raw.sources) ? unique(raw.sources.filter((x): x is string => typeof x === 'string')) : [],
    statics: Array.isArray(raw.statics) ? raw.statics.filter(isObject).map(normalizeStatic) : [],
  };
}

function normalizeRip(raw: Record<string, unknown>): RipConfig {
  return {
    // Entrée illisible gardée (réseau vide, interface vide), signalée par rip-entry-invalid : la perdre en silence
    // pourrait faire annoncer un réseau exclu ou émettre sur une interface passive.
    // Réseau remis en forme (espaces retirés) : le générateur le compare tel quel. Valeur passive illisible : null, nom gardé.
    excluded: listOrOne(raw.excluded).map((x) => (typeof x === 'string' ? x.trim() : '')),
    passive: listOrOne(raw.passive).map((x) => (isObject(x) && typeof x.iface === 'string'
      ? { iface: x.iface, passive: typeof x.passive === 'boolean' ? x.passive : null } : { iface: '', passive: true })),
    defaultOriginate: raw.defaultOriginate === true,
  };
}

/** Routes statiques, route par défaut, pools DHCP et RIP (optionnel) : communs au routeur et au switch de niveau 3. */
function completeRouting(raw: Record<string, unknown>, out: Record<string, unknown>): void {
  out.staticRoutes = objects(raw.staticRoutes, { network: '', nextHop: '' });
  out.defaultRoute = typeof raw.defaultRoute === 'string' ? raw.defaultRoute : '';
  // Exclusion illisible gardée vide (signalée incomplète), exclusion seule gardée : la perdre élargirait le pool.
  out.dhcp = listOrOne(raw.dhcp).filter(isObject).map((x) => ({
    ...normalize(x, { vlanId: NO_ID, dns: '', domainName: '' }),
    excluded: listOrOne(x.excluded).map((e) => normalize(isObject(e) ? e : {}, { from: '', to: '' })),
  }));
  if (isObject(raw.rip)) out.rip = normalizeRip(raw.rip);
}

function normalizeL3(raw: Record<string, unknown>): SwitchL3 {
  const out: Record<string, unknown> = {
    ipRouting: typeof raw.ipRouting === 'boolean' ? raw.ipRouting : true,
    svis: objects(raw.svis, { vlanId: NO_ID, helperAddress: '' }),
    routedPorts: linked(raw.routedPorts, { iface: '', ip: '', description: '' }),
  };
  completeRouting(raw, out);
  return out as unknown as SwitchL3;
}

function completeRouter(raw: Record<string, unknown>, device: Record<string, unknown>): void {
  device.interfaces = linked(raw.interfaces, { iface: '', ip: '', description: '' }, (x, out) => {
    const nat = natRole(x.nat);
    if (nat) (out as { nat?: NatRole }).nat = nat;
  });
  completeRouting(raw, device);
  if (isObject(raw.roas)) {
    const roas: Record<string, unknown> = normalize(raw.roas, { iface: '', vlanIds: [] as number[], helperAddress: '' });
    roas.vlanIds = numbers(raw.roas.vlanIds);
    if (raw.roas.nativeVlan !== undefined) roas.nativeVlan = numberOrNoId(raw.roas.nativeVlan);
    if (raw.roas.natInside === true) roas.natInside = true;
    device.roas = withLink(roas, raw.roas);
  }
  if (isObject(raw.nat)) device.nat = normalizeNat(raw.nat);
}

/** Complète un équipement lu dans un fichier : chaque champ, et chaque élément de tableau, a le bon type. */
function completeDevice(raw: unknown, ids: Set<string>): Device | null {
  if (!isObject(raw)) return null;
  if (raw.kind !== 'switch' && raw.kind !== 'router') return null;
  const defaults: Device = raw.kind === 'switch' ? newSwitch() : newRouter();
  const rawSecurity = isObject(raw.security) ? raw.security : {};
  const rawSsh = isObject(rawSecurity.ssh) ? rawSecurity.ssh : {};
  const device: Record<string, unknown> = normalize(raw, defaults);
  device.id = uniqueId(raw.id, ids);
  // Modèle de mauvais type : vide, que la validation signale (model-unknown) ; absent : modèle par défaut.
  if (raw.model !== undefined && typeof raw.model !== 'string') device.model = '';
  const security: Record<string, unknown> = normalize(rawSecurity, defaults.security);
  const ssh = normalize(rawSsh, defaults.security.ssh);
  security.ssh = { ...ssh, modulus: ssh.modulus === 1024 ? 1024 : 2048 };
  device.security = security;
  if (raw.kind === 'switch') completeSwitch(raw, device);
  else completeRouter(raw, device);
  completeAcls(raw, device);
  return device as unknown as Device;
}

function normalizeVlan(raw: unknown): Vlan | null {
  if (!isObject(raw)) return null;
  const v: Vlan = {
    id: numberOrNoId(raw.id),
    name: typeof raw.name === 'string' ? raw.name : '',
    network: typeof raw.network === 'string' ? raw.network : '',
  };
  if (typeof raw.gateway === 'string') v.gateway = raw.gateway;
  if (typeof raw.hostsWanted === 'number' && Number.isFinite(raw.hostsWanted)) v.hostsWanted = raw.hostsWanted;
  return v;
}

export function parseProjectFile(text: string): { ok: true; project: Project } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "Fichier illisible : ce n'est pas du JSON." };
  }
  if (!isObject(parsed) || parsed.app !== 'koala' || typeof parsed.schemaVersion !== 'number'
    || !Number.isInteger(parsed.schemaVersion) || parsed.schemaVersion < 1) {
    return { ok: false, error: NOT_KOALA };
  }
  if (parsed.schemaVersion > 1) {
    return {
      ok: false,
      error: `Ce projet vient d'une version plus récente de l'outil (schéma ${parsed.schemaVersion}). Mets l'outil à jour.`,
    };
  }
  if (!Array.isArray(parsed.vlans) || !Array.isArray(parsed.devices)) {
    return { ok: false, error: NOT_KOALA };
  }
  const devices: Device[] = [];
  const ids = new Set<string>();
  for (const d of parsed.devices) {
    const device = completeDevice(d, ids);
    if (!device) return { ok: false, error: NOT_KOALA };
    devices.push(device);
  }
  return {
    ok: true,
    project: {
      app: 'koala',
      schemaVersion: 1,
      name: typeof parsed.name === 'string' ? parsed.name : '',
      mode: parsed.mode === 'single' ? 'single' : 'project',
      vlans: parsed.vlans.map(normalizeVlan).filter((v): v is Vlan => v !== null),
      devices,
    },
  };
}
