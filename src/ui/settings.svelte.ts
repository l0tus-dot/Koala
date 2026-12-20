import { OPTIONS, OPTION_IDS, defaultSettings, isValid, valueText, type OptionId, type Settings } from './settings-list';

/** Préférences retenues dans ce navigateur, jamais envoyées. Seules les valeurs changées y sont écrites. */
export const SETTINGS_KEY = 'koala:reglages';
/** Réglages de la configuration dans Koala 1.1 et avant, repris au premier lancement. */
const OLD_KEY = 'koala:affichage';
const OLD_PANES_KEY = 'koala:largeurs';
const FILE_APP = 'koala-parametres';

type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Options retirées depuis : un ancien fichier de réglages peut encore les contenir, sans que ce soit une erreur. */
const RETIRED = ['paneBars'];

/** Valeurs par défaut, remplacées par celles de raw qui sont acceptables ; ignored : les autres. */
function read(raw: Raw): { values: Settings; ignored: number } {
  const known = Object.entries(raw).filter(([id]) => !RETIRED.includes(id));
  const good = known.filter(([id, v]) => OPTION_IDS.includes(id as OptionId) && isValid(id as OptionId, v));
  return { values: { ...defaultSettings(), ...Object.fromEntries(good) }, ignored: known.length - good.length };
}

function parse(text: string | null): Raw {
  try {
    const v: unknown = JSON.parse(text ?? '{}');
    return isObject(v) ? v : {};
  } catch {
    return {};
  }
}

const changed = (s: Settings): Raw => {
  const d = defaultSettings();
  return Object.fromEntries(OPTION_IDS.filter((id) => s[id] !== d[id]).map((id) => [id, s[id]]));
};

function save(s: Settings): void {
  const out = changed(s);
  try {
    if (Object.keys(out).length) localStorage.setItem(SETTINGS_KEY, JSON.stringify(out));
    else localStorage.removeItem(SETTINGS_KEY);
    // Réglages de la 1.1 : oubliés une fois les nouveaux écrits, sinon ils reviendraient après « Tout rétablir ».
    localStorage.removeItem(OLD_KEY);
    const { side, ...panes } = parse(localStorage.getItem(OLD_PANES_KEY));
    if (side !== undefined) localStorage.setItem(OLD_PANES_KEY, JSON.stringify(panes));
  } catch {
    // Stockage plein ou interdit : le réglage vaut pour cette visite seulement.
  }
}

/** Préférences enregistrées ; absentes, abîmées ou inconnues : valeurs par défaut. */
export function loadSettings(): Settings {
  try {
    const text = localStorage.getItem(SETTINGS_KEY);
    const old = localStorage.getItem(OLD_KEY);
    const { side } = parse(localStorage.getItem(OLD_PANES_KEY));
    if (text !== null || (old === null && side === undefined)) return read(parse(text)).values;
    const { size, ...output } = parse(old);
    const { values } = read({ ...output, codeSize: size, sideWidth: side });
    save(values);
    return values;
  } catch {
    return defaultSettings();
  }
}

export const settings: Settings = $state(loadSettings());

/**
 * Page « Paramètres » affichée à la place de l'accueil ou du projet ; back : au retour, le focus va sur son bouton.
 * relaunch : préconfiguration relancée depuis la page, qui reprend ensuite sa rubrique et le focus sur ce bouton.
 */
export const settingsPage: { open: boolean; back: boolean; relaunch: boolean } = $state({ open: false, back: false, relaunch: false });

/** Préconfiguration faite ou passée : la clé seule compte. */
export const WELCOME_KEY = 'koala:preconfiguration';

/** Première visite : Koala n'a encore rien gardé dans ce navigateur. Stockage interdit : jamais, rien n'y serait retenu. */
export function isFirstVisit(): boolean {
  try {
    return !Object.keys(localStorage).some((key) => key.startsWith('koala:'));
  } catch {
    return false;
  }
}

/** Écran de préconfiguration, affiché à la place de tout le reste (App). */
export const welcome: { open: boolean } = $state({ open: isFirstVisit() });

export function closeWelcome(): void {
  welcome.open = false;
  try {
    localStorage.setItem(WELCOME_KEY, '1');
  } catch {
    // Stockage interdit : isFirstVisit() ne le reproposera pas.
  }
}

export function resetSettings(): void {
  Object.assign(settings, defaultSettings());
}

/** Dernière remise à l'origine : ce qui a été remis, et les réglages d'avant et d'après, pour l'annuler. */
const restored: { last: { what: string; before: Settings; after: Settings } | null } = $state({ last: null });

/** Remet une option à sa valeur d'origine, ou toutes sans id. */
export function restore(id?: OptionId): void {
  const before = $state.snapshot(settings);
  if (id) (settings as Record<string, unknown>)[id] = defaultSettings()[id];
  else resetSettings();
  restored.last = { what: id ? `${OPTIONS[id].label} : ${valueText(id, settings[id])}.` : 'Tous les paramètres.', before, after: $state.snapshot(settings) };
}

/** Remise encore annulable : plus rien n'a changé depuis, donc annuler n'écrase aucun choix plus récent. */
export function undoable(): string | null {
  const { last } = restored;
  return last && OPTION_IDS.every((id) => settings[id] === last.after[id]) ? last.what : null;
}
export function undoRestore(): void {
  if (undoable() !== null) Object.assign(settings, restored.last!.before);
  restored.last = null;
}
export function forgetRestore(): void {
  restored.last = null;
}

export const exportSettings = (): string => JSON.stringify({ app: FILE_APP, settings: changed(settings) }, null, 2);

/** Remplace tous les réglages par ceux du fichier ; une valeur illisible ou inconnue est ignorée et comptée. */
export function importSettings(text: string): { ok: true; ignored: number } | { ok: false } {
  const file = parse(text);
  if (file.app !== FILE_APP || !isObject(file.settings)) return { ok: false };
  const { values, ignored } = read(file.settings);
  Object.assign(settings, values);
  return { ok: true, ignored };
}

/**
 * Les seuils « écran étroit » suivent la taille du texte : à 150 %, les trois zones ne tiennent plus là où elles
 * tenaient à 100 %. Le CSS ne sait pas le faire (dans @media, rem ignore la taille choisie ici) : seuils réécrits.
 */
const media = new Map<CSSMediaRule, string>();
function scaleBreakpoints(scale: number): void {
  if (scale === 1 && media.size === 0) return;
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) if (rule instanceof CSSMediaRule && /width|height/.test(rule.media.mediaText) && !media.has(rule)) media.set(rule, rule.media.mediaText);
  }
  for (const [rule, text] of media) rule.media.mediaText = text.replace(/([\d.]+)(px|rem)/g, (_, n: string, unit: string) => `${Number(n) * scale}${unit}`);
}

// Avant le premier affichage : ce module est lu avant que l'application soit montrée (main.ts).
const osDark = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
let dark = $state(osDark?.matches ?? false);
osDark?.addEventListener('change', (e) => (dark = e.matches));

function apply(): void {
  const { dataset, style } = document.documentElement;
  dataset.theme = settings.theme === 'system' ? (dark ? 'dark' : 'light') : settings.theme;
  dataset.fields = settings.fields;
  if (settings.contrast) dataset.contrast = 'high';
  else delete dataset.contrast;
  if (settings.motion === 'reduced') dataset.motion = 'reduced';
  else delete dataset.motion;
  if (settings.fitSpace) delete dataset.fit;
  else dataset.fit = 'fixed';
  style.fontSize = settings.textSize === 100 ? '' : `${settings.textSize}%`;
  scaleBreakpoints(settings.textSize / 100);
}

$effect.root(() => {
  $effect(apply);
  $effect(() => save(settings));
});

// Réglage changé dans un autre onglet (key null : tout effacé).
window.addEventListener('storage', (e) => {
  if (e.key === SETTINGS_KEY || e.key === null) Object.assign(settings, loadSettings());
});
