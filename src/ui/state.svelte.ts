import type { ChosenFile } from './config-export';
import { APP_VERSION } from '../version';
import { clearExcluded } from './output-prefs.svelte';
import { paneWidths } from './panes.svelte';
import { resetSettings, settings, settingsPage } from './settings.svelte';
import { normalizePortSpec } from '../catalog/ports';
import type { VlsmRow } from '../addressing/vlsm';
import { newHost, newId, newRouter, newSwitch } from '../model/factories';
import { settle } from '../model/memo';
import { tick, untrack } from 'svelte';
import type { AclBinding, Device, Host, LinkRef, Place, Project, RipConfig, RouterDevice, Vlan } from '../model/types';
import { canSave, DRAFT_KEY, hasDraft, PREVIOUS_KEY, isDraft, loadDraft, SAVED_KEY, saveDraft } from '../persistence/draft';
import { MAX_DEVICES, parseProjectFile, projectKey, stripPasswords } from '../persistence/file';
import { check, testFixes } from '../validation';
import { cabledElsewhere } from '../validation/rules/links';
import type { Alert } from '../validation/types';
import { hostLabel, label as deviceLabel } from '../validation/util';
import { askConfirm } from './confirm.svelte';
import { changeModel, deviceName, deviceStatus, renderedSections, sectionFor, type SectionKey } from './devices';
import { ifaceVlan } from './forms/helpers';
import { clearToasts, toast } from './motion/toasts.svelte';
import type { Stash } from './ports';
import { holderOf, wiresOf } from './schema/wires';

/** Ce que montre la zone centrale : le plan d'adressage, le schéma du réseau, les configurations de tous les équipements, le plan de tests, ou le formulaire de l'équipement sélectionné. */
export type View = 'plan' | 'schema' | 'configs' | 'tests' | 'device';

export const app: { project: Project | null; selectedDeviceId: string | null; view: View } = $state({
  project: null,
  selectedDeviceId: null,
  view: 'device',
});

/** Liste des alertes dépliée sous la barre du projet. */
export const alertPanel: { open: boolean } = $state({ open: false });

/**
 * assistant : assistant VLSM ouvert dans la vue plan. Gardé ici pour qu'un passage par un équipement ne le referme pas ;
 * remis à zéro à l'ouverture d'un autre projet.
 * details : « Détails des réseaux » ouverts, dans le plan comme dans les VLANs d'un switch ; gardé jusqu'à la fermeture de l'onglet.
 */
export const planUi: { assistant: boolean; details: boolean } = $state({ assistant: false, details: false });

/** Message d'erreur affiché dans le bandeau (ouverture de fichier). */
export const notice: { error: string } = $state({ error: '' });

class Opened {
  /** Version de Koala, plus récente que celle-ci, qui a écrit le fichier ouvert ; vide sinon. */
  newer = $state('');
  /** Fichier du dernier enregistrement, remplacé au suivant ; passwords : il en contient. En mémoire seulement. */
  file = $state.raw<{ to: ChosenFile; passwords: boolean } | null>(null);
}
/** Fichier du projet affiché : oublié à l'ouverture d'un autre projet. */
export const opened = new Opened();

/** Un besoin de l'assistant VLSM, tel que saisi. */
export type VlsmNeed = { label: string; hosts: number | null; kind: 'vlan' | 'link'; vlanId: number | null; wire?: string };

/**
 * Saisie de l'assistant VLSM, gardée quand on le ferme. needs à null : besoins repris du plan à la prochaine ouverture.
 * planKey : clé du plan quand les besoins en ont été repris ; plan changé depuis, besoins repris à nouveau.
 * Remise à zéro à l'ouverture d'un autre projet, gardée par « Accueil » puis « Reprendre » ; mémoire de session seulement.
 */
export const vlsmInput: { base: string; gateway: 'first' | 'last'; needs: VlsmNeed[] | null; planKey: string } = $state({
  base: '',
  gateway: 'last',
  needs: null,
  planKey: '',
});

/** Ce que l'assistant VLSM reprend du plan : numéro, nom et hôtes voulus de chaque VLAN. */
export function vlsmPlanKey(p: Project): string {
  return JSON.stringify(p.vlans.map((v) => [v.id, v.name, v.hostsWanted ?? null]));
}

function clearVlsm(): void {
  vlsmInput.base = '';
  vlsmInput.gateway = 'last';
  vlsmInput.needs = null;
}

/** resumed : brouillon repris, donc peut-être modifié depuis son dernier enregistrement ; sinon p est la version de départ. */
export function openProject(p: Project, resumed = false): void {
  if (replacing) {
    replacing = false;
    // Lu maintenant, pas à la question : il a pu changer depuis. Mots de passe à part : la copie n'en a jamais.
    const left = projectSnapshot() ?? loadDraft();
    if (left && projectKey(stripPasswords(left)) !== projectKey(stripPasswords(p))) saveDraft(left, PREVIOUS_KEY);
  }
  if (!resumed) markSaved(p);
  // Copie reprise dans le même onglet : la version enregistrée est encore en mémoire, mots de passe compris.
  else if (p !== kept) {
    const last = loadDraft(SAVED_KEY);
    saved = last && projectKey(last);
  }
  clearExcluded();
  // « Reprendre » dans le même onglet : la saisie de l'assistant VLSM reste.
  if (p !== kept) clearVlsm();
  clearToasts();
  app.project = p;
  // Projet sans équipement : on commence par le plan d'adressage ; équipement seul : toujours son formulaire.
  app.view = p.mode === 'single' ? 'device' : p.devices.length === 0 && settings.openPage !== 'schema' ? 'plan' : settings.openPage;
  settingsPage.open = false;
  alertPanel.open = false;
  planUi.assistant = false;
  for (const k of Object.keys(sectionMemory)) delete sectionMemory[k];
  portMemory.clear();
  alertFocus.message = null;
  notice.error = '';
  if (p !== kept) {
    opened.newer = '';
    opened.file = null;
  }
  told = { tab: false, refused: false };
  // Changement d'écran : le focus ira sur le titre du plan ou de l'équipement affiché.
  formFocus.pending = true;
  startFocus.pending = false;
  // Alertes du nouveau projet calculées tout de suite : le premier affichage n'en montre pas de périmées.
  fieldEdit.known = null;
  validateNow(snapshot);
  app.selectedDeviceId = orderedDevices()[0]?.id ?? null;
}

/** Au démarrage : reprend le projet gardé dans ce navigateur si les paramètres le demandent. */
export function launch(): void {
  const draft = settings.start === 'resume' ? loadDraft() : null;
  if (draft) openProject(draft, true);
}

/** Efface tout ce que Koala garde dans ce navigateur (projet, réglages, largeurs) et revient à l'accueil. */
export function eraseAll(): void {
  closeProject();
  kept = null;
  settingsPage.open = false;
  startFocus.pending = true;
  resetSettings();
  paneWidths.form = null;
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith('koala:')) localStorage.removeItem(key);
  } catch {
    // Stockage interdit : rien n'y était gardé.
  }
}

/** Un projet contient des VLAN, des équipements ou des machines. */
const hasContent = (p: Project): boolean => p.vlans.length > 0 || p.devices.length > 0 || !!p.hosts?.length || !!p.tests?.length;
const projectHasContent = (): boolean => !!app.project && hasContent(app.project);

/**
 * Avant de remplacer le projet courant (Ouvrir, glisser-déposer) : confirmation s'il n'est pas vide.
 * Depuis l'accueil, c'est le brouillon enregistré qui serait écrasé : même confirmation s'il n'est pas vide.
 * Fenêtre de l'application (ConfirmDialog), comme pour les suppressions ; résolu tout de suite sans question.
 */
/** Remplacement accepté : openProject met le projet en cours de côté quand un autre arrive vraiment. */
let replacing = false;

export async function confirmReplace(): Promise<boolean> {
  replacing = false;
  const open = !!app.project;
  const current = open ? projectSnapshot()! : loadDraft();
  if (!current || !hasContent(open ? app.project! : current)) return true;
  const what = open ? 'projet' : 'brouillon';
  const ask = (detail: string) => askConfirm({
    title: `Remplacer le ${what} « ${current.name} » ?`, detail, confirm: `Remplacer le ${what}`, cancel: 'Garder', danger: true,
  });
  // Tout effacé depuis un autre onglet : ce projet ne revient pas dans le navigateur.
  if (current === erased) return ask('Tu as tout effacé depuis un autre onglet : ce projet ne pourra pas être repris. Enregistre-le d’abord dans un fichier si tu veux le garder.');
  if (canSave(current, PREVIOUS_KEY)) {
    if (!(await ask('Tu pourras le reprendre depuis l’accueil, sans ses mots de passe. Pour tout garder, enregistre-le d’abord dans un fichier.'))) return false;
    replacing = true;
    return true;
  }
  return ask('Le navigateur ne peut pas en garder une copie : il ne pourra pas être repris. Enregistre-le d’abord dans un fichier si tu veux le garder.');
}

/** Projet remplacé en dernier, s'il est différent du brouillon. */
export function previousProject(): Project | null {
  const p = loadDraft(PREVIOUS_KEY);
  const draft = p && loadDraft();
  return p && draft && projectKey(p) === projectKey(draft) ? null : p;
}

/** Reprend le projet remplacé ; celui en cours prend sa place. */
export async function resumePrevious(p: Project): Promise<void> {
  if (!(await confirmReplace())) return;
  openProject(p, true);
  const left = loadDraft(PREVIOUS_KEY);
  // Rien n'a pris sa place : il n'est plus que le projet en cours.
  if (saveNow() && left && projectKey(left) === projectKey(p)) localStorage.removeItem(PREVIOUS_KEY);
}

/** Dernière copie du projet que cet onglet a réussi à garder dans le brouillon. */
let kept = $state.raw<Project | null>(null);
/** Projet affiché quand un autre onglet a tout effacé : gardé à nouveau seulement s'il est modifié ici. */
let erased: Project | null = null;
/** Contenu de la dernière version enregistrée ou ouverte ; null : inconnue, tout est à enregistrer. */
let saved = $state.raw<string | null>(null);

/** Le projet vient d'être enregistré dans un fichier, ouvert ou créé : plus rien à enregistrer. */
export function markSaved(p: Project): void {
  saved = projectKey(p);
  // Tout effacé depuis un autre onglet : ce projet ne revient pas dans le navigateur.
  if (p !== erased) saveDraft(p, SAVED_KEY);
}

/**
 * false si le navigateur refuse, ou si tout a été effacé depuis un autre onglet. Rien de nouveau depuis la dernière fois : on n'écrit pas, un autre onglet a pu
 * garder un brouillon plus récent.
 */
function keepDraft(snap: Project): boolean {
  if (snap === erased) return false;
  if (snap === kept && hasDraft()) return true;
  if (!saveDraft(snap)) return false;
  kept = snap;
  return true;
}

const TAB = 'Un autre onglet de Koala garde son travail à la place de celui-ci. Enregistre ce projet dans un fichier, puis ferme l’un des deux onglets.';
const REFUSED = 'Le navigateur n’arrive plus à garder ton travail (stockage plein ou bloqué). Enregistre ce projet dans un fichier.';
/** Messages déjà affichés pour ce projet : jamais répétés à chaque touche. */
let told = { tab: false, refused: false };

/** Sauvegarde automatique : un refus se dit pendant le travail, pas seulement en partant. */
function autosave(snap: Project): void {
  if (keepDraft(snap)) {
    told.refused = false;
    if (notice.error === REFUSED) notice.error = '';
  } else if (snap !== erased && !told.refused && projectHasContent()) {
    told.refused = true;
    notice.error = REFUSED;
  }
}

/** Un autre onglet vient d'écrire le brouillon : si ce n'est pas ce projet, une panne ici le perdrait. */
function otherTabWrote(): void {
  if (told.tab || !snapshot || !hasChanges() || !projectHasContent() || isDraft(snapshot)) return;
  told.tab = true;
  notice.error = TAB;
}

/** Enregistre tout de suite le projet affiché ; false si le navigateur refuse. */
export function saveNow(): boolean {
  return !!snapshot && keepDraft(snapshot);
}

/**
 * Projet quitté dans cet onglet, si c'est encore lui le brouillon : copie en mémoire avec ses mots de passe, qui ne
 * sont jamais écrits dans le navigateur et disparaissent avec l'onglet.
 */
export function keptCopy(): Project | null {
  return kept && isDraft(kept) ? kept : null;
}

export function hasPasswords(p: Project | null): boolean {
  return !!p?.devices.some(({ security: s }) => s.enableSecret || s.consolePassword || s.vtyPassword || s.ssh.userSecret);
}

/** Avant « Accueil » ou « Recharger » : confirmation si le brouillon du navigateur n'est pas celui de ce projet non vide. */
/** Départ déjà accepté (« Recharger » la nouvelle version) : le navigateur ne repose pas la question. */
let leaving = false;
export function leaveNow(): void {
  leaving = true;
}

export async function confirmLeave(): Promise<boolean> {
  const snap = projectSnapshot();
  if (!snap || !projectHasContent()) return true;
  const written = keepDraft(snap);
  if (written && isDraft(snap)) return true;
  const why = written
    ? 'Un autre onglet de Koala a gardé un travail plus récent à la place de celui-ci : cette version sera perdue.'
    : snap === erased
      ? "Koala a été effacé depuis un autre onglet : ce projet n'est plus gardé dans le navigateur."
      : "Le navigateur refuse de garder ton travail (stockage plein ou bloqué) : ce qui n'a pas été gardé sera perdu, peut-être tout le projet.";
  return askConfirm({
    title: `Quitter « ${snap.name} » sans le garder ?`,
    detail: `${why} Reste, puis utilise « Enregistrer » pour le garder dans un fichier.`,
    confirm: 'Quitter sans garder',
    cancel: 'Rester',
    danger: true,
  });
}

export function closeProject(): void {
  const snap = projectSnapshot();
  // Projet non gardé : « Reprendre » rendra le précédent, sans la saisie VLSM ni le fichier de celui-ci.
  if (snap && !keepDraft(snap)) {
    clearVlsm();
    opened.newer = '';
    opened.file = null;
  }
  // Retour à l'accueil depuis un projet : le focus ira sur son titre.
  startFocus.pending = !!app.project;
  formFocus.pending = false;
  clearToasts();
  if (notice.error === TAB || notice.error === REFUSED) notice.error = '';
  app.project = null;
  app.selectedDeviceId = null;
  clearExcluded();
}

/** Sélectionne un équipement et affiche son formulaire. */
export function selectDevice(id: string | null): void {
  app.selectedDeviceId = id;
  if (id !== null) app.view = 'device';
}

/** Place de la configuration générée. Équipement seul : jamais masquée, il n'a pas de page « Configurations » où la retrouver. */
export function outputPosition(): 'right' | 'below' | 'hidden' {
  return app.project?.mode === 'single' && settings.outputPosition === 'hidden' ? 'right' : settings.outputPosition;
}

/** Affiche le plan d'adressage (projet complet seulement). */
export function showPlan(): void {
  if (app.project?.mode === 'project') app.view = 'plan';
}

/** Affiche le schéma du réseau (projet complet seulement). */
export function showSchema(): void {
  if (app.project?.mode === 'project') app.view = 'schema';
}

/** Affiche les configurations de tous les équipements (projet complet seulement). */
export function showConfigs(): void {
  if (app.project?.mode === 'project') app.view = 'configs';
}

/** Affiche le plan de tests (projet complet seulement). */
export function showTests(): void {
  if (app.project?.mode === 'project') app.view = 'tests';
}

/** Ligne du plan (index du VLAN) à montrer, consommée par le composant qui affiche le plan. */
export const planFocus: { index: number | null } = $state({ index: null });

/** Message de l'alerte choisie, consommé par le formulaire : le focus va sur le champ qui la porte. */
export const alertFocus: { message: string | null } = $state({ message: null });

/** Machine à montrer sur le schéma, et champ de son panneau à viser ; consommé par le schéma. */
export const hostFocus: { at: { id: string; field: string } | null } = $state({ at: null });

/** Va à l'endroit d'une alerte : machine sur le schéma, ligne du plan pour un champ « vlans[N] », sinon champ de l'équipement. */
export function goToAlert(a: Alert): void {
  if (app.project?.hosts?.some((h) => h.id === a.deviceId)) {
    hostFocus.at = { id: a.deviceId!, field: a.field ?? '' };
    return showSchema();
  }
  const row = /^vlans\[(\d+)\]/.exec(a.field ?? '');
  if (!row || app.project?.mode === 'single') selectDevice(a.deviceId ?? app.selectedDeviceId);
  const device = selectedDevice();
  if (!row) {
    if (!device || !app.project || a.deviceId !== device.id) return;
    sectionMemory[device.id] = sectionFor(a, renderedSections(device, app.project));
    alertFocus.message = localMessage(a);
    return;
  }
  showPlan();
  if (app.project?.mode === 'single') {
    if (!device) return;
    // Équipement seul : le plan est dans le formulaire (ROAS ou VLANs).
    sectionMemory[device.id] = renderedSections(device, app.project).includes('vlans') ? 'vlans' : 'roas';
  }
  planFocus.index = Number(row[1]);
}

/**
 * Catégorie du formulaire ouverte à la main, par équipement.
 * Mémoire de session seulement : jamais enregistrée dans le fichier projet.
 */
export const sectionMemory: Record<string, SectionKey> = $state({});
/** Réglages quittés en changeant l'usage d'un port, gardés tant que ce projet est ouvert. */
export const portMemory: Stash = new Map();

/**
 * Demande de focus sur le titre du formulaire, consommée par le prochain formulaire affiché (ou par le plan,
 * après l'ouverture d'un projet sans équipement).
 */
export const formFocus: { pending: boolean } = $state({ pending: false });

/** Demande de focus sur le titre de l'accueil, consommée par l'écran d'accueil (retour par « Accueil »). */
export const startFocus: { pending: boolean } = $state({ pending: false });

const RANK = { error: 0, warning: 1, ok: 2 };

/** Équipements dans l'ordre choisi dans les paramètres ; le projet garde celui où on les a placés (moveDevice). */
export function orderedDevices(project: Project | null = app.project): Device[] {
  const list = project?.devices ?? [];
  switch (settings.deviceSort) {
    case 'name': return [...list].sort((a, b) => deviceName(a).localeCompare(deviceName(b), 'fr', { numeric: true }));
    case 'kind': return [...list].sort((a, b) => Number(a.kind === 'router') - Number(b.kind === 'router'));
    case 'problems': {
      const rank = new Map(list.map((d) => [d.id, RANK[deviceStatus(alerts(), d.id).level]]));
      return [...list].sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
    }
    default: return list;
  }
}

/**
 * Équipement voisin (delta -1 ou +1) de from, sans boucler ;
 * undefined aux extrémités.
 */
export function neighbourDevice(delta: number, from: string | null): Device | undefined {
  const list = orderedDevices();
  const i = list.findIndex((d) => d.id === from);
  return i < 0 ? undefined : list[i + delta];
}

/** Sélectionne l'équipement voisin de from ; renvoie son identifiant, ou null s'il n'y en a pas. */
export function stepDevice(delta: number, from: string | null): string | null {
  const next = neighbourDevice(delta, from);
  if (!next) return null;
  selectDevice(next.id);
  return next.id;
}

/** Équipement neuf, avec les valeurs de départ des paramètres et le premier nom libre. */
export function createDevice(kind: 'switch' | 'router', others: Device[] = []): Device {
  const device: Device = kind === 'switch' ? newSwitch(settings.switchModel) : newRouter(settings.routerModel);
  changeModel(device, device.model); // 3560 : avec sa partie L3, comme en le choisissant dans le formulaire
  const { noDomainLookup, loggingSync, save, encryptPasswords } = settings;
  Object.assign(device, { noDomainLookup, loggingSync, save });
  device.security.encryptPasswords = encryptPasswords;
  const prefix = kind === 'switch' ? settings.switchPrefix : settings.routerPrefix;
  const used = new Set(others.map((d) => d.hostname.toLowerCase()));
  let n = 1;
  while (used.has(`${prefix}${n}`.toLowerCase())) n++;
  device.hostname = `${prefix}${n}`;
  return device;
}

/** Projet plein : au-delà, Koala ne saurait plus le rouvrir. Le dit. */
function isFull(project: Project): boolean {
  const full = project.devices.length >= MAX_DEVICES;
  if (full) toast(`Un projet compte ${MAX_DEVICES} équipements au plus.`);
  return full;
}

/** Ajoute un équipement et ouvre son formulaire, sauf depuis le schéma, où il apparaît (à la place pos si elle est donnée). */
export function addDevice(kind: Device['kind'], place: Pick<Device, 'pos' | 'facePos'> = {}): string | null {
  const project = app.project;
  if (!project) return null;
  if (isFull(project)) return null;
  const device = Object.assign(createDevice(kind, project.devices), place);
  project.devices.push(device);
  if (app.view === 'schema') app.selectedDeviceId = device.id;
  else selectDevice(device.id);
  return device.id;
}

/** Ajoute un poste ou un serveur ; like : nom de la machine copiée. */
export function addHost(kind: Host['kind'], set: Partial<Host> = {}, like = kind === 'pc' ? 'PC0' : 'SRV0'): string | null {
  const project = app.project;
  if (!project) return null;
  const hosts = project.hosts ?? [];
  if (hosts.length >= MAX_DEVICES) {
    toast(`Un projet compte ${MAX_DEVICES} machines au plus.`);
    return null;
  }
  const host = { ...newHost(kind), name: nextName(like, hosts.map((h) => h.name)), ...set };
  project.hosts = [...hosts, host];
  return host.id;
}

/**
 * Ajoute une copie d'un équipement juste après lui et l'ouvre. Elle garde les réglages (mots de passe compris, en session
 * seulement), pas ce qui est propre à l'original : adresses, câbles, et passerelles ou DHCP des VLANs, servis une seule fois.
 */
export function duplicateDevice(id: string): void {
  const project = app.project;
  const from = project?.devices.find((d) => d.id === id);
  if (!project || !from || isFull(project)) return;
  const copy = $state.snapshot(from) as Device;
  copy.id = newId();
  // Le schéma lui trouve une place libre.
  delete copy.pos;
  delete copy.facePos;
  copy.hostname = nextName(from.hostname || `${from.kind === 'switch' ? settings.switchPrefix : settings.routerPrefix}0`, project.devices.map((d) => d.hostname));
  const ports = copy.kind === 'switch' ? copy.l3?.routedPorts ?? [] : copy.interfaces;
  for (const x of ports) x.ip = '';
  for (const x of copy.kind === 'switch' ? [...copy.trunks, ...ports] : ports) delete x.link;
  const l3 = copy.kind === 'switch' ? copy.l3 : copy;
  if (l3) l3.dhcp = [];
  if (copy.kind === 'switch') {
    if (copy.mgmt) copy.mgmt.ip = '';
    if (copy.l3) copy.l3.svis = [];
  } else {
    delete copy.roas;
    if (copy.nat) copy.nat.statics = [];
  }
  // Interfaces de VLAN disparues avec leurs passerelles (« Vlan10 », « Gi0/0.10 ») : plus rien ne doit les citer.
  const gone = (x: { iface: string }) => ifaceVlan(x.iface) !== undefined;
  if (copy.aclBindings) copy.aclBindings = copy.aclBindings.filter((x) => !gone(x));
  if (l3?.rip) l3.rip.passive = l3.rip.passive.filter((x) => !gone(x));
  project.devices.splice(project.devices.indexOf(from) + 1, 0, copy);
  formFocus.pending = true;
  selectDevice(copy.id);
  toast(`${copy.hostname} : copie de ${deviceName(from)}, sans adresses`);
}

/** Prochain nom libre après « SW1 » : SW2, SW3… ; « SW09 » donne SW10. 63 caractères au plus, limite d'IOS. */
function nextName(name: string, others: string[]): string {
  const [, word, digits] = /^(.*?)(\d{0,9})$/s.exec(name)!;
  const used = new Set(others.map((x) => x.toLowerCase()));
  let n = Number(digits || 1) + 1;
  const at = () => {
    const end = String(n).padStart(digits.length, '0');
    return word.slice(0, 63 - end.length) + end;
  };
  while (used.has(at().toLowerCase())) n++;
  return at();
}

/**
 * Pose un équipement au rang to de la liste du projet, et l'enregistre aussitôt. Si le navigateur refuse, l'ordre précédent
 * revient, avec un message ; renvoie alors false.
 */
export function moveDevice(id: string, to: number): boolean {
  const project = app.project;
  const from = project?.devices.findIndex((d) => d.id === id) ?? -1;
  if (!project || from < 0) return false;
  const before = [...project.devices];
  const next = before.filter((d) => d.id !== id);
  next.splice(to, 0, before[from]);
  project.devices = next;
  if (keepDraft(snapshot!)) return true;
  project.devices = before;
  toast('Le navigateur n’a pas pu enregistrer le nouvel ordre : l’ordre précédent est rétabli.');
  return false;
}

/** Liens (trunks, interfaces, ROAS, ports routés) d'un équipement, pour les parcourir tous. */
type LinkHolder = { iface: string; link?: LinkRef };
function linkHolders(d: Device): LinkHolder[] {
  if (d.kind === 'switch') return [...d.trunks, ...(d.l3?.routedPorts ?? [])];
  return [...d.interfaces, ...(d.roas ? [d.roas] : [])];
}

/**
 * Équipements supprimés dans ce projet, encore annulables : ordre de la liste avec eux (slots), et liens à rendre. Permet
 * d'annuler plusieurs suppressions dans n'importe quel ordre.
 */
let removed: { project: Project | null; slots: string[]; links: Map<string, { holder: { link?: LinkRef }; link: LinkRef }[]> } =
  { project: null, slots: [], links: new Map() };

/** Ordre actuel des équipements, les supprimés gardés à leur place. */
function syncSlots(project: Project): string[] {
  const out = project.devices.map((d) => d.id);
  removed.slots.forEach((id, i) => {
    // Après l'équipement qui le précédait ; en tête s'il était premier.
    if (!out.includes(id)) out.splice(i === 0 ? 0 : out.indexOf(removed.slots[i - 1]) + 1, 0, id);
  });
  return (removed.slots = out);
}

/**
 * Retire un équipement et les liens des autres vers lui. Renvoie l'annulation : l'équipement revient à sa place, avec ses
 * données, ses liens et ses réglages mis de côté. Sans effet si le projet a été fermé ou remplacé, ou s'il est plein. Un câble
 * dont une prise sert depuis à un autre ne revient pas.
 */
export function removeDevice(id: string): () => void {
  const project = app.project;
  const device = project?.devices.find((d) => d.id === id);
  if (!project || !device) return () => {};
  if (removed.project !== project) removed = { project, slots: [], links: new Map() };
  syncSlots(project);
  const links: { holder: { link?: LinkRef }; link: LinkRef }[] = [];
  const stash: [string, unknown][] = [];
  const unlink = (holder: { link?: LinkRef } | undefined) => {
    if (holder?.link?.deviceId !== id) return;
    links.push({ holder, link: holder.link });
    delete holder.link;
  };
  removed.links.set(id, links);
  const shown = { selected: app.selectedDeviceId === id, view: app.view, section: sectionMemory[id] };
  project.devices = project.devices.filter((d) => d.id !== id);
  // Les liens des autres équipements vers celui-ci ne mènent plus nulle part : retirés.
  for (const d of project.devices) linkHolders(d).forEach(unlink);
  // Ses machines restent, débranchées.
  const plugged = (project.hosts ?? []).flatMap((h) => (h.link?.deviceId === id ? [{ id: h.id, link: h.link }] : []));
  for (const h of project.hosts ?? []) if (h.link?.deviceId === id) delete h.link;
  for (const [key, v] of portMemory) {
    if (key.startsWith(`${id} `)) {
      stash.push([key, v]);
      portMemory.delete(key);
    } else unlink(keptObject(key, v) as { link?: LinkRef } | undefined);
  }
  delete sectionMemory[id];
  if (shown.selected) app.selectedDeviceId = orderedDevices()[0]?.id ?? null;
  // Plus aucun équipement : retour au plan (projet complet), sauf sur le schéma, qui sait rester vide.
  if (project.devices.length === 0 && app.view !== 'schema') showPlan();
  const after = { selected: app.selectedDeviceId, view: app.view };

  return () => {
    if (app.project !== project || project.devices.some((d) => d.id === id)) return;
    if (project.devices.length >= MAX_DEVICES) return void toast(`${deviceName(device)} ne revient pas : un projet compte ${MAX_DEVICES} équipements au plus.`);
    const slots = syncSlots(project);
    const next = slots.slice(slots.indexOf(id) + 1).map((x) => project.devices.findIndex((d) => d.id === x)).find((i) => i >= 0);
    project.devices.splice(next ?? project.devices.length, 0, device);
    removed.links.delete(id);
    const lost = new Set<string>();
    /** Port occupé entre-temps, à un bout ou à l'autre ; owner : équipement qui décrit ce lien. */
    const taken = (owner: Device, holder: { iface: string }, link: LinkRef): boolean => {
      const ends = [{ id: owner.id, port: normalizePortSpec(holder.iface) }, { id: link.deviceId, port: normalizePortSpec(link.iface) }];
      if (!cabledElsewhere(project, ends[0], ends[1]) && !cabledElsewhere(project, ends[1], ends[0])) return false;
      lost.add(ends.map((e) => `${e.id} ${e.port}`).sort().join(' ~ '));
      return true;
    };
    for (const holder of linkHolders(device)) if (holder.link && taken(device, holder, holder.link)) delete holder.link;
    for (const { holder, link } of links) {
      // Réglage mis de côté (portMemory) : aucun équipement ne le porte, il sera vérifié quand il servira.
      const owner = project.devices.find((d) => linkHolders(d).includes(holder as LinkHolder));
      if (!owner || !taken(owner, holder as LinkHolder, link)) holder.link ??= link;
    }
    if (lost.size) toast(`${lost.size > 1 ? `${lost.size} câbles de ${deviceName(device)} ne sont pas revenus : leurs prises servent` : `Un câble de ${deviceName(device)} n’est pas revenu : sa prise sert`} à autre chose.`);
    // Ses propres liens vers un équipement supprimé entre-temps : mis de côté, rendus si celui-ci revient.
    for (const holder of linkHolders(device)) {
      const to = holder.link;
      if (!to || project.devices.some((d) => d.id === to.deviceId)) continue;
      removed.links.get(to.deviceId)?.push({ holder, link: to });
      delete holder.link;
    }
    for (const { id: host, link } of plugged) {
      const h = project.hosts?.find((x) => x.id === host);
      if (h && !h.link) h.link = link;
    }
    for (const [key, v] of stash) portMemory.set(key, v);
    if (shown.section) sectionMemory[id] = shown.section;
    // Rien d'autre n'a été ouvert depuis : on revient sur lui.
    if (shown.selected && app.selectedDeviceId === after.selected && app.view === after.view) {
      app.selectedDeviceId = id;
      app.view = shown.view;
    }
  };
}

/** Focus dans la liste des équipements. Dock sur écran étroit : liste refermée, il va au bouton qui la rouvre. */
export function focusInList(selector: string): void {
  const el = document.querySelector<HTMLElement>(selector);
  (el?.checkVisibility?.() === false ? document.querySelector<HTMLElement>('.sheet') : el)?.focus();
}

/** Suppression annulable depuis le message qu'elle affiche. */
export function deleteDevice(id: string): void {
  const device = app.project?.devices.find((d) => d.id === id);
  if (!device) return;
  const name = deviceName(device);
  const undo = removeDevice(id);
  toast(`${name} supprimé`, () => {
    undo();
    tick().then(() => focusInList(`.card[data-device-id="${id}"]`));
  });
}

/** Élément du projet affiché → sa copie, refaite seulement quand il change. */
const copies = new WeakMap<object, () => unknown>();
function copyOf<T>(live: T): T {
  if (typeof live !== 'object' || live === null) return live;
  let read = copies.get(live);
  if (!read) {
    // Hors du composant qui la demande en premier : elle lui survit.
    $effect.root(() => {
      const copy = $derived($state.snapshot(live));
      read = () => copy;
    });
    copies.set(live, read!);
  }
  return read!() as T;
}

/**
 * Copie du projet, faite une seule fois par modification et partagée par la validation, la configuration générée, le brouillon et
 * « Annuler ». D'une copie à la suivante, les équipements et les machines qui n'ont pas changé sont les mêmes objets : ce qui en a
 * été calculé est gardé (model/memo.ts). Ne jamais la modifier.
 */
const snapshot: Project | null = $derived.by(() => {
  if (paused) return copied;
  if (!app.project) return (copied = null);
  const copy = Object.fromEntries(Object.entries(app.project).map(([k, v]) => [k, (k === 'devices' || k === 'hosts') && Array.isArray(v) ? v.map(copyOf) : copyOf(v)]));
  return (copied = settle(copy as Project));
});
let copied: Project | null = null;
let paused = $state(false);

/**
 * Change beaucoup de choses d'un coup. La copie n'est refaite, et l'écran prévenu, qu'une fois à la fin : run ne doit pas la lire.
 * Sans cela, chaque place écrite préviendrait un par un tous les équipements du schéma.
 */
export function allAtOnce(run: () => void): void {
  void snapshot;
  paused = true;
  // Relue en pause, elle ne suit plus le projet.
  void snapshot;
  try {
    run();
  } finally {
    paused = false;
  }
}

export function projectSnapshot(): Project | null {
  return snapshot;
}

const changed = $derived(!!snapshot && projectKey(snapshot) !== saved);

/** Le projet a changé depuis son dernier enregistrement dans un fichier (ou son ouverture). */
export function hasChanges(): boolean {
  return changed;
}

/** Délai de la validation pendant la frappe dans un champ texte. */
export const VALIDATION_DELAY = 150;

/** Alertes affichées, et la copie du projet dont elles viennent. */
let checked = $state.raw<{ list: Alert[]; of: Project | null }>({ list: [], of: null });
let pending: ReturnType<typeof setTimeout> | undefined;
/** Vrai entre une frappe dans un champ texte et la mise à jour du projet qui la suit. */
let typing = false;

function validateNow(snap: Project | null): void {
  clearTimeout(pending);
  pending = undefined;
  if (checked.of !== snap) checked = { list: snap ? check(snap) : [], of: snap };
}

/**
 * Validation du projet. Pendant la frappe dans un champ texte, elle attend VALIDATION_DELAY ms après la dernière
 * touche (la configuration, elle, suit chaque touche). Tout autre changement (bouton, case, liste, ajout ou
 * suppression de ligne, autre projet) est validé tout de suite : une alerte ne reste pas accrochée à une ligne
 * qui a changé de place.
 */
$effect.root(() => {
  $effect(() => {
    const snap = snapshot;
    const debounce = typing;
    typing = false;
    untrack(() => {
      if (!debounce || !checked.of) validateNow(snap);
      else {
        clearTimeout(pending);
        pending = setTimeout(() => validateNow(snap), VALIDATION_DELAY);
      }
    });
  });
});

/** Calcule tout de suite les alertes en attente (champ quitté, copie ou téléchargement de la configuration). */
export function flushAlerts(): void {
  if (pending !== undefined) validateNow(snapshot);
}

/** Alertes du projet, calculées une seule fois par modification et partagées par tous les composants. Leurs corrections ne sont pas essayées : voir alertsToFix. */
export function alerts(): Alert[] {
  return checked.list;
}

const tested = $derived(checked.of ? testFixes(checked.of, checked.list) : []);
/** Les mêmes, avec les seules corrections à proposer : essayées quand la liste des alertes est ouverte, pas à chaque modification. */
export const alertsToFix = (): Alert[] => tested;

/** Champ où l'on tape : texte, nombre, mot de passe… (pas les cases, boutons radio ni listes). */
function isTextField(el: EventTarget | null): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  return el instanceof HTMLInputElement && !['checkbox', 'radio', 'file', 'range', 'color', 'button', 'submit'].includes(el.type);
}

/**
 * Alertes déjà connues quand la frappe a commencé dans un champ ; null hors frappe. Une alerte apparue
 * pendant la frappe attend que l'on quitte le champ ; une alerte qui disparaît s'efface tout de suite.
 */
export const fieldEdit: { known: Set<string> | null } = $state({ known: null });

/** Clé stable d'une alerte (le message change avec la valeur tapée). */
export const alertKey = (a: Alert): string => `${a.deviceId ?? ''}|${a.field ?? ''}|${a.code}|${a.level}`;

/**
 * Message d'une alerte affichée sous un champ : sans « SW1 : » en tête, puisqu'on est déjà dans le formulaire
 * de l'équipement (la liste globale, elle, garde le nom). Le nom est lu dans la copie validée : il correspond
 * au message même si le hostname vient de changer.
 */
export function localMessage(a: Alert): string {
  const d = a.deviceId ? checked.of?.devices.find((x) => x.id === a.deviceId) : undefined;
  const h = a.deviceId && !d ? checked.of?.hosts?.find((x) => x.id === a.deviceId) : undefined;
  const prefix = d ? `${deviceLabel(d)} : ` : h ? `${hostLabel(h)} : ` : '';
  if (!prefix || !a.message.startsWith(prefix)) return a.message;
  const rest = a.message.slice(prefix.length);
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/** Alertes d'un champ à afficher : pendant la frappe, seulement celles qui étaient déjà là. */
export function visibleAlerts(list: Alert[]): Alert[] {
  const known = fieldEdit.known;
  return known ? list.filter((a) => known.has(alertKey(a))) : list;
}

/** Nombre de frappes dans un champ texte (hors état réactif) : sert à ignorer un focusout dépassé. */
let inputs = 0;

if (typeof document !== 'undefined') {
  // Phase de bouillonnement : la mise à jour du projet par le champ a déjà eu lieu, l'effet de validation pas encore.
  document.addEventListener('input', (e) => {
    if (!isTextField(e.target)) return;
    inputs++;
    typing = true;
    queueMicrotask(() => (typing = false));
    if (!fieldEdit.known) fieldEdit.known = new Set(checked.list.map(alertKey));
  });
  // Un champ qui a le focus et que Svelte retire de la page (changement d'écran) déclenche focusout pendant
  // la destruction de son effet : y modifier un état est interdit (state_unsafe_mutation). On attend la fin.
  // Une frappe arrivée entre-temps (focus passé à un autre champ) garde sa propre liste d'alertes connues.
  document.addEventListener('focusout', () => {
    const at = inputs;
    queueMicrotask(() => {
      if (inputs !== at) return;
      flushAlerts();
      fieldEdit.known = null;
    });
  });
}

export function selectedDevice(): Device | undefined {
  return app.project?.devices.find((d) => d.id === app.selectedDeviceId);
}

/** Lit un fichier projet. En cas d'erreur, le projet courant reste intact. */
export async function openFile(file: File): Promise<void> {
  let text: string;
  try {
    text = await file.text();
  } catch {
    notice.error = 'Impossible de lire ce fichier.';
    return;
  }
  const result = parseProjectFile(text);
  if (result.ok) {
    openProject(result.project);
    if (result.newer) {
      opened.newer = result.newer;
      notice.error = `Ce fichier a été enregistré avec Koala ${result.newer}, plus récent que le tien (${APP_VERSION}) : certains réglages peuvent manquer. Mets Koala à jour avant d'enregistrer ce projet.`;
    }
  } else notice.error = result.error;
}

let started = false;

/** Sauvegarde automatique du brouillon, 500 ms après la dernière modification. À appeler une fois. */
export function initAutosave(): void {
  if (started) return;
  started = true;
  $effect.root(() => {
    $effect(() => {
      const snap = snapshot;
      if (!snap) return;
      const timer = setTimeout(() => autosave(snap), 500);
      return () => clearTimeout(timer);
    });
  });
  // Page fermée, rechargée ou passée en arrière-plan : la dernière frappe est enregistrée sans attendre.
  window.addEventListener('storage', (e) => {
    if (e.key === null || (e.key === DRAFT_KEY && e.newValue === null)) erased = snapshot === kept ? snapshot : null;
    else if (e.key === DRAFT_KEY) otherTabWrote();
  });
  window.addEventListener('pagehide', saveNow);
  // Onglet fermé alors que ce travail serait perdu (même règle que « Accueil », plus les mots de passe jamais gardés) :
  // le navigateur pose sa propre question.
  window.addEventListener('beforeunload', (e) => {
    const snap = snapshot;
    if (!leaving && snap && projectHasContent() && hasChanges() && (!keepDraft(snap) || !isDraft(snap) || hasPasswords(snap))) e.preventDefault();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveNow();
  });
}

/** Adresses que le calcul donne aux deux bouts des liaisons qui ont un câble : le port, l'ancienne et la nouvelle. */
export function linkAddresses(project: Project, rows: VlsmRow[]): { name: string; row: { ip?: string }; before: string; after: string }[] {
  const wires = wiresOf(project);
  return rows.flatMap((r) => {
    const w = r.kind === 'link' ? wires.find((x) => x.id === r.wire && x.kind === 'routed') : undefined;
    if (!w) return [];
    return [[w.a, r.firstUsable] as const, [w.b, r.lastUsable] as const].map(([end, ip]) => {
      const d = project.devices.find((x) => x.id === end.id)!;
      return { name: `${end.port} de ${deviceName(d)}`, row: holderOf(d, end.port)!, before: end.ip.trim(), after: `${ip}/${r.prefix}` };
    });
  });
}

/** Reporte un calcul VLSM : met à jour ou crée chaque VLAN du plan, et pose les adresses des liaisons qui ont un câble. */
export function applyVlsm(project: Project, rows: VlsmRow[]): void {
  for (const x of linkAddresses(project, rows)) x.row.ip = x.after;
  for (const row of rows) {
    if (row.kind !== 'vlan' || row.vlanId === undefined) continue;
    const network = `${row.network}/${row.prefix}`;
    const existing = project.vlans.find((v) => v.id === row.vlanId);
    if (existing) {
      existing.network = network;
      existing.gateway = row.gateway;
      existing.hostsWanted = row.hostsWanted;
    } else {
      project.vlans.push({ id: row.vlanId, name: row.label, network, gateway: row.gateway, hostsWanted: row.hostsWanted });
    }
  }
}

/** Ajoute un VLAN au plan, ou met à jour celui qui a le même identifiant. */
export function upsertVlan(project: Project, v: Vlan): void {
  const existing = project.vlans.find((x) => x.id === v.id);
  if (!existing) {
    project.vlans.push({ ...v });
    return;
  }
  existing.name = v.name;
  existing.network = v.network;
  if (v.gateway) existing.gateway = v.gateway;
  else delete existing.gateway;
}

/** Retire sur place les éléments de list qui vérifient drop (garde le même tableau, suivi par Svelte). */
function removeWhere<T>(list: T[] | undefined, drop: (x: T) => boolean): void {
  if (!list) return;
  for (let i = list.length - 1; i >= 0; i--) if (drop(list[i])) list.splice(i, 1);
}

/** Ce qu'une case décochée a retiré, gardé (comme les ports, jusqu'au prochain projet) pour le cas où elle est recochée. */
export type Forgotten = { bindings: AclBinding[]; passive: RipConfig['passive']; extra?: unknown };

const ripOf = (d: Device): RipConfig | undefined => (d.kind === 'router' ? d.rip : d.l3?.rip);
const forgottenKey = (d: Device, key: string): string => `${d.id} oubli ${key}`;
const sameIface = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Interfaces qui disparaissent : leurs applications d'ACL et leurs choix RIP partent avec elles. Avec `key` (case décochée),
 * ils sont mis de côté, avec `extra`, pour être rendus par giveBack si la case est recochée.
 */
export function forgetIfaces(d: Device, gone: (iface: string) => boolean, key?: string, extra?: unknown): void {
  const rip = ripOf(d);
  if (key) {
    const kept: Forgotten = { bindings: d.aclBindings?.filter((b) => gone(b.iface.trim())) ?? [], passive: rip?.passive.filter((x) => gone(x.iface.trim())) ?? [], extra };
    portMemory.set(forgottenKey(d, key), $state.snapshot(kept));
  }
  removeWhere(d.aclBindings, (b) => gone(b.iface.trim()));
  removeWhere(rip?.passive, (x) => gone(x.iface.trim()));
}

/** Objet de configuration mis de côté sous cette clé : pour une case décochée, celui qu'elle a retiré (le ROAS, une SVI). */
function keptObject(key: string, v: unknown): unknown {
  return key.includes(' oubli ') ? (v as Forgotten).extra : v;
}

/** Ce qui a été mis de côté sous `key`, une seule fois. */
export function takeForgotten(d: Device, key: string): Forgotten | undefined {
  const f = portMemory.get(forgottenKey(d, key)) as Forgotten | undefined;
  portMemory.delete(forgottenKey(d, key));
  return f;
}

/**
 * Rend les ACL et choix RIP mis de côté (`rename` : nouveau nom d'interface si le port a changé). Comme pour les ports routés,
 * une ACL supprimée entre-temps, ou un sens déjà pris par une autre ACL sur l'interface, n'est pas rendu.
 */
export function giveBack(d: Device, f: Forgotten, rename = (iface: string) => iface): void {
  const now = d.aclBindings ?? [];
  const back = f.bindings.map((b) => ({ ...b, iface: rename(b.iface) }))
    .filter((b) => d.acls?.some((a) => a.id === b.aclId) && !now.some((x) => x.direction === b.direction && sameIface(x.iface, b.iface)));
  if (back.length) d.aclBindings = [...now, ...back];
  const rip = ripOf(d);
  for (const x of rip ? f.passive : []) {
    const iface = rename(x.iface);
    if (!rip!.passive.some((y) => sameIface(y.iface, iface))) rip!.passive.push({ ...x, iface });
  }
}

/** Sous-interfaces du port (« Gi0/0.10 ») : celles d'un VLAN précis, ou toutes. */
export const roasIfaces = (port: string, id?: number) => (iface: string): boolean =>
  normalizePortSpec(iface).startsWith(`${normalizePortSpec(port)}.`) && (id === undefined || iface.endsWith(`.${id}`));

/** VLAN décoché du ROAS : sa sous-interface s'en va, avec ses ACL et son choix RIP ; s'il était natif, il ne l'est plus. */
export function dropRoasVlan(r: RouterDevice, id: number): void {
  if (!r.roas) return;
  forgetIfaces(r, roasIfaces(r.roas.iface, id), `roas ${id}`, r.roas.nativeVlan === id);
  if (r.roas.nativeVlan === id) delete r.roas.nativeVlan;
}

/** Recoché : ce que le décochage avait retiré revient, sur le port actuel du router-on-a-stick. */
export function returnRoasVlan(r: RouterDevice, id: number): void {
  const f = takeForgotten(r, `roas ${id}`);
  if (!f || !r.roas) return;
  const port = r.roas.iface;
  giveBack(r, f, () => `${port}.${id}`);
  if (f.extra === true && r.roas.nativeVlan === undefined) r.roas.nativeVlan = id;
}

/**
 * VLAN retiré du plan : s'il n'y en a plus aucun avec ce numéro, il est retiré des VLAN créés par les switchs,
 * des VLAN autorisés des trunks, des SVI et des pools DHCP, et du router-on-a-stick (VLAN natif compris).
 * Ports d'accès et administration gardent ce numéro : aucun VLAN de remplacement n'est sûr, la validation les signale.
 */
export function removeVlanUsages(project: Project, id: number): void {
  if (project.vlans.some((v) => v.id === id)) return;
  for (const d of project.devices) {
    if (d.kind === 'switch') {
      removeWhere(d.vlanIds, (x) => x === id);
      for (const t of d.trunks) removeWhere(t.allowedVlans, (x) => x === id);
      removeWhere(d.l3?.svis, (s) => s.vlanId === id);
      removeWhere(d.l3?.dhcp, (pool) => pool.vlanId === id);
      // La SVI disparaît : une ACL qui lui était appliquée ne désignerait plus aucune interface.
      forgetIfaces(d, (iface) => iface.toLowerCase() === `vlan${id}`);
    } else {
      removeWhere(d.roas?.vlanIds, (x) => x === id);
      if (d.roas?.nativeVlan === id) delete d.roas.nativeVlan;
      removeWhere(d.dhcp, (pool) => pool.vlanId === id);
      // Sa sous-interface (« Gi0/0.10 ») disparaît aussi, avec ses ACL et son choix RIP.
      forgetIfaces(d, (iface) => iface.endsWith(`.${id}`));
    }
  }
  // Réglages quittés d'un port ou d'une case décochée : le VLAN ne doit pas revenir avec eux.
  for (const [key, v] of portMemory) {
    if (v === id || key.endsWith(` oubli roas ${id}`) || key.endsWith(` oubli vlan${id}`)) portMemory.delete(key);
    if (key.includes(' oubli ')) {
      const f = v as Forgotten;
      removeWhere(f.bindings, (b) => b.iface.trim().endsWith(`.${id}`));
      removeWhere(f.passive, (x) => x.iface.trim().endsWith(`.${id}`));
    }
    const kept = keptObject(key, v) as { allowedVlans?: number[]; vlanIds?: number[]; nativeVlan?: number } | undefined;
    if (!kept) continue;
    removeWhere(kept.allowedVlans, (x) => x === id);
    removeWhere(kept.vlanIds, (x) => x === id);
    if (kept.vlanIds && kept.nativeVlan === id) delete kept.nativeVlan;
  }
}

/** Quitte le mode « équipement seul » : le bouton « Plan d'adressage » apparaît dans la barre latérale. */
export function switchToFullProject(): void {
  if (app.project) app.project.mode = 'project';
}

/** Alertes d'un équipement pour un champ exact, ou pour une ligne entière (« trunks[0] » couvre « trunks[0].iface »…). */
export function fieldAlerts(list: Alert[], deviceId: string, field: string, row = false): Alert[] {
  return list.filter((a) => a.deviceId === deviceId && a.field !== undefined
    && (a.field === field || (row && (a.field.startsWith(`${field}.`) || a.field.startsWith(`${field}[`)))));
}
