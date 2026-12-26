import { newHost, newId, newRouter, newSwitch } from '../model/factories';
import { ofDevice } from '../model/memo';
import type { Acl, AclAddr, AclBinding, AclRule, Device, Host, LinkRef, NatConfig, NatRole, NatStatic, NetTest, Project, RipConfig, SwitchL3, TestEnd, Vlan, Zone } from '../model/types';
import { validPort } from '../generators/cisco-ios/router-ifaces';
import { toIosWord } from '../generators/sanitize';
import { APP_VERSION } from '../version';

const NOT_KOALA = "Ce fichier n'est pas un projet Koala.";

/** Copie profonde par JSON : fonctionne aussi sur les proxys `$state` de Svelte. */
export function stripPasswords(p: Project): Project {
  const copy: Project = JSON.parse(JSON.stringify(p));
  copy.devices.forEach(strip);
  return copy;
}

function strip(d: Device): Device {
  d.security.enableSecret = '';
  d.security.consolePassword = '';
  d.security.vtyPassword = '';
  d.security.ssh.userSecret = '';
  return d;
}

/** Texte d'un équipement ou d'une machine à sa place dans le fichier (deux niveaux de retrait). */
const inFile = (x: Device | Host): string => JSON.stringify(x, null, 2).replaceAll('\n', '\n    ');
/** Gardés tant que l'équipement ne change pas : le brouillon est réécrit à chaque modification. */
const withPasswords = ofDevice(inFile);
const withoutPasswords = ofDevice((d: Device) => inFile(strip(JSON.parse(JSON.stringify(d)))));

const members = (v: object, open: string, close: string, text: (k: string, v: unknown) => string): string => {
  const list = Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => text(k, x));
  return list.length ? open + list.join(open.replace(/^./, ',')) + close : open[0] + close.at(-1);
};

export function serializeProject(p: Project, opts: { includePasswords: boolean }): string {
  const { app, schemaVersion, tests, ...rest } = p;
  const things: Record<string, (x: never) => string> = { devices: opts.includePasswords ? withPasswords : withoutPasswords, hosts: withPasswords };
  // Même texte que JSON.stringify(…, null, 2) sur le projet entier, assemblé par équipement.
  return members({ app, schemaVersion, koalaVersion: APP_VERSION, ...rest, tests: tests?.length ? tests : undefined }, '{\n  ', '\n}', (k, v) => `${JSON.stringify(k)}: ${
    Object.hasOwn(things, k) && Array.isArray(v) ? members(v, '[\n    ', '\n  ]', (_, x) => things[k](x as never)) : JSON.stringify(v, null, 2).replaceAll('\n', '\n  ')}`);
}

/** Version qui a écrit le fichier, si elle est plus récente que celle-ci ; undefined sinon, ou si elle est absente ou illisible. */
function newerVersion(v: unknown): string | undefined {
  if (typeof v !== 'string' || !/^\d{1,4}(\.\d{1,4}){2}$/.test(v)) return undefined;
  const [file, here] = [v, APP_VERSION].map((x) => x.split('.').map(Number));
  const i = file.findIndex((n, k) => n !== here[k]);
  return i >= 0 && file[i] > here[i] ? v : undefined;
}

/** Contenu d'un projet, à comparer : ni l'ordre des champs, ni un champ vide plutôt qu'absent n'y changent rien. */
export function projectKey(p: Project): string {
  const text: { [K in keyof Project]?: string } = { vlans: keyOf(p.vlans), devices: `[${p.devices.map(keyOf).join(',')}]`, hosts: p.hosts && `[${p.hosts.map(keyOf).join(',')}]` };
  const parts = (Object.keys(p) as (keyof Project)[]).sort().filter((k) => p[k] !== undefined && p[k] !== null && p[k] !== '' && (k !== 'tests' || p.tests!.length));
  return `{${parts.map((k) => `"${k}":${text[k] ?? sorted(p[k])}`).join(',')}}`;
}
const sorted = (x: unknown): string => JSON.stringify(x, (_, v) => (isObject(v)
  ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== '' && v[k] !== null).map((k) => [k, v[k]]))
  : v));
const keyOf = ofDevice(sorted);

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

/** Équipements d'un projet, et autant de machines : bien au-delà d'un TP, en deçà de ce qui figerait le schéma. L'application n'en crée pas davantage. */
export const MAX_DEVICES = 500;

/** Bien au-delà d'un vrai projet : un fichier plus gros, ou des listes plus longues, figeraient la page à chaque ouverture. */
const MAX_TEXT = 5_000_000;
const MAX_ROWS = 1000;
/** Lignes de ports d'un équipement : le plus grand modèle a 26 ports. Les boutons « + » s'arrêtent aussi là. */
export const MAX_PORT_ROWS = 50;
const PORT_ROWS = new Set(['access', 'trunks', 'interfaces', 'routedPorts']);

/** Longueur de la première liste démesurée ; undefined s'il n'y en a pas. Les numéros de VLAN (4094 au plus) ne comptent pas. */
function tooLong(root: unknown): number | undefined {
  const todo: unknown[] = [root];
  while (todo.length) {
    const v = todo.pop();
    if (!v || typeof v !== 'object') continue;
    for (const [key, x] of Object.entries(v)) {
      if (Array.isArray(x) && x.length > (PORT_ROWS.has(key) ? MAX_PORT_ROWS : x.every((n) => typeof n === 'number') ? 4094 : MAX_ROWS)) return x.length;
      if (x && typeof x === 'object') todo.push(x);
    }
  }
  return undefined;
}

/** Au-delà, une place n'est plus atteignable sur le schéma : l'équipement est replacé. */
const MAX_PLACE = 1e5;

/** Place et zone du schéma, facultatives : illisibles, elles sont oubliées et l'équipement est replacé. */
function completePlace(raw: Record<string, unknown>, device: Record<string, unknown>, zones: Set<string>): void {
  for (const key of ['pos', 'facePos'] as const) {
    const at = raw[key];
    if (isObject(at) && isNumber(at.x) && isNumber(at.y) && Math.abs(at.x) <= MAX_PLACE && Math.abs(at.y) <= MAX_PLACE) device[key] = { x: at.x, y: at.y };
  }
  if (typeof raw.zone === 'string' && zones.has(raw.zone)) device.zone = raw.zone;
}

function normalizeZones(raw: unknown): Zone[] {
  const seen = new Set<string>();
  return (Array.isArray(raw) ? raw : []).filter(isObject).map((z) => ({ id: uniqueId(z.id, seen), name: typeof z.name === 'string' ? z.name : '' }));
}

/** Complète un équipement lu dans un fichier : chaque champ, et chaque élément de tableau, a le bon type. */
function completeDevice(raw: unknown, ids: Set<string>, zones: Set<string>): Device | null {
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
  completePlace(raw, device, zones);
  return device as unknown as Device;
}

/** Machines : une liste illisible, ou un type inconnu, ne fait pas perdre le projet. */
function normalizeHosts(raw: unknown, ids: Set<string>, zones: Set<string>): Host[] {
  return (Array.isArray(raw) ? raw : []).filter(isObject).flatMap((h) => {
    if (h.kind !== 'pc' && h.kind !== 'server') return [];
    const host: Host = withLink({ ...normalize(h, newHost(h.kind)), id: uniqueId(h.id, ids) }, h);
    completePlace(h, host as unknown as Record<string, unknown>, zones);
    return [host];
  });
}

/** Tests d'un projet : au-delà, le plan ne se lit plus et se recalcule lentement. */
export const MAX_NET_TESTS = 100;
/** Noms et adresses d'un test : affichés dans un tableau. */
const MAX_TEST_TEXT = 100;

/** Bout illisible : une machine sans identifiant, que le plan montre « à compléter ». */
function testEnd(raw: unknown): TestEnd {
  const text = (v: unknown): string => (typeof v === 'string' ? v.slice(0, MAX_TEST_TEXT) : '');
  const end = isObject(raw) ? raw : {};
  if (end.kind === 'internet') return { kind: 'internet' };
  if (end.kind === 'ip') return { kind: 'ip', ip: text(end.ip) };
  return end.kind === 'host' ? { kind: 'host', id: typeof end.id === 'string' ? end.id : '', name: text(end.name) } : { kind: 'host', id: '', name: '' };
}

/** Plan de tests : une valeur illisible reste à compléter ; une machine absente garde le nom connu. */
function normalizeTests(raw: unknown, ids: Set<string>): NetTest[] {
  return (Array.isArray(raw) ? raw : []).filter(isObject).map((t) => {
    const known = t.protocol === 'icmp' || t.protocol === 'tcp' || t.protocol === 'udp';
    const protocol = known ? t.protocol as NetTest['protocol'] : 'icmp';
    return {
      id: uniqueId(t.id, ids), from: testEnd(t.from), to: testEnd(t.to), protocol,
      port: protocol !== 'icmp' && validPort(t.port) ? t.port : null,
      // Protocole illisible : la réponse attendue valait pour un autre service.
      expect: known && (t.expect === 'pass' || t.expect === 'block') ? t.expect : '',
    };
  });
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

/** newer : version de Koala qui a écrit le fichier, quand elle est plus récente que celle-ci. */
/** own : brouillon écrit par Koala lui-même, déjà relu à son ouverture ; les limites contre les fichiers piégés ne le concernent pas. */
export function parseProjectFile(text: string, own = false): { ok: true; project: Project; newer?: string } | { ok: false; error: string } {
  if (!own && text.length > MAX_TEXT) return { ok: false, error: 'Fichier trop gros : Koala ouvre des projets de 5 Mo au plus.' };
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
  if (parsed.devices.length > MAX_DEVICES) return { ok: false, error: `Ce projet compte ${parsed.devices.length} équipements : Koala en ouvre ${MAX_DEVICES} équipements au plus.` };
  if (Array.isArray(parsed.hosts) && parsed.hosts.length > MAX_DEVICES) return { ok: false, error: `Ce projet compte ${parsed.hosts.length} machines : Koala en ouvre ${MAX_DEVICES} au plus.` };
  if (Array.isArray(parsed.tests) && parsed.tests.length > MAX_NET_TESTS) return { ok: false, error: `Ce projet compte ${parsed.tests.length} tests : Koala en ouvre ${MAX_NET_TESTS} au plus.` };
  const long = own ? undefined : tooLong(parsed);
  if (long) return { ok: false, error: `Ce fichier contient une liste de ${long} lignes, trop longue pour un projet Koala.` };
  const devices: Device[] = [];
  const ids = new Set<string>();
  const zones = normalizeZones(parsed.zones);
  const zoneIds = new Set(zones.map((z) => z.id));
  for (const d of parsed.devices) {
    const device = completeDevice(d, ids, zoneIds);
    if (!device) return { ok: false, error: NOT_KOALA };
    devices.push(device);
  }
  const hosts = normalizeHosts(parsed.hosts, ids, zoneIds);
  // Un seul équipement : pas de schéma, donc rien à tester.
  const tests = parsed.mode === 'single' ? [] : normalizeTests(parsed.tests, ids);
  return {
    ok: true,
    newer: newerVersion(parsed.koalaVersion),
    project: {
      app: 'koala',
      schemaVersion: 1,
      name: typeof parsed.name === 'string' ? parsed.name : '',
      mode: parsed.mode === 'single' ? 'single' : 'project',
      vlans: parsed.vlans.map(normalizeVlan).filter((v): v is Vlan => v !== null),
      devices,
      ...(zones.length && { zones }),
      ...(hosts.length && { hosts }),
      ...(tests.length && { tests }),
    },
  };
}
