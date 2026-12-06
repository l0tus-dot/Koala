import type { VlsmRow } from '../addressing/vlsm';
import { newRouter, newSwitch } from '../model/factories';
import type { Device, Project, Vlan } from '../model/types';
import { loadDraft, saveDraft } from '../persistence/draft';
import { parseProjectFile } from '../persistence/file';
import { validateProject } from '../validation';
import type { Alert } from '../validation/types';
import { renderedSections } from './devices';

/** Ce que montre la zone centrale : le plan d'adressage, ou le formulaire de l'équipement sélectionné. */
export type View = 'plan' | 'device';

export const app: { project: Project | null; selectedDeviceId: string | null; comments: boolean; view: View } = $state({
  project: null,
  selectedDeviceId: null,
  comments: false,
  view: 'device',
});

/** Liste des alertes dépliée sous la barre du projet. */
export const alertPanel: { open: boolean } = $state({ open: false });

/**
 * Assistant VLSM ouvert dans la vue plan. Gardé ici pour qu'un passage par un équipement ne le referme pas ;
 * remis à zéro à l'ouverture d'un autre projet.
 */
export const planUi: { assistant: boolean } = $state({ assistant: false });

/** Message d'erreur affiché dans le bandeau (ouverture de fichier). */
export const notice: { error: string } = $state({ error: '' });

/** Un besoin de l'assistant VLSM, tel que saisi. */
export type VlsmNeed = { label: string; hosts: number | null; kind: 'vlan' | 'link'; vlanId: number | null };

/**
 * Saisie de l'assistant VLSM, gardée quand on le ferme. needs à null : besoins repris du plan à la prochaine ouverture.
 * planKey : clé du plan quand les besoins en ont été repris ; plan changé depuis, besoins repris à nouveau.
 * Remise à zéro à l'ouverture d'un autre projet ; mémoire de session seulement.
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

export function openProject(p: Project): void {
  vlsmInput.base = '';
  vlsmInput.gateway = 'last';
  vlsmInput.needs = null;
  app.project = p;
  app.selectedDeviceId = p.devices[0]?.id ?? null;
  // Projet sans équipement : on commence par le plan d'adressage.
  app.view = p.mode === 'project' && p.devices.length === 0 ? 'plan' : 'device';
  alertPanel.open = false;
  planUi.assistant = false;
  for (const k of Object.keys(sectionMemory)) delete sectionMemory[k];
  notice.error = '';
}

/** Le projet courant contient des VLAN ou des équipements. */
export function projectHasContent(): boolean {
  return !!app.project && (app.project.vlans.length > 0 || app.project.devices.length > 0);
}

/**
 * Avant de remplacer le projet courant (Ouvrir, glisser-déposer) : confirmation s'il n'est pas vide.
 * Depuis l'accueil, c'est le brouillon enregistré qui serait écrasé : même confirmation s'il n'est pas vide.
 */
export function confirmReplace(): boolean {
  if (app.project) return !projectHasContent() || window.confirm('Le projet en cours sera remplacé. Continuer ?');
  const draft = loadDraft();
  const filled = !!draft && (draft.vlans.length > 0 || draft.devices.length > 0);
  return !filled || window.confirm(`Le brouillon « ${draft.name} » sera remplacé. Continuer ?`);
}

export function closeProject(): void {
  if (app.project) saveDraft($state.snapshot(app.project) as Project);
  app.project = null;
  app.selectedDeviceId = null;
}

/** Sélectionne un équipement et affiche son formulaire. */
export function selectDevice(id: string | null): void {
  app.selectedDeviceId = id;
  if (id !== null) app.view = 'device';
}

/** Affiche le plan d'adressage (projet complet seulement). */
export function showPlan(): void {
  if (app.project?.mode === 'project') app.view = 'plan';
}

/** Ligne du plan (index du VLAN) à montrer, consommée par le composant qui affiche le plan. */
export const planFocus: { index: number | null } = $state({ index: null });

/** Va à l'endroit d'une alerte : ligne du plan pour un champ « vlans[N] », sinon formulaire de l'équipement. */
export function goToAlert(a: Alert): void {
  const row = /^vlans\[(\d+)\]/.exec(a.field ?? '');
  if (!row || app.project?.mode === 'single') selectDevice(a.deviceId ?? app.selectedDeviceId);
  if (!row) return;
  showPlan();
  const device = selectedDevice();
  if (app.project?.mode === 'single') {
    if (!device) return;
    // Équipement seul : le plan est dans le formulaire (ROAS ou VLANs).
    const key = renderedSections(device, app.project).includes('vlans') ? 'vlans' : 'roas';
    sectionMemory[device.id] = { ...sectionMemory[device.id], [key]: true };
  }
  planFocus.index = Number(row[1]);
}

/**
 * Sections du formulaire ouvertes ou fermées à la main, par équipement puis par section.
 * Mémoire de session seulement : jamais enregistrée dans le fichier projet.
 */
export const sectionMemory: Record<string, Record<string, boolean>> = $state({});

/** Demande de focus sur l'en-tête du formulaire, consommée par le prochain formulaire affiché. */
export const formFocus: { pending: boolean } = $state({ pending: false });

/**
 * Équipement voisin (delta -1 ou +1) de from, par défaut l'équipement sélectionné, sans boucler ;
 * undefined aux extrémités.
 */
export function neighbourDevice(delta: number, from: string | null = app.selectedDeviceId): Device | undefined {
  const list = app.project?.devices ?? [];
  const i = list.findIndex((d) => d.id === from);
  return i < 0 ? undefined : list[i + delta];
}

/** Sélectionne l'équipement voisin de from ; renvoie son identifiant, ou null s'il n'y en a pas. */
export function stepDevice(delta: number, from: string | null = app.selectedDeviceId): string | null {
  const next = neighbourDevice(delta, from);
  if (!next) return null;
  selectDevice(next.id);
  return next.id;
}

export function addDevice(kind: 'switch' | 'router'): void {
  const project = app.project;
  if (!project) return;
  const device: Device = kind === 'switch' ? newSwitch() : newRouter();
  const prefix = kind === 'switch' ? 'SW' : 'R';
  const used = new Set(project.devices.map((d) => d.hostname));
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  device.hostname = `${prefix}${n}`;
  project.devices.push(device);
  selectDevice(device.id);
}

export function removeDevice(id: string): void {
  const project = app.project;
  if (!project) return;
  project.devices = project.devices.filter((d) => d.id !== id);
  delete sectionMemory[id];
  if (app.selectedDeviceId === id) app.selectedDeviceId = project.devices[0]?.id ?? null;
  // Plus aucun équipement : retour au plan (projet complet).
  if (project.devices.length === 0) showPlan();
}

/** Alertes du projet, calculées une seule fois par modification et partagées par tous les composants. */
const projectAlerts: Alert[] = $derived(app.project ? validateProject($state.snapshot(app.project) as Project) : []);

export function alerts(): Alert[] {
  return projectAlerts;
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
  if (result.ok) openProject(result.project);
  else notice.error = result.error;
}

let started = false;

/** Sauvegarde automatique du brouillon, 500 ms après la dernière modification. À appeler une fois. */
export function initAutosave(): void {
  if (started) return;
  started = true;
  $effect.root(() => {
    $effect(() => {
      if (!app.project) return;
      const snapshot = $state.snapshot(app.project) as Project;
      const timer = setTimeout(() => saveDraft(snapshot), 500);
      return () => clearTimeout(timer);
    });
  });
}

/** Reporte un calcul VLSM dans le plan : met à jour ou crée chaque VLAN ; les liaisons sont ignorées. */
export function applyVlsm(project: Project, rows: VlsmRow[]): void {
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

/** Quitte le mode « équipement seul » : le bouton « Plan d'adressage » apparaît dans la barre latérale. */
export function switchToFullProject(): void {
  if (app.project) app.project.mode = 'project';
}

/** Alertes d'un équipement pour un champ exact, ou pour une ligne entière (« trunks[0] » couvre « trunks[0].iface »…). */
export function fieldAlerts(list: Alert[], deviceId: string, field: string, row = false): Alert[] {
  return list.filter((a) => a.deviceId === deviceId && a.field !== undefined
    && (a.field === field || (row && (a.field.startsWith(`${field}.`) || a.field.startsWith(`${field}[`)))));
}
