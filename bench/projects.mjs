// Projets d'essai, toujours identiques d'un lancement à l'autre : les six exemples, un campus de n'importe quelle taille, et des projets tirés au hasard.
/** Hasard à graine (mulberry32). */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Identifiants tirés d'un compteur : deux versions de Koala donnent alors exactement les mêmes projets. */
export function fixIds() {
  let n = 0;
  crypto.randomUUID = () => `id-${++n}`;
  return () => (n = 0);
}

const security = (domainName) => ({
  enableSecret: 'Cisco2026', consolePassword: 'Console2026', vtyPassword: 'Vty2026', encryptPasswords: true, passwordsEnabled: true,
  ssh: { enabled: true, domainName, username: 'admin', userSecret: 'Admin2026', modulus: 2048 },
});
const base = (id, model, hostname) => ({ id, model, hostname, motd: 'Accès réservé', noDomainLookup: true, loggingSync: true, save: true, security: security('campus.lan') });

/**
 * Campus réaliste : des sites de dix équipements au plus (un routeur, un switch de niveau 3, des switchs d'accès de tous les modèles), quatre
 * VLAN par site, routeurs reliés en chaîne, trunks, DHCP, RIP, ACL, NAT au premier site ; machines sur les ports d'accès.
 */
export function campus(devices, hosts) {
  const routers = ['4331', '2911', '1941', '4321'];
  const layer3 = ['3560-24PS', '3650-24PS'];
  const p = { app: 'koala', schemaVersion: 1, name: `Campus ${devices}`, mode: 'project', vlans: [], devices: [], zones: [], hosts: [] };
  const spots = [];
  const sites = Math.ceil(devices / 10);
  let core;
  for (let i = 0; i < devices; i++) {
    const s = Math.floor(i / 10);
    const [a, b] = [Math.floor(s / 200), s % 200];
    const vlan = (k) => 10 + s * 4 + k;
    const ids = [0, 1, 2, 3].map(vlan);
    const k = i % 10;
    if (!k) {
      p.zones.push({ id: `z${s}`, name: `Site ${s + 1}` });
      ids.forEach((id, n) => p.vlans.push({ id, name: `${['ADMIN', 'PROFS', 'ELEVES', 'SERVEURS'][n]}-${s + 1}`, network: `10.${n + a * 4}.${b}.0/24`, gateway: `10.${n + a * 4}.${b}.254` }));
      const model = routers[s % routers.length];
      const port = (n) => (model[0] === '4' ? `Gi0/0/${n}` : `Gi0/${n}`);
      const r = { ...base(`d${i}`, model, `R${s + 1}`), kind: 'router', zone: `z${s}`, interfaces: [], staticRoutes: [], defaultRoute: '',
        roas: { iface: port(0), vlanIds: ids, helperAddress: '', link: { deviceId: `d${i + 1}`, iface: s % 2 ? 'Gi1/1/1' : 'Gi0/1' } },
        dhcp: ids.slice(0, 3).map((vlanId, n) => ({ vlanId, dns: `10.3.${b}.10`, domainName: 'campus.lan', excluded: [{ from: `10.${n + a * 4}.${b}.1`, to: `10.${n + a * 4}.${b}.20` }] })),
        rip: { excluded: [], passive: [], defaultOriginate: s === 0 },
        acls: [{ id: `acl${s}`, type: 'extended', naming: 'numbered', number: 100 + (s % 90), name: '', rules: [
          { action: 'permit', protocol: 'tcp', src: { kind: 'net', cidr: `10.2.${b}.0/24` }, dst: { kind: 'host', ip: `10.3.${b}.10` }, port: 80, remark: 'Web interne' },
          { action: 'deny', protocol: 'ip', src: { kind: 'net', cidr: `10.2.${b}.0/24` }, dst: { kind: 'net', cidr: `10.0.${b}.0/24` }, port: null, remark: '' },
          { action: 'permit', protocol: 'ip', src: { kind: 'any' }, dst: { kind: 'any' }, port: null, remark: '' }] }],
        aclBindings: [{ aclId: `acl${s}`, iface: `${port(0)}.${vlan(2)}`, direction: 'in' }] };
      const link = p.devices[i - 10];
      if (link) {
        const q = (n) => (link.model[0] === '4' ? `Gi0/0/${n}` : `Gi0/${n}`);
        // Un modèle à deux ports ne tient qu'un voisin : la chaîne repart d'un routeur à trois ports.
        const free = ['4331', '2911'].includes(link.model) ? 1 : null;
        const back = free ?? 1;
        if (!link.interfaces.some((x) => x.iface === q(back))) {
          link.interfaces.push({ iface: q(back), ip: `172.16.${s}.1/30`, description: `Vers R${s + 1}`, link: { deviceId: r.id, iface: port(1) } });
          r.interfaces.push({ iface: port(1), ip: `172.16.${s}.2/30`, description: `Vers R${s}`, link: { deviceId: link.id, iface: q(back) } });
        }
      }
      p.devices.push(r);
      continue;
    }
    const model = k === 1 ? layer3[s % 2] : ['2960-24TT', '2960-24TT', '3560-24PS', '2960-24TT', '3650-24PS'][i % 5];
    const [front, up] = model[0] === '3' && model[1] === '6' ? ['Gi1/0/', 'Gi1/1/'] : ['Fa0/', 'Gi0/'];
    const sw = { ...base(`d${i}`, model, k === 1 ? `DSW${s + 1}` : `SW${s + 1}-${k - 1}`), kind: 'switch', zone: `z${s}`, vlanIds: ids, access: [], trunks: [],
      mgmt: { vlanId: ids[0], ip: `10.${a * 4}.${b}.${k + 1}/24`, defaultGateway: `10.${a * 4}.${b}.254` }, parkUnused: { vlanId: 999, name: 'Parking' } };
    if (model[0] === '3') sw.l3 = { ipRouting: false, svis: [], routedPorts: [], staticRoutes: [], defaultRoute: '', dhcp: [] };
    if (k === 1) {
      core = { id: sw.id, front, up };
      sw.trunks.push({ iface: `${up}1`, allowedVlans: ids, nativeVlan: 1, link: { deviceId: `d${i - 1}`, iface: p.devices[i - 1].roas.iface } });
    } else {
      p.devices[Number(core.id.slice(1))].trunks.push({ iface: `${core.front}${k}`, allowedVlans: ids, nativeVlan: 1, link: { deviceId: sw.id, iface: `${up}1` } });
      sw.trunks.push({ iface: `${up}1`, allowedVlans: ids, nativeVlan: 1, link: { deviceId: core.id, iface: `${core.front}${k}` } });
      sw.access.push({ ports: `${front}1-8`, vlanId: ids[1] }, { ports: `${front}9-20`, vlanId: ids[2] });
      if (k === 2) sw.access.push({ ports: `${front}21-22`, vlanId: ids[3] });
      for (let n = 1; n <= 20; n++) spots.push([n, sw.id, `${front}${n}`, `10.${n <= 8 ? 1 : 2}.${b}.${100 + n}`]);
    }
    p.devices.push(sw);
  }
  // Une machine par switch, puis une deuxième, etc.
  spots.sort((x, y) => x[0] - y[0]);
  for (const [n, on, iface, ip] of spots.slice(0, hosts)) {
    p.hosts.push({ id: `h${p.hosts.length}`, name: `PC-${p.hosts.length + 1}`, kind: n % 7 ? 'pc' : 'server', dhcp: n % 3 !== 0, ip: n % 3 ? '' : ip, dns: '', link: { deviceId: on, iface }, zone: p.devices[Number(on.slice(1))].zone });
  }
  if (!p.hosts.length) delete p.hosts;
  if (sites < 2) delete p.zones;
  return p;
}

const TEXTS = ['', ' ', 'Gi0/1', 'gi0/1', 'Fa0/1-10', 'Fa0/5', 'Fa0/99', 'Gi1/0/3', 'Vlan10', '10.0.0.1', '192.168.10.1/24', '192.168.10.0/24', '192.168.10.254', '10.0.0.1/30', '10.0.0.2/30', '0.0.0.0', '224.0.0.5', '127.0.0.1/8', '300.1.1.1',
  'Élève « test » ?', 'SW1', 'R1', '5 secret', 'mot de passe', 'x'.repeat(210), '10.0.0.0/8', '172.16.0.1/16', 'Gi0/0.10', 'a_b c'];
const NUMBERS = [0, 1, 10, 20, 30, 99, 100, 999, 1002, 1500, 4094, 4095, -1, 2.5, 80, 443];
/** Projet abîmé : n valeurs changées au hasard, à n'importe quelle profondeur. Même graine, même projet. */
export function mutate(project, seed, n, models) {
  const rnd = random(seed);
  const pick = (l) => l[Math.floor(rnd() * l.length)];
  const p = structuredClone(project);
  const ids = p.devices.map((d) => d.id);
  for (let i = 0; i < n; i++) {
    const spots = [];
    const walk = (o, path) => {
      for (const [k, v] of Object.entries(o)) {
        if (['app', 'schemaVersion'].includes(k)) continue;
        spots.push([o, k, v, path]);
        if (v && typeof v === 'object') walk(v, `${path}.${k}`);
      }
    };
    walk(p, '');
    const [o, k, v] = pick(spots);
    const list = Array.isArray(o);
    if (typeof v === 'boolean') o[k] = !v;
    else if (k === 'deviceId') o[k] = rnd() < 0.8 ? pick(ids) : 'perdu';
    else if (k === 'model') o[k] = rnd() < 0.9 ? pick(models) : 'inconnu';
    else if (k === 'id' || k === 'kind' || k === 'zone' || k === 'mode') { if (k === 'id' && typeof v === 'number') o[k] = pick(NUMBERS); }
    else if (typeof v === 'string') o[k] = pick(TEXTS);
    else if (typeof v === 'number') o[k] = rnd() < 0.9 ? pick(NUMBERS) : null;
    else if (list && v && typeof v === 'object') { if (rnd() < 0.5) o.splice(Number(k), 1); else if (!v.hostname && !(v.kind === 'pc' || v.kind === 'server')) o.splice(Number(k), 0, structuredClone(v)); }
    else if (Array.isArray(v)) { if (rnd() < 0.3 && k !== 'devices') o[k] = []; else if (v.length > 1) v.reverse(); }
    else if (v && !list && rnd() < 0.5 && !['security', 'ssh', 'src', 'dst'].includes(k)) delete o[k];
  }
  return p;
}

/** Fonctions pures d'une version construite (« ref » ou « new »), hors du navigateur. */
export async function loadCore(name) {
  if (!globalThis.window) {
    const { JSDOM } = await import('jsdom');
    const { window } = new JSDOM('<!DOCTYPE html><body></body>', { url: 'http://localhost/' });
    for (const k of ['window', 'document', 'localStorage', 'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Element', 'Node', 'Text', 'Comment']) globalThis[k] = k === 'window' ? window : window[k];
  }
  return import(new URL(`./out/${name}/core.js`, import.meta.url));
}
