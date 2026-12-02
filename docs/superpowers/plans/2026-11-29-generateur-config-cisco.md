# Générateur de configurations Cisco (Koala) — Plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Une application web hors ligne qui génère des configurations Cisco IOS commentées, à partir d'un plan d'adressage partagé (avec assistant VLSM) et d'une liste d'équipements (switchs 2960, routeurs 1941/2911/4321).

**Architecture:** Toute la logique est faite de modules TypeScript purs et testés : `addressing` (IP, VLSM), `model`, `catalog`, `generators/cisco-ios`, `validation` et `persistence`. L'interface Svelte 5 ne fait que lire et modifier un objet `Project` et afficher ce que les modules purs renvoient. La compilation produit un site PWA (`dist/`) et un fichier HTML unique (`dist-single/index.html`).

**Tech Stack:** Node 26, Vite, Svelte 5 (runes), TypeScript strict, Vitest, @testing-library/svelte + jsdom, vite-plugin-pwa, vite-plugin-singlefile.

**Spec:** `docs/superpowers/specs/2026-11-29-generateur-config-cisco-design.md`

## Global Constraints

- Identifiants du code en anglais ; **tous les textes visibles (UI, alertes, commentaires `!`) en français**.
- **Aucun appel réseau** dans `src/` : ni `fetch`, ni `XMLHttpRequest`, ni `sendBeacon`, ni `WebSocket`, ni police ou CDN externe (verrouillé par un test en tâche 13).
- La sortie est collable telle quelle : elle commence par `enable` / `configure terminal`, les blocs de config suivent, puis `end`, puis les blocs exec (`write memory`). Les commentaires sont des lignes commençant par `!`.
- Interfaces écrites en **nom complet** dans la sortie (`FastEthernet0/1`, `GigabitEthernet0/0/0`). Saisie et catalogue en nom court (`Fa0/1`, `Gi0/0/0`).
- Packet Tracer 8.6 à 8.9 et IOS réel : si les syntaxes diffèrent, on génère la forme acceptée par les deux, sinon la forme Packet Tracer avec l'équivalent IOS en commentaire.
- Mots de passe : jamais dans le localStorage. Dans le fichier `.json`, seulement si la case « inclure les mots de passe » est cochée. Un champ de mot de passe vide n'est jamais remplacé par une valeur factice : la commande est omise et la validation lève l'erreur `password-empty`. *(Arbitrage : la spec dit « avertissement » en 5.4 et « erreur » en 5.6 ; on retient l'erreur partout, plus simple et plus sûr.)*
- Fonctions de `generators/` et `validation/` : pures, ne lèvent **jamais** d'exception, même sur un projet incohérent (elles sautent ce qui est inutilisable ; la validation le signale).
- TypeScript `strict: true`. `npm run check` (svelte-check) et `npm test` passent à la fin de chaque tâche.

## Review Focus

1. **Adresse mal saisie** (`192.168.1`, `300.1.1.1/24`, `10.0.0.0/33`, champ vide) : pas de plantage, une alerte `ip-invalid` qui nomme le champ, et la ligne de config concernée omise. Test en tâche 7 + tâche 5.
2. **Texte libre qui casse l'IOS** : nom de VLAN avec espaces ou accents (« Salle profs », « Élèves »), bannière qui contient `#`, hostname avec espace. La sortie doit rester acceptée par l'IOS. Tests en tâche 4.
3. **Fichier projet invalide** (pas du JSON, JSON d'autre chose, `schemaVersion` futur) : message clair en français, projet courant intact. Test en tâche 8.
4. **Références orphelines** : VLAN supprimé du plan mais encore utilisé par un port, ou équipement supprimé alors qu'il est la cible d'un lien. Alerte, pas de plantage, et le générateur ignore la référence. Test en tâche 7.
5. **VLSM aux limites** : 0 hôte ou valeur négative, 1 hôte (→ /30 minimum), besoin qui remplit exactement le réseau (pas d'erreur), dépassement d'une seule adresse (erreur avec le nombre exact d'adresses manquantes). Tests en tâche 2.

---

## Structure des fichiers

```
package.json, vite.config.ts, tsconfig.json, svelte.config.js, index.html
src/
  main.ts                        montage Svelte
  App.svelte                     écran d'accueil ou espace de travail
  addressing/ip.ts               parse/format IP, masques, appartenance, chevauchement
  addressing/vlsm.ts             calcul VLSM + export texte du tableau
  model/types.ts                 types Project, Device, Vlan…
  model/factories.ts             newProject, newSwitch, newRouter, ids
  catalog/models.ts              modèles Cisco, noms d'interfaces, lignes VTY
  catalog/ports.ts               expandPortSpec, groupContiguous, fullIfaceName
  generators/types.ts            Block, BlockId
  generators/render.ts           renderConfig(blocks, {comments})
  generators/sanitize.ts         toIosWord, pickBannerDelimiter
  generators/cisco-ios/explanations.ts   titres + textes pédagogiques
  generators/cisco-ios/common.ts         blocs base/sécurité/ssh/vty/save
  generators/cisco-ios/switch.ts
  generators/cisco-ios/router.ts         + defaultExclusions
  generators/cisco-ios/index.ts          generateDevice(project, device)
  validation/types.ts            Alert
  validation/index.ts            validateProject(project)
  validation/rules/*.ts          une famille de règles par fichier
  persistence/file.ts            serializeProject, parseProjectFile
  persistence/draft.ts           saveDraft, loadDraft (sans mots de passe)
  ui/state.svelte.ts             état global (runes)
  ui/*.svelte                    composants
tests/                           miroir de src/ (*.test.ts)
tests/reference/                 projets types + sorties attendues
```

---

### Task 1: Socle du projet + utilitaires IP

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `svelte.config.js`, `index.html`, `src/main.ts`, `src/App.svelte` (placeholder « Koala »), `.gitignore` (`node_modules`, `dist`, `dist-single`)
- Create: `src/addressing/ip.ts`
- Test: `tests/addressing/ip.test.ts`

**Interfaces:**
- Produces:
  - `type Cidr = { network: number; prefix: number }` (network = entier non signé 32 bits)
  - `parseIp(s: string): number | null`
  - `formatIp(n: number): string`
  - `parseCidr(s: string): { ip: number; prefix: number } | null` (accepte une adresse hôte, ex. `192.168.1.5/24`)
  - `networkOf(ip: number, prefix: number): number`
  - `broadcastOf(network: number, prefix: number): number`
  - `prefixToMask(prefix: number): string` (`24` → `"255.255.255.0"`)
  - `inNetwork(ip: number, network: number, prefix: number): boolean`
  - `overlaps(a: Cidr, b: Cidr): boolean`

- [ ] **Step 1: Initialiser le projet sans écraser `docs/`.** N'utilise **pas** `npm create vite` (il veut un dossier vide). Écris `package.json` à la main (`"name": "koala"`, `"type": "module"`, `"private": true`), avec les scripts `dev: vite`, `build: vite build && vite build --mode single`, `preview: vite preview`, `test: vitest run`, `check: svelte-check --tsconfig ./tsconfig.json`. Puis lance : `npm i -D vite svelte @sveltejs/vite-plugin-svelte typescript svelte-check vitest jsdom @testing-library/svelte @tsconfig/svelte`. Vitest : `environment: 'jsdom'`, `include: ['tests/**/*.test.ts']`.

- [ ] **Step 2: Écrire le test qui échoue**

```ts
import { describe, it, expect } from 'vitest';
import { parseIp, formatIp, parseCidr, networkOf, broadcastOf, prefixToMask, inNetwork, overlaps } from '../../src/addressing/ip';

describe('ip', () => {
  it('parse et formate', () => {
    expect(formatIp(parseIp('192.168.1.10')!)).toBe('192.168.1.10');
    expect(parseIp('192.168.1')).toBeNull();
    expect(parseIp('300.1.1.1')).toBeNull();
    expect(parseIp('')).toBeNull();
    expect(parseIp('01.2.3.4')).toBeNull();
  });
  it('parse un CIDR', () => {
    expect(parseCidr('10.0.0.0/33')).toBeNull();
    expect(parseCidr('10.0.0.0')).toBeNull();
    const c = parseCidr('192.168.1.5/24')!;
    expect(formatIp(networkOf(c.ip, c.prefix))).toBe('192.168.1.0');
    expect(formatIp(broadcastOf(networkOf(c.ip, c.prefix), 24))).toBe('192.168.1.255');
  });
  it('masques', () => {
    expect(prefixToMask(24)).toBe('255.255.255.0');
    expect(prefixToMask(30)).toBe('255.255.255.252');
    expect(prefixToMask(0)).toBe('0.0.0.0');
    expect(prefixToMask(32)).toBe('255.255.255.255');
  });
  it('appartenance et chevauchement', () => {
    const n = parseIp('192.168.1.0')!;
    expect(inNetwork(parseIp('192.168.1.200')!, n, 24)).toBe(true);
    expect(inNetwork(parseIp('192.168.2.1')!, n, 24)).toBe(false);
    expect(overlaps({ network: n, prefix: 24 }, { network: parseIp('192.168.1.128')!, prefix: 25 })).toBe(true);
    expect(overlaps({ network: n, prefix: 25 }, { network: parseIp('192.168.1.128')!, prefix: 25 })).toBe(false);
  });
});
```

- [ ] **Step 3: Lancer `npm test`.** Attendu : FAIL (module introuvable).
- [ ] **Step 4: Implémenter `src/addressing/ip.ts`.** Utilise de l'arithmétique non signée (`>>> 0`) et refuse les octets avec un zéro en tête.
- [ ] **Step 5: Lancer `npm test` puis `npm run check`.** Attendu : PASS, 0 erreur. Vérifier aussi que `npm run dev` affiche « Koala ».
- [ ] **Step 6: Commit** : `git add -A && git commit -m "feat: socle Vite/Svelte et utilitaires IP"`

---

### Task 2: Moteur VLSM

**Files:**
- Create: `src/addressing/vlsm.ts`
- Test: `tests/addressing/vlsm.test.ts`

**Interfaces:**
- Consumes: Task 1 (`parseCidr`, `networkOf`, `formatIp`, `prefixToMask`)
- Produces:
  - `type VlsmRequest = { label: string; hosts: number; kind: 'vlan' | 'link'; vlanId?: number }`
  - `type VlsmRow = { label: string; kind: 'vlan'|'link'; vlanId?: number; hostsWanted: number; blockSize: number; prefix: number; mask: string; network: string; firstUsable: string; lastUsable: string; broadcast: string; gateway: string; wasted: number; usagePct: number; nearlyFull: boolean }`
  - `type VlsmError = { code: 'base-invalid' } | { code: 'base-misaligned'; suggestion: string } | { code: 'hosts-invalid'; label: string } | { code: 'overflow'; missing: number }`
  - `computeVlsm(base: string, requests: VlsmRequest[], gateway: 'first' | 'last'): { rows: VlsmRow[]; errors: VlsmError[] }`
  - `vlsmTableText(rows: VlsmRow[]): string`

- [ ] **Step 1: Écrire le test qui échoue**

```ts
import { describe, it, expect } from 'vitest';
import { computeVlsm, vlsmTableText } from '../../src/addressing/vlsm';

const reqs = [
  { label: 'Profs', hosts: 50, kind: 'vlan' as const, vlanId: 20 },
  { label: 'Élèves', hosts: 100, kind: 'vlan' as const, vlanId: 10 },
  { label: 'R1-R2', hosts: 2, kind: 'link' as const },
  { label: 'Admin', hosts: 20, kind: 'vlan' as const, vlanId: 30 },
];

describe('computeVlsm', () => {
  it('trie du plus grand au plus petit et attribue à la suite', () => {
    const { rows, errors } = computeVlsm('192.168.1.0/24', reqs, 'first');
    expect(errors).toEqual([]);
    expect(rows.map(r => [r.label, r.network, r.prefix, r.gateway])).toEqual([
      ['Élèves', '192.168.1.0', 25, '192.168.1.1'],
      ['Profs', '192.168.1.128', 26, '192.168.1.129'],
      ['Admin', '192.168.1.192', 27, '192.168.1.193'],
      ['R1-R2', '192.168.1.224', 30, '192.168.1.225'],
    ]);
    expect(rows[0]).toMatchObject({ mask: '255.255.255.128', blockSize: 128, lastUsable: '192.168.1.126', broadcast: '192.168.1.127', wasted: 26 });
  });
  it('passerelle en dernière adresse utilisable', () => {
    expect(computeVlsm('192.168.1.0/24', reqs, 'last').rows[0].gateway).toBe('192.168.1.126');
  });
  it('1 hôte donne un /30 minimum', () => {
    expect(computeVlsm('10.0.0.0/24', [{ label: 'x', hosts: 1, kind: 'vlan' }], 'first').rows[0].prefix).toBe(30);
  });
  it('remplissage exact : pas d\'erreur', () => {
    const r = computeVlsm('10.0.0.0/24', [{ label: 'a', hosts: 126, kind: 'vlan' }, { label: 'b', hosts: 126, kind: 'vlan' }], 'first');
    expect(r.errors).toEqual([]);
  });
  it('dépassement : nombre exact d\'adresses manquantes', () => {
    const r = computeVlsm('10.0.0.0/24', [{ label: 'a', hosts: 200, kind: 'vlan' }, { label: 'b', hosts: 60, kind: 'vlan' }], 'first');
    expect(r.errors).toContainEqual({ code: 'overflow', missing: 64 });
  });
  it('hôtes invalides et base mal alignée', () => {
    expect(computeVlsm('10.0.0.0/24', [{ label: 'z', hosts: 0, kind: 'vlan' }], 'first').errors).toContainEqual({ code: 'hosts-invalid', label: 'z' });
    expect(computeVlsm('192.168.1.5/24', reqs, 'first').errors).toContainEqual({ code: 'base-misaligned', suggestion: '192.168.1.0/24' });
    expect(computeVlsm('abc', reqs, 'first').errors).toContainEqual({ code: 'base-invalid' });
  });
  it('alerte > 90 % sauf pour les liaisons', () => {
    const r = computeVlsm('10.0.0.0/24', [{ label: 'plein', hosts: 60, kind: 'vlan' }, { label: 'l', hosts: 2, kind: 'link' }], 'first');
    expect(r.rows.find(x => x.label === 'plein')!.nearlyFull).toBe(true);
    expect(r.rows.find(x => x.label === 'l')!.nearlyFull).toBe(false);
  });
  it('export texte contient en-têtes et lignes', () => {
    const t = vlsmTableText(computeVlsm('192.168.1.0/24', reqs, 'first').rows);
    expect(t).toContain('Hôtes demandés');
    expect(t).toContain('192.168.1.128/26');
  });
});
```

- [ ] **Step 2: Lancer `npm test -- vlsm`.** Attendu : FAIL.
- [ ] **Step 3: Implémenter `computeVlsm`.** Règles :
  - `blockSize` = plus petite puissance de 2 ≥ `hosts + 2`, avec un minimum de 4.
  - Tri stable par `hosts` décroissant.
  - `missing` = somme des `blockSize` − taille du réseau de départ.
  - `usagePct` = `hostsWanted / (blockSize − 2) * 100`. `nearlyFull` = `kind === 'vlan' && usagePct > 90`.
  - Si une erreur bloquante existe (`base-invalid`, `base-misaligned`, `hosts-invalid`, `overflow`), `rows` est vide.
  - `vlsmTableText` produit un tableau aligné en espaces. Colonnes : Nom | Hôtes demandés | Taille | Réseau/CIDR | Masque | 1re utilisable | Dernière utilisable | Broadcast | Perdues.
- [ ] **Step 4: Lancer `npm test`.** Attendu : PASS.
- [ ] **Step 5: Commit** : `git commit -am "feat: moteur VLSM"` (ajoute les fichiers avant).

---

### Task 3: Modèle de données, catalogue et ports

**Files:**
- Create: `src/model/types.ts`, `src/model/factories.ts`, `src/catalog/models.ts`, `src/catalog/ports.ts`
- Test: `tests/catalog/ports.test.ts`, `tests/model/factories.test.ts`

**Interfaces:**
- Produces (`src/model/types.ts`, à recopier exactement) :

```ts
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
export type RouterIface = { iface: string; ip: string; description: string; link?: LinkRef };
export type DhcpPool = { vlanId: number; dns: string; domainName: string; excluded: { from: string; to: string }[] };
export type RouterDevice = DeviceBase & {
  kind: 'router'; interfaces: RouterIface[];
  roas?: { iface: string; vlanIds: number[]; nativeVlan?: number; helperAddress: string; link?: LinkRef };
  staticRoutes: { network: string; nextHop: string }[]; defaultRoute: string; dhcp: DhcpPool[];
};
export type Device = SwitchDevice | RouterDevice;
export type Project = { app: 'koala'; schemaVersion: 1; name: string; mode: 'project' | 'single'; vlans: Vlan[]; devices: Device[] };
```

- Produces (`src/catalog/models.ts`) : `type DeviceModel = { key: string; label: string; kind: 'switch' | 'router'; interfaces: string[]; vtyRange: '0 4' | '0 15' }`, `MODELS: DeviceModel[]`, `getModel(key: string): DeviceModel | undefined`. Contenu minimal :
  - `2960-24TT` (switch) : Fa0/1–24, Gi0/1–2, `vtyRange: '0 15'`.
  - `1941` : Gi0/0–1, `0 4`.
  - `2911` : Gi0/0–2, `0 4`.
  - `4321` : Gi0/0/0–1, `0 4`.
- Produces (`src/catalog/ports.ts`) :
  - `expandPortSpec(spec: string): string[] | null` (`"Fa0/1-3"` → `['Fa0/1','Fa0/2','Fa0/3']`, `"Gi0/0/1"` → `['Gi0/0/1']`, et `null` si invalide ou si fin < début)
  - `fullIfaceName(short: string): string` (`Fa` → `FastEthernet`, `Gi` → `GigabitEthernet`)
  - `rangeCommand(spec: string): string` (`"Fa0/1-10"` → `"interface range FastEthernet0/1 - 10"`, `"Fa0/5"` → `"interface FastEthernet0/5"`)
  - `groupContiguous(ifaces: string[]): string[]` (`['Fa0/11',…,'Fa0/24','Gi0/2']` → `['Fa0/11-24','Gi0/2']`)
- Produces (`src/model/factories.ts`) : `newProject(name: string, mode: 'project' | 'single'): Project`, `newSwitch(model?: string): SwitchDevice`, `newRouter(model?: string): RouterDevice`, `newId(): string` (via `crypto.randomUUID()`). Défauts : hostname `SW1` / `R1`, `noDomainLookup`, `loggingSync`, `save` et `encryptPasswords` à `true`, SSH désactivé, `modulus: 2048`, mots de passe vides, `domainName: 'lab.local'`, `username: 'admin'`. Modèle par défaut : `2960-24TT` / `2911`.

- [ ] **Step 1: Écrire les tests qui échouent.** Ils couvrent les exemples de `expandPortSpec`, `rangeCommand` et `groupContiguous` ci-dessus, plus `expandPortSpec('Fa0/10-2') === null` et `expandPortSpec('Xx0/1') === null`. Pour les factories : `newProject('TP', 'single')` a `app: 'koala'`, `schemaVersion: 1`, `mode: 'single'`, et des listes `vlans` et `devices` vides. `newSwitch().security.enableSecret === ''`.
- [ ] **Step 2: Lancer les tests.** Attendu : FAIL.
- [ ] **Step 3: Implémenter les 4 fichiers.** Regex des ports : `/^(Fa|Gi)((?:\d+\/)+)(\d+)(?:-(\d+))?$/`.
- [ ] **Step 4: `npm test && npm run check`.** Attendu : PASS.
- [ ] **Step 5: Commit** : `feat: modèle de données, catalogue Cisco et ports`

---

### Task 4: Blocs, rendu et nettoyage des textes, bloc commun

**Files:**
- Create: `src/generators/types.ts`, `src/generators/render.ts`, `src/generators/sanitize.ts`, `src/generators/cisco-ios/explanations.ts`, `src/generators/cisco-ios/common.ts`
- Test: `tests/generators/render.test.ts`, `tests/generators/sanitize.test.ts`, `tests/generators/common.test.ts`

**Interfaces:**
- Consumes: Task 3 (types, `getModel`)
- Produces:
  - `type BlockId = 'base'|'security'|'ssh'|'vty'|'vlans'|'access'|'trunks'|'unused'|'mgmt'|'interfaces'|'roas'|'routes'|'dhcp'|'save'`
  - `type Block = { id: BlockId; title: string; explanation: string; lines: string[]; mode: 'config' | 'exec' }`
  - `renderConfig(blocks: Block[], opts: { comments: boolean }): string`
  - `toIosWord(s: string, maxLen: number): string`
  - `pickBannerDelimiter(text: string): string`
  - `EXPLANATIONS: Record<BlockId, { title: string; text: string }>`
  - `commonBlocks(device: Device): { head: Block[]; vty: Block; save: Block | null }`. `head` = `base`, `security`, puis `ssh` **seulement si SSH est activé**. `save` vaut `null` si `device.save` est faux. Ordre d'utilisation par les générateurs : `head`, blocs spécifiques, `vty`, puis `save` (exec).

- [ ] **Step 1: Écrire les tests qui échouent**

```ts
// render
const b = (id: any, lines: string[], mode: 'config'|'exec' = 'config') => ({ id, title: 'T '+id, explanation: 'Explication '+id, lines, mode });
it('sans commentaires : aucune ligne "!"', () => {
  expect(renderConfig([b('base', ['hostname SW1']), b('save', ['write memory'], 'exec')], { comments: false }))
    .toBe('enable\nconfigure terminal\nhostname SW1\nend\nwrite memory\n');
});
it('avec commentaires : titre et explication en lignes "!"', () => {
  const out = renderConfig([b('base', ['hostname SW1'])], { comments: true });
  expect(out).toContain('! === T base ===\n! Explication base\nhostname SW1\n!');
  expect(out.split('\n').filter(l => l && !l.startsWith('!')).slice(0, 2)).toEqual(['enable', 'configure terminal']);
});
it('les blocs vides ne sont pas écrits', () => { expect(renderConfig([b('vlans', [])], { comments: true })).not.toContain('T vlans'); });

// sanitize
expect(toIosWord('Salle profs', 32)).toBe('Salle_profs');
expect(toIosWord('Élèves', 32)).toBe('Eleves');
expect(toIosWord('a#b c!', 32)).toBe('ab_c');
expect(toIosWord('x'.repeat(40), 32)).toHaveLength(32);
expect(pickBannerDelimiter('Accès réservé')).toBe('#');
expect(pickBannerDelimiter('Salle #3')).not.toBe('#');

// common
const sw = newSwitch(); sw.hostname = 'SW 1'; sw.motd = 'Accès #réservé';
sw.security.enableSecret = 'cisco'; sw.security.consolePassword = 'con'; sw.security.vtyPassword = 'vty';
const { head, vty, save } = commonBlocks(sw);
const lines = head.flatMap(x => x.lines);
expect(lines).toContain('hostname SW_1');
expect(lines).toContain('no ip domain-lookup');
expect(lines.find(l => l.startsWith('banner motd'))).toMatch(/^banner motd (\S)Accès #réservé\1$/);
expect(lines.find(l => l.startsWith('banner motd'))![12]).not.toBe('#');
expect(lines).toEqual(expect.arrayContaining(['enable secret cisco', 'service password-encryption', 'line console 0', ' password con', ' login', ' logging synchronous', ' exit']));
expect(vty.lines).toEqual(['line vty 0 15', ' password vty', ' login', ' exit']);
expect(save!.lines).toEqual(['write memory']);
// SSH activé
sw.security.ssh = { enabled: true, domainName: 'lab.local', username: 'admin', userSecret: 's3', modulus: 2048 };
const c2 = commonBlocks(sw);
expect(c2.head.find(x => x.id === 'ssh')!.lines).toEqual(['ip domain-name lab.local', 'username admin secret s3', 'crypto key generate rsa general-keys modulus 2048', 'ip ssh version 2']);
expect(c2.vty.lines).toEqual(['line vty 0 15', ' login local', ' transport input ssh', ' exit']);
// mot de passe vide : commande omise, aucune valeur factice
sw.security.enableSecret = '';
expect(commonBlocks(sw).head.flatMap(x => x.lines).some(l => l.startsWith('enable secret'))).toBe(false);
```

- [ ] **Step 2: Lancer les tests.** Attendu : FAIL.
- [ ] **Step 3: Implémenter.**
  - `renderConfig` : avec commentaires, l'explication est découpée à 76 caractères, chaque ligne préfixée par `"! "`, et chaque bloc se termine par une ligne `!`. Ordre : `enable`, `configure terminal`, blocs `config`, `end`, blocs `exec`, puis un saut de ligne final.
  - `toIosWord` : NFD, suppression des diacritiques, espaces → `_`, on ne garde que `[A-Za-z0-9_.-]`, puis troncature.
  - `pickBannerDelimiter` : premier caractère de `['#','^','$','%','~']` absent du texte.
  - La bannière tient sur une seule ligne : les retours à la ligne de la bannière sont remplacés par des espaces.
  - `vtyRange` vient de `getModel(device.model)`, avec `'0 4'` si le modèle est inconnu.
  - Hostname : `toIosWord(…, 63)`.
- [ ] **Step 4: Rédiger `EXPLANATIONS`.** Une entrée par `BlockId`, 1 à 3 phrases qui disent **pourquoi** la commande existe (spec 5.7). L'entrée `security` reprend l'exemple de la spec sur le type 7. L'entrée `ssh` dit que Telnet circule en clair, et que la clé RSA doit faire au moins 768 bits pour SSH v2.
- [ ] **Step 5: `npm test && npm run check`.** Attendu : PASS.
- [ ] **Step 6: Commit** : `feat: rendu des blocs, nettoyage IOS et bloc commun`

---

### Task 5: Générateur switch

**Files:**
- Create: `src/generators/cisco-ios/switch.ts`, `src/generators/cisco-ios/index.ts`
- Test: `tests/generators/switch.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 3, 4
- Produces: `generateSwitch(project: Project, sw: SwitchDevice): Block[]` et `generateDevice(project: Project, device: Device): Block[]` (délègue selon `kind`, le routeur arrive en tâche 6 ; en attendant, `generateDevice` renvoie les blocs communs pour un routeur)

- [ ] **Step 1: Écrire les tests qui échouent.** Projet : VLAN 10 « Élèves » `192.168.10.0/24` passerelle `.1`, VLAN 20 « Salle profs » `192.168.20.0/24`, et VLAN 99 « Natif » sans réseau (`network: ''`). Switch 2960 avec `vlanIds [10,20,99]`, accès `Fa0/1-10 → 10` et `Fa0/11-20 → 20`, trunk `Gi0/1` (autorisés `[10,20]`, natif `99`), mgmt `{ vlanId: 10, ip: '192.168.10.2/24', defaultGateway: '192.168.10.1' }`, et `parkUnused { vlanId: 999, name: 'Poubelle' }`. On vérifie les lignes de chaque bloc :

```ts
expect(lines('vlans')).toEqual(['vlan 10', ' name Eleves', ' exit', 'vlan 20', ' name Salle_profs', ' exit', 'vlan 99', ' name Natif', ' exit']);
expect(lines('access')).toEqual([
  'interface range FastEthernet0/1 - 10', ' switchport mode access', ' switchport access vlan 10', ' exit',
  'interface range FastEthernet0/11 - 20', ' switchport mode access', ' switchport access vlan 20', ' exit']);
expect(lines('trunks')).toEqual(['interface GigabitEthernet0/1', ' switchport mode trunk', ' switchport trunk native vlan 99', ' switchport trunk allowed vlan 10,20,99', ' exit']);
expect(lines('unused')).toEqual([
  'vlan 999', ' name Poubelle', ' exit',
  'interface range FastEthernet0/21 - 24', ' switchport mode access', ' switchport access vlan 999', ' shutdown', ' exit',
  'interface GigabitEthernet0/2', ' switchport mode access', ' switchport access vlan 999', ' shutdown', ' exit']);
expect(lines('mgmt')).toEqual(['interface vlan 10', ' ip address 192.168.10.2 255.255.255.0', ' no shutdown', ' exit', 'ip default-gateway 192.168.10.1']);
expect(blocks.map(b => b.id)).toEqual(['base','security','vlans','access','trunks','unused','mgmt','vty','save']);
```

  Ajouter deux tests :
  - **Robustesse (Review Focus 1 et 4)** : mgmt avec `ip: '192.168.10'` → le bloc `mgmt` ne contient pas de ligne `ip address`, et rien ne plante. Port d'accès vers le VLAN 42, absent du plan → ignoré, sans exception.
  - **VLAN natif** : si le VLAN natif n'est ni dans le plan ni dans `vlanIds`, il est créé avec ` name NATIF`.
- [ ] **Step 2: Lancer les tests.** Attendu : FAIL.
- [ ] **Step 3: Implémenter `generateSwitch`.**
  - Ordre des blocs : `head`, `vlans`, `access`, `trunks`, `unused`, `mgmt`, `vty`, `save`.
  - Liste `allowed vlan` : autorisés ∪ natif, triée.
  - Ports inutilisés = interfaces du modèle − ports d'accès développés − trunks.
  - Les blocs sans ligne restent dans le tableau : `renderConfig` les ignore. *(Le test sur les `id` porte sur une configuration où tous les blocs sont remplis.)*
- [ ] **Step 4: `npm test && npm run check`.** Attendu : PASS.
- [ ] **Step 5: Commit** : `feat: générateur de configuration switch`

---

### Task 6: Générateur routeur (interfaces, router-on-a-stick, routes, DHCP)

**Files:**
- Create: `src/generators/cisco-ios/router.ts`
- Modify: `src/generators/cisco-ios/index.ts` (brancher `generateRouter`)
- Test: `tests/generators/router.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 3, 4
- Produces: `generateRouter(project: Project, r: RouterDevice): Block[]` et `defaultExclusions(vlan: Vlan): { from: string; to: string }[]`

- [ ] **Step 1: Écrire les tests qui échouent.** Projet : VLAN 10 `192.168.10.0/24` gw `.1`, VLAN 20 `192.168.20.0/24` gw `.254`, VLAN 99 natif sans réseau. Routeur 2911 configuré ainsi :
  - interface `Gi0/1` : IP `10.0.0.1/30`, description `Vers R2` ;
  - `roas { iface: 'Gi0/0', vlanIds: [10, 20], nativeVlan: 99, helperAddress: '' }` ;
  - route statique `172.16.0.0/16 via 10.0.0.2`, route par défaut `10.0.0.2` ;
  - DHCP pour le VLAN 10 (dns `8.8.8.8`, domaine `lab.local`, exclusions par défaut).

  Assertions :

```ts
expect(lines('interfaces')).toEqual(['interface GigabitEthernet0/1', ' description Vers R2', ' ip address 10.0.0.1 255.255.255.252', ' no shutdown', ' exit']);
expect(lines('roas')).toEqual([
  'interface GigabitEthernet0/0', ' no shutdown', ' exit',
  'interface GigabitEthernet0/0.10', ' description VLAN 10', ' encapsulation dot1Q 10', ' ip address 192.168.10.1 255.255.255.0', ' exit',
  'interface GigabitEthernet0/0.20', ' description VLAN 20', ' encapsulation dot1Q 20', ' ip address 192.168.20.254 255.255.255.0', ' exit',
  'interface GigabitEthernet0/0.99', ' description VLAN 99 natif', ' encapsulation dot1Q 99 native', ' exit']);
expect(lines('routes')).toEqual(['ip route 172.16.0.0 255.255.0.0 10.0.0.2', 'ip route 0.0.0.0 0.0.0.0 10.0.0.2']);
expect(defaultExclusions(vlan10)).toEqual([{ from: '192.168.10.1', to: '192.168.10.10' }]);
expect(defaultExclusions(vlan20)).toEqual([{ from: '192.168.20.1', to: '192.168.20.10' }, { from: '192.168.20.254', to: '192.168.20.254' }]);
expect(lines('dhcp')).toEqual([
  'ip dhcp excluded-address 192.168.10.1 192.168.10.10',
  'ip dhcp pool VLAN10', ' network 192.168.10.0 255.255.255.0', ' default-router 192.168.10.1', ' dns-server 8.8.8.8', ' domain-name lab.local', ' exit']);
```

  Ajouter ces tests :
  - Avec `helperAddress: '192.168.1.5'`, chaque sous-interface a ` ip helper-address 192.168.1.5`.
  - Un pool DHCP pour un VLAN sans passerelle n'est pas généré, sans exception.
  - Une exclusion dont `from === to` produit `ip dhcp excluded-address X`, avec une seule adresse.
- [ ] **Step 2: Lancer les tests.** Attendu : FAIL.
- [ ] **Step 3: Implémenter.**
  - Ordre des blocs : `head`, `interfaces`, `roas`, `dhcp`, `routes`, `vty`, `save`.
  - `defaultExclusions` : de la 1re utilisable à la 1re + 9, bornée à la dernière utilisable. Si la passerelle est hors de cette plage, on ajoute une exclusion pour elle seule.
  - Une description vide n'émet pas de ligne.
  - Une route dont le réseau ou le next-hop est invalide est omise.
- [ ] **Step 4: `npm test && npm run check`.** Attendu : PASS.
- [ ] **Step 5: Commit** : `feat: générateur de configuration routeur avec ROAS et DHCP`

---

### Task 7: Contrôles de cohérence

**Files:**
- Create: `src/validation/types.ts`, `src/validation/index.ts`, `src/validation/rules/plan.ts`, `rules/devices.ts`, `rules/links.ts`, `rules/gateways.ts`, `rules/dhcp.ts`, `rules/security.ts`
- Test: `tests/validation/*.test.ts` (un fichier par famille de règles)

**Interfaces:**
- Consumes: Tasks 1, 3, 4 (`toIosWord`), 5–6 (`generateDevice`, pour les tests de robustesse)
- Produces:
  - `type Alert = { level: 'error' | 'warning'; code: AlertCode; message: string; deviceId?: string; field?: string }`
  - `validateProject(p: Project): Alert[]` (concatène toutes les règles)

Codes et niveaux à implémenter (message en français, qui nomme l'équipement et le champ) :

| Code | Niveau | Condition |
|---|---|---|
| `ip-invalid` | error | Adresse ou CIDR non vide mais illisible (réseau de VLAN, passerelle, mgmt, interface, route, helper, DNS, exclusion) |
| `vlan-id-invalid` | error | id hors de 1–4094, ou dans 1002–1005 |
| `vlan-duplicate` | error | Deux VLANs du plan avec le même id |
| `network-overlap` | error | Deux réseaux du plan qui se chevauchent |
| `gateway-outside-network` | error | Passerelle hors du réseau de son VLAN |
| `ip-duplicate` | error | Même IP utilisée deux fois (passerelles, mgmt, interfaces routeur) |
| `hostname-invalid` | warning | Hostname modifié par `toIosWord` ou qui ne commence pas par une lettre |
| `iface-unknown` | error | Interface absente du modèle (accès, trunk, interface routeur, ROAS) |
| `iface-used-twice` | error | Même interface utilisée deux fois sur un équipement, y compris ROAS + IP sur la même |
| `vlan-not-in-plan` | error | Port d'accès, trunk, mgmt, ROAS ou DHCP qui référence un VLAN absent du plan |
| `vlan-not-on-switch` | error | Port d'accès vers un VLAN absent de `vlanIds` du switch |
| `roas-vlan-no-gateway` | error | VLAN coché sur un ROAS sans passerelle |
| `gateway-unserved` | warning | VLAN avec passerelle qu'aucun routeur ne dessert (seulement si le projet a au moins un routeur) |
| `gateway-served-twice` | error | VLAN desservi par deux routeurs |
| `mgmt-gateway-outside` | error | `defaultGateway` du switch hors du réseau de l'IP mgmt |
| `link-target-missing` | error | Lien vers un équipement ou une interface qui n'existe pas |
| `link-not-reciprocal` | warning | A → B mais B ne pointe pas vers A |
| `link-mask-mismatch` | warning | Lien décrit dont les deux bouts ont une adresse et des masques différents (ajout v2) |
| `link-native-mismatch` | error | Deux trunks reliés avec un VLAN natif différent (trunk ↔ trunk, ou trunk ↔ ROAS) |
| `link-allowed-mismatch` | warning | Deux trunks reliés avec des VLANs autorisés différents |
| `password-empty` | error | `enableSecret`, `consolePassword`, ou `vtyPassword` (si SSH désactivé), ou `userSecret` (si SSH activé) vide |
| `ssh-incomplete` | error | SSH activé sans `domainName` ou sans `username` |
| `dhcp-pool-no-gateway` | error | Pool pour un VLAN sans passerelle |
| `dhcp-exclusion-outside` | error | Exclusion hors du réseau du VLAN, ou avec `from > to` |
| `dhcp-fixed-not-excluded` | warning | Passerelle ou IP mgmt d'un switch dans le réseau du pool sans être exclue |

- [ ] **Step 1: Écrire les tests qui échouent.** Un test par code, selon ce schéma : on construit un projet minimal valide (helper `validProject()` dans `tests/validation/helpers.ts`, qui produit 0 alerte), on introduit un seul défaut, puis on vérifie `expect(codes(validateProject(p))).toEqual(['<code>'])`. Inclure obligatoirement :
  - `validateProject(validProject())` renvoie `[]` ;
  - **Review Focus 1** : `mgmt.ip = '192.168.1'` → `ip-invalid` avec `field: 'mgmt.ip'` ;
  - **Review Focus 4** : VLAN supprimé du plan mais encore sur un port d'accès → `vlan-not-in-plan`. Équipement cible d'un lien supprimé → `link-target-missing`. Dans les deux cas, `generateDevice` sur le même projet ne lève pas d'exception ;
  - un projet `mode: 'single'` avec un seul switch et des VLANs avec passerelle → pas de `gateway-unserved`.
- [ ] **Step 2: Lancer les tests.** Attendu : FAIL.
- [ ] **Step 3: Implémenter les règles.** Une fonction `(p: Project) => Alert[]` par code, regroupées par fichier.
- [ ] **Step 4: `npm test && npm run check`.** Attendu : PASS.
- [ ] **Step 5: Commit** : `feat: contrôles de cohérence du projet`

---

### Task 8: Enregistrement, ouverture et sauvegarde automatique

**Files:**
- Create: `src/persistence/file.ts`, `src/persistence/draft.ts`
- Test: `tests/persistence/file.test.ts`, `tests/persistence/draft.test.ts`

**Interfaces:**
- Consumes: Task 3
- Produces:
  - `stripPasswords(p: Project): Project` (copie profonde, met à `''` les champs `enableSecret`, `consolePassword`, `vtyPassword` et `ssh.userSecret`)
  - `serializeProject(p: Project, opts: { includePasswords: boolean }): string` (JSON indenté de 2 espaces)
  - `projectFileName(p: Project): string` (`toIosWord(name, 60) + '.json'`, `projet.json` si le nom est vide)
  - `parseProjectFile(text: string): { ok: true; project: Project } | { ok: false; error: string }`
  - `saveDraft(p: Project): void`, `loadDraft(): Project | null`, `clearDraft(): void` (clé `koala:draft`)

- [ ] **Step 1: Écrire les tests qui échouent.**
  - Aller-retour : `parseProjectFile(serializeProject(p, { includePasswords: true }))` redonne le même projet.
  - Avec `includePasswords: false`, le texte ne contient pas `cisco`, la valeur posée dans `enableSecret`.
  - **Review Focus 3** :
    - `parseProjectFile('pas du json')` → `{ ok: false, error: 'Fichier illisible : ce n\'est pas du JSON.' }` ;
    - `parseProjectFile('{"foo":1}')` → `error: 'Ce fichier n\'est pas un projet Koala.'` ;
    - `parseProjectFile` avec `schemaVersion: 2` → `error: 'Ce projet vient d\'une version plus récente de l\'outil (schéma 2). Mets l\'outil à jour.'`.
  - Brouillon : `saveDraft(p)` puis lecture brute de `localStorage.getItem('koala:draft')` → le mot de passe n'apparaît pas. `loadDraft()` renvoie le projet sans mots de passe. Si `localStorage` contient un JSON corrompu, `loadDraft()` renvoie `null`.
- [ ] **Step 2: Lancer les tests.** Attendu : FAIL.
- [ ] **Step 3: Implémenter.**
  - `parseProjectFile` vérifie `app === 'koala'`, `schemaVersion` numérique, et des tableaux `vlans` et `devices`.
  - Il complète les champs manquants des équipements avec les valeurs de `newSwitch` et `newRouter` (fusion superficielle par équipement), pour tolérer les fichiers écrits à la main.
  - Prévois une fonction `migrate(raw)` qui ne fait rien pour l'instant (point d'extension pour `schemaVersion` 2).
  - `saveDraft` avale les erreurs de quota.
- [ ] **Step 4: `npm test && npm run check`.** Attendu : PASS.
- [ ] **Step 5: Commit** : `feat: fichiers projet et sauvegarde automatique sans mots de passe`

---

### Task 9: Interface — état, accueil, barre de projet

**Files:**
- Create: `src/ui/state.svelte.ts`, `src/ui/StartScreen.svelte`, `src/ui/ProjectBar.svelte`, `src/ui/Workspace.svelte` (3 colonnes vides pour l'instant), `src/ui/theme.css`
- Modify: `src/App.svelte`
- Test: `tests/ui/start.test.ts`

**Interfaces:**
- Consumes: Tasks 3, 7, 8
- Produces (`state.svelte.ts`) :
  - `app` est un objet `$state` : `{ project: Project | null; selectedDeviceId: string | null; comments: boolean }`
  - fonctions `openProject(p)`, `closeProject()`, `selectDevice(id)`, `addDevice(kind: 'switch' | 'router')`, `removeDevice(id)`
  - valeurs dérivées `alerts()` (= `validateProject`) et `selectedDevice()`
  - un `$effect` racine qui appelle `saveDraft` à chaque modification du projet, avec un délai de 500 ms

- [ ] **Step 1: Écrire le test qui échoue** (@testing-library/svelte).
  - Sans brouillon, `App` affiche les boutons « Nouveau projet » et « Un seul équipement ».
  - Un clic sur « Un seul équipement » crée un projet `mode: 'single'` qui contient un switch.
  - Avec un brouillon présent, l'accueil affiche aussi « Reprendre « <nom> » ».
- [ ] **Step 2: Lancer le test.** Attendu : FAIL.
- [ ] **Step 3: Implémenter les composants.**
  - `ProjectBar` contient : nom du projet éditable, Ouvrir, Enregistrer, Nouveau.
  - **Ouvrir** : `<input type="file" accept=".json">` + glisser-déposer sur toute la fenêtre. En cas d'erreur, le message de `parseProjectFile` s'affiche dans un bandeau et le projet courant n'est pas modifié.
  - **Enregistrer** : une petite boîte avec la case « Inclure les mots de passe » (décochée), et ce texte d'avertissement si elle est cochée : « Le fichier contiendra les mots de passe en clair. Ne le partage pas. ». Le téléchargement se fait par `Blob` + `URL.createObjectURL`, avec `projectFileName`.
  - **Nouveau** demande confirmation si le projet n'est pas vide.
  - Styles : CSS local, police système, aucune ressource externe.
- [ ] **Step 4: `npm test && npm run check`.** Puis, dans `npm run dev`, vérifier : création, enregistrement, réouverture du fichier ; rechargement de la page → « Reprendre » apparaît, sans les mots de passe.
- [ ] **Step 5: Commit** : `feat: interface d'accueil et gestion des fichiers projet`

---

### Task 10: Interface — plan d'adressage et assistant VLSM

**Files:**
- Create: `src/ui/PlanPanel.svelte`, `src/ui/VlsmAssistant.svelte`, `src/ui/VlsmTable.svelte`
- Modify: `src/ui/Workspace.svelte`
- Test: `tests/ui/vlsm.test.ts`

**Interfaces:**
- Consumes: Task 2 (`computeVlsm`, `vlsmTableText`), Task 9 (`app`)
- Produces: `applyVlsm(project: Project, rows: VlsmRow[]): void` dans `src/ui/state.svelte.ts`. Pour chaque ligne `kind: 'vlan'`, elle met à jour (ou crée) le VLAN `vlanId` avec `network = network/prefix`, `gateway` et `hostsWanted`. Les lignes `link` ne modifient pas le plan.

- [ ] **Step 1: Écrire le test qui échoue.**
  - Dans l'assistant, saisir `192.168.1.0/24` et deux VLANs (100 et 50 hôtes), puis cliquer « Calculer » → le tableau affiche `192.168.1.0/25` et `192.168.1.128/26`.
  - Cliquer « Appliquer au plan » → `app.project.vlans` contient les deux réseaux et leurs passerelles `.1` / `.129`.
  - Avec 200 + 60 hôtes, le message « Il manque 64 adresses : choisis un réseau de départ plus grand. » s'affiche et « Appliquer au plan » est désactivé.
- [ ] **Step 2: Lancer le test.** Attendu : FAIL.
- [ ] **Step 3: Implémenter.**
  - `PlanPanel` : liste éditable des VLANs (id, nom, réseau, passerelle), boutons « + VLAN » et « Assistant VLSM ».
  - `VlsmAssistant` : réseau de départ ; lignes de besoins (nom, hôtes, type VLAN/liaison, VLAN lié) préremplies avec les VLANs existants et leur `hostsWanted` ; choix de passerelle première/dernière.
  - Messages d'erreur par code :
    - `base-misaligned` : bouton « Utiliser <suggestion> » ;
    - `hosts-invalid` : « Indique au moins 1 hôte pour <label>. » ;
    - `base-invalid` : « Réseau de départ illisible (format attendu : 192.168.1.0/24). ».
  - `VlsmTable` : toutes les colonnes de la spec, ligne surlignée si `nearlyFull` avec la note « Plus de 90 % utilisé : aucune marge pour de nouveaux postes. », et bouton « Copier le tableau » (`vlsmTableText`).
  - En `mode: 'single'`, le panneau du plan est masqué (tâche 11).
- [ ] **Step 4: `npm test && npm run check`.** Puis vérification manuelle dans `npm run dev`.
- [ ] **Step 5: Commit** : `feat: panneau plan d'adressage et assistant VLSM`

---

### Task 11: Interface — formulaires d'équipements et mode équipement seul

**Files:**
- Create: `src/ui/DeviceList.svelte`, `src/ui/DeviceForm.svelte`, `src/ui/forms/CommonFields.svelte`, `src/ui/forms/SwitchFields.svelte`, `src/ui/forms/RouterFields.svelte`, `src/ui/forms/LinkPicker.svelte`
- Modify: `src/ui/Workspace.svelte`, `src/ui/state.svelte.ts`
- Test: `tests/ui/device-form.test.ts`

**Interfaces:**
- Consumes: Tasks 3, 6 (`defaultExclusions`), 9
- Produces: `upsertVlan(project: Project, v: Vlan): void` et `switchToFullProject(): void` (passe `mode` à `'project'`) dans `state.svelte.ts`

- [ ] **Step 1: Écrire les tests qui échouent.**
  - Sur un routeur : choisir l'interface ROAS, cocher les VLANs 10 et 20, puis « + Pool DHCP » sur le VLAN 10 → le pool contient `defaultExclusions(vlan10)`.
  - Le sélecteur d'interface ne propose que celles du modèle choisi : pour un `4321`, `Gi0/0/0` et `Gi0/0/1`.
  - En mode `single` : saisir un VLAN « 10 Admin 192.168.10.0/24 » dans le formulaire du switch → `app.project.vlans` le contient (via `upsertVlan`). Le bouton « Passer en projet complet » passe en mode `project` et affiche le panneau du plan.
- [ ] **Step 2: Lancer les tests.** Attendu : FAIL.
- [ ] **Step 3: Implémenter.**
  - `CommonFields` : hostname, bannière, options de base, mots de passe en `type="password"` avec un bouton œil, et la section SSH.
  - `SwitchFields` : modèle, VLANs présents sur le switch (cases parmi le plan), ports d'accès (spec texte + VLAN, avec erreur en ligne si `expandPortSpec` renvoie `null`), trunks (interface, cases des VLANs autorisés, VLAN natif, `LinkPicker`), mgmt, ports inutilisés.
  - `RouterFields` : interfaces (interface, IP/CIDR, description, `LinkPicker`), ROAS (interface, VLANs cochés, natif, helper), routes statiques, route par défaut, pools DHCP (DNS, domaine, exclusions éditables).
  - `LinkPicker` : sélecteur d'équipement, puis d'interface de cet équipement, avec « aucun » par défaut.
  - Chaque champ en erreur affiche l'alerte dont le `field` et le `deviceId` correspondent.
- [ ] **Step 4: `npm test && npm run check`.** Puis vérification manuelle du scénario ROAS complet dans `npm run dev`.
- [ ] **Step 5: Commit** : `feat: formulaires switch/routeur et mode équipement seul`

---

### Task 12: Interface — configuration générée et alertes

**Files:**
- Create: `src/ui/OutputPanel.svelte`, `src/ui/AlertBanner.svelte`
- Modify: `src/ui/Workspace.svelte`
- Test: `tests/ui/output.test.ts`

**Interfaces:**
- Consumes: Tasks 4–7, 9

- [ ] **Step 1: Écrire les tests qui échouent.**
  - Avec un switch configuré, le panneau affiche `vlan 10`.
  - Décocher « Commentaires » fait disparaître toutes les lignes `!`.
  - « Copier » appelle `navigator.clipboard.writeText` avec exactement `renderConfig(...)` (le presse-papiers est mocké).
  - Avec une alerte `error`, le bandeau affiche « 1 erreur » et la config reste affichée.
- [ ] **Step 2: Lancer les tests.** Attendu : FAIL.
- [ ] **Step 3: Implémenter.**
  - `OutputPanel` affiche les blocs (titre + explication repliable + lignes en `<pre>`), avec la case « Commentaires » liée à `app.comments` et les boutons « Copier », « Télécharger .txt » (`<hostname>.txt`) et « Tout télécharger ». « Tout télécharger » produit un seul `.txt` où les configs sont séparées par `! ==================== <hostname> ====================`. *(Choix du plan : pas de dépendance zip.)*
  - `AlertBanner` : compteurs d'erreurs et d'avertissements, liste dépliable. Un clic sur une alerte sélectionne l'équipement concerné.
- [ ] **Step 4: `npm test && npm run check`.**
- [ ] **Step 5: Commit** : `feat: panneau de configuration générée et bandeau d'alertes`

---

### Task 13: Livrables hors ligne (PWA + fichier unique) et verrou « aucun appel réseau »

**Files:**
- Modify: `vite.config.ts`, `package.json`
- Create: `public/icon-192.png`, `public/icon-512.png` (icône simple générée localement), `tests/no-network.test.ts`

- [ ] **Step 1: Écrire le test qui échoue.** `tests/no-network.test.ts` lit récursivement `src/` et `index.html`, puis vérifie qu'aucun fichier ne contient `fetch(`, `XMLHttpRequest`, `sendBeacon`, `new WebSocket` ou `https://`. Seule exception : les commentaires de licence.
- [ ] **Step 2: Lancer le test.** Il doit passer d'emblée si les tâches précédentes ont respecté les contraintes. S'il échoue, corriger la source fautive.
- [ ] **Step 3: Configurer la compilation.**
  - `npm i -D vite-plugin-pwa vite-plugin-singlefile`.
  - Dans `vite.config.ts`, mode par défaut : `VitePWA({ registerType: 'autoUpdate', manifest: { name: 'Koala — Générateur de configurations Cisco', short_name: 'Koala', lang: 'fr', icons: [...] } })` → sortie `dist/`.
  - Mode `single` : `viteSingleFile()` sans PWA, `build.outDir = 'dist-single'`.
  - `base: './'`, pour que le site fonctionne dans un sous-dossier (GitHub Pages) comme en `file://`.
- [ ] **Step 4: Vérifier.** `npm run build` doit produire `dist/index.html`, `dist/sw.js` et `dist-single/index.html`, et ce dernier doit être le seul fichier de son dossier. Ensuite :
  - ouvrir `dist-single/index.html` par double-clic (`file://`), réseau coupé : l'outil fonctionne entièrement ;
  - lancer `npm run preview`, charger la page une fois, couper le réseau dans les DevTools, recharger : la page fonctionne toujours.
- [ ] **Step 5: Commit** : `feat: versions hors ligne PWA et fichier HTML unique`

---

### Task 14: Configs de référence et vérification dans Packet Tracer

**Files:**
- Create: `tests/reference/roas.project.json`, `tests/reference/switch-seul.project.json`, `tests/reference/routeur-routes.project.json`, et un fichier `*.expected.txt` par équipement de ces projets
- Create: `tests/reference/reference.test.ts`, `tests/reference/PT-CHECK.md`

**Projets types** (tous les mots de passe renseignés, SSH activé dans le projet `roas`) :
- `roas` : R1 (2911) en router-on-a-stick sur `Gi0/0` avec les VLANs 10/20 et le natif 99, plus DHCP sur 10 et 20 ; SW1 (2960) relié à R1 par le trunk `Gi0/1`. Plan obtenu par VLSM à partir de `192.168.1.0/24` (100 et 50 hôtes).
- `switch-seul` : `mode: 'single'`, un 2960 avec 3 VLANs, une SVI mgmt et les ports inutilisés parqués.
- `routeur-routes` : deux routeurs 1941 reliés en `/30`, routes statiques croisées et route par défaut sur l'un.

- [ ] **Step 1: Écrire `reference.test.ts`.** Pour chaque projet et chaque équipement : `validateProject` renvoie `[]`, et `renderConfig(generateDevice(p, d), { comments: true })` correspond à `<projet>.<hostname>.expected.txt` (`toMatchFileSnapshot`).
- [ ] **Step 2: Générer les snapshots.** Lancer `npx vitest run tests/reference -u`, relire chaque `.expected.txt` à l'œil, puis commiter.
- [ ] **Step 3: STOP — vérification humaine obligatoire.** L'agent ne peut pas faire cette étape : demande à l'utilisateur de la faire. Pour chaque `.expected.txt`, dans **la plus ancienne version de Packet Tracer de l'école (8.6 à 8.9)** :
  1. poser les équipements du bon modèle ;
  2. coller la config dans la CLI ;
  3. noter toute ligne refusée (`% Invalid input`) ;
  4. vérifier `show running-config`, `show vlan brief`, `show ip interface brief`, puis un ping inter-VLAN, l'obtention d'une IP en DHCP par un PC et une connexion SSH.
  
  Le résultat est consigné dans `PT-CHECK.md` : version, date, OK/KO par fichier, lignes refusées. Points de doute connus à surveiller : `crypto key generate rsa general-keys modulus 2048` (une invite peut apparaître), `line vty 0 15` vs `0 4` selon le modèle, `encapsulation dot1Q 99 native` sur le 2911.
- [ ] **Step 4: Corriger les écarts.** Pour chaque ligne refusée : appliquer la règle des contraintes globales (forme commune, sinon forme Packet Tracer + commentaire IOS), ajouter un test unitaire dans la tâche du générateur concerné, régénérer les snapshots, puis refaire vérifier la ligne.
- [ ] **Step 5: Commit** : `test: configs de référence vérifiées dans Packet Tracer <version>`
