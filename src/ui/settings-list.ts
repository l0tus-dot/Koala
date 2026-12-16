import { MODELS } from '../catalog/models';
import { toHostname } from '../generators/sanitize';
import { DECORS } from './decor';

/**
 * Liste des options de la page « Paramètres ». Pour en ajouter une : une entrée ici, puis lire settings.<id> là où
 * elle agit. La page, l'enregistrement, la recherche, l'export et l'import en découlent.
 */
export const CATEGORIES = [
  { key: 'look', title: 'Apparence et lecture' },
  { key: 'menu', title: 'Menu et navigation', intro: 'Alt + ↑ ou ↓ passe d’un équipement à l’autre, depuis le menu ou le formulaire.' },
  { key: 'work', title: 'Écran de travail' },
  { key: 'output', title: 'Configuration générée' },
  { key: 'devices', title: 'Nouveaux équipements', intro: 'Pour les équipements que tu ajoutes ensuite. Ceux de tes projets ne changent pas.' },
  { key: 'data', title: 'Confidentialité et données' },
] as const;

type Common = {
  category: (typeof CATEGORIES)[number]['key'];
  label: string;
  help?: string;
  /** Pourquoi l'option n'a pas d'effet pour l'instant (un autre réglage l'annule) ; rien sinon. */
  idle?: (s: Record<string, unknown>) => string | false;
};
export type Option = Common & (
  | { type: 'toggle'; default: boolean }
  /** preview : chaque choix est montré en miniature (DecorChoice). */
  | { type: 'choice'; default: string; options: readonly { value: string; label: string }[]; preview?: boolean }
  /** default null : largeur automatique, en plus des valeurs du curseur. */
  | { type: 'range'; default: number | null; min: number; max: number; step: number; unit: string }
  /** check : message si la valeur est refusée. */
  | { type: 'text'; default: string; maxlength: number; check: (v: string) => string | false }
);

const models = (kind: 'switch' | 'router') => MODELS.filter((m) => m.kind === kind).map((m) => ({ value: m.key, label: m.key }));
/** Début de nom : suivi d'un numéro, il doit donner un hostname écrit tel quel par l'IOS. */
const prefixError = (v: string) => toHostname(`${v}1`) !== `${v}1` && 'Le nom commence par une lettre, puis lettres, chiffres ou tirets, sans accent ni espace.';

export const OPTIONS = {
  theme: {
    category: 'look', type: 'choice', default: 'system', label: 'Thème', help: '« Système » suit le réglage clair ou sombre de ton ordinateur.',
    options: [{ value: 'system', label: 'Système' }, { value: 'light', label: 'Clair' }, { value: 'dark', label: 'Sombre' }],
  },
  textSize: {
    category: 'look', type: 'range', default: 100, min: 90, max: 150, step: 10, unit: '%', label: 'Taille du texte',
    help: 'Agrandit tout Koala.',
  },
  contrast: {
    category: 'look', type: 'toggle', default: false, label: 'Contraste renforcé', help: 'Textes et bordures plus marqués.',
  },
  motion: {
    category: 'look', type: 'choice', default: 'system', label: 'Animations', help: '« Système » suit le réglage de ton ordinateur.',
    options: [{ value: 'system', label: 'Système' }, { value: 'reduced', label: 'Toujours réduites' }],
  },
  decor: {
    category: 'look', type: 'choice', default: 'wood', label: 'Décorations', help: 'Des dessins discrets autour de ton travail. Le changement est immédiat.',
    options: DECORS, preview: true, idle: (s) => s.contrast === true && 'Masquées tant que « Contraste renforcé » est activé.',
  },

  menuCollapsed: {
    category: 'menu', type: 'toggle', default: false, label: 'Menu replié', help: 'Une colonne étroite, avec les icônes et les noms.',
  },
  sideWidth: {
    category: 'menu', type: 'range', default: null, min: 208, max: 384, step: 8, unit: 'px', label: 'Largeur du menu',
    help: 'Se règle aussi avec la barre au bord du menu, si elle est affichée.', idle: (s) => s.menuCollapsed === true && 'Sans effet tant que le menu est replié.',
  },
  deviceSort: {
    category: 'menu', type: 'choice', default: 'added', label: 'Ordre des équipements',
    help: 'Dans le menu et sur la page « Configurations ». Le projet enregistré garde son ordre.',
    options: [
      { value: 'added', label: 'Ajout' }, { value: 'name', label: 'Nom' }, { value: 'kind', label: 'Switchs puis routeurs' },
      { value: 'problems', label: "Problèmes d'abord" },
    ],
  },
  openPage: {
    category: 'menu', type: 'choice', default: 'device', label: 'Page affichée en ouvrant un projet',
    help: 'Un projet sans équipement s’ouvre sur le plan ; un équipement seul, sur son formulaire.',
    options: [{ value: 'device', label: 'Premier équipement' }, { value: 'plan', label: "Plan d'adressage" }, { value: 'configs', label: 'Configurations' }],
  },
  start: {
    category: 'menu', type: 'choice', default: 'home', label: 'Au lancement de Koala',
    help: 'Le dernier projet est repris sans ses mots de passe, jamais gardés dans le navigateur.',
    options: [{ value: 'home', label: 'Accueil' }, { value: 'resume', label: 'Dernier projet' }],
  },

  outputPosition: {
    category: 'work', type: 'choice', default: 'right', label: 'Place de la configuration générée',
    help: 'Masquée, elle reste sur la page « Configurations ». Un équipement seul la montre toujours.',
    options: [{ value: 'right', label: 'À droite' }, { value: 'below', label: 'Dessous' }, { value: 'hidden', label: 'Masquée' }],
  },
  paneBars: {
    category: 'work', type: 'toggle', default: true, label: 'Barres de largeur',
    help: 'Elles règlent la largeur du menu et du formulaire en les glissant. Masquées, les largeurs choisies restent.',
    idle: (s) => s.menuCollapsed === true && s.outputPosition === 'below' && 'Sans effet tant que le menu est replié et que la configuration est dessous.',
  },
  fitSpace: {
    category: 'work', type: 'toggle', default: true, label: 'Ajustement à la place disponible',
    help: 'Le formulaire et ses champs s’élargissent ou se resserrent selon la place que laisse la configuration. Désactivé : tailles fixes.',
  },
  vlanBubble: {
    category: 'work', type: 'toggle', default: true, label: 'Bulle de détails des VLAN', help: 'Réseau et passerelle au survol d’un VLAN dans le formulaire.',
  },

  colors: { category: 'output', type: 'toggle', default: true, label: 'Couleurs des commandes' },
  lineNumbers: { category: 'output', type: 'toggle', default: false, label: 'Numéros de ligne', help: 'À l’écran seulement : jamais copiés.' },
  codeSize: {
    category: 'output', type: 'choice', default: 'm', label: 'Taille du texte de la configuration',
    options: [{ value: 's', label: 'Petite' }, { value: 'm', label: 'Moyenne' }, { value: 'l', label: 'Grande' }],
  },
  explanations: { category: 'output', type: 'toggle', default: false, label: 'Explications dépliées', help: 'Ouvre d’office l’explication de chaque bloc.' },
  comments: { category: 'output', type: 'toggle', default: false, label: 'Commentaires', help: 'Ajoutés au texte copié et aux fichiers.' },
  vlanDetails: {
    category: 'output', type: 'toggle', default: false, label: 'Détails des VLAN', help: 'Réseau de chaque VLAN en commentaire, dans le texte copié et les fichiers.',
  },
  split: { category: 'output', type: 'toggle', default: false, label: 'Un fichier par équipement', help: 'Pour « Tout télécharger », sur la page « Configurations ».' },

  switchModel: { category: 'devices', type: 'choice', default: '2960-24TT', label: 'Modèle de switch', options: models('switch') },
  routerModel: { category: 'devices', type: 'choice', default: '2911', label: 'Modèle de routeur', options: models('router') },
  switchPrefix: {
    category: 'devices', type: 'text', default: 'SW', maxlength: 20, label: 'Début du nom des switchs', help: 'Suivi d’un numéro : SW1, SW2…', check: prefixError,
  },
  routerPrefix: {
    category: 'devices', type: 'text', default: 'R', maxlength: 20, label: 'Début du nom des routeurs', help: 'Suivi d’un numéro : R1, R2…', check: prefixError,
  },
  noDomainLookup: { category: 'devices', type: 'toggle', default: true, label: 'Pas de recherche DNS', help: 'no ip domain-lookup' },
  loggingSync: { category: 'devices', type: 'toggle', default: true, label: 'Console lisible', help: 'logging synchronous' },
  encryptPasswords: { category: 'devices', type: 'toggle', default: true, label: 'Mots de passe chiffrés', help: 'service password-encryption' },
  save: { category: 'devices', type: 'toggle', default: true, label: "Enregistrement sur l'équipement", help: 'write memory, à la fin' },

  hideSecrets: {
    category: 'data', type: 'toggle', default: false, label: 'Masquer les mots de passe de la configuration',
    help: 'À l’écran seulement. « Copier » et « Télécharger » donnent toujours les vrais.',
  },
} as const satisfies Record<string, Option>;

export type OptionId = keyof typeof OPTIONS;
type ValueOf<O> = O extends { type: 'toggle' } ? boolean
  : O extends { type: 'choice'; options: readonly { value: infer V }[] } ? V
  : O extends { type: 'range'; default: null } ? number | null
  : O extends { type: 'range' } ? number : string;
export type Settings = { -readonly [K in OptionId]: ValueOf<(typeof OPTIONS)[K]> };

export const OPTION_IDS = Object.keys(OPTIONS) as OptionId[];

/** Profils d'usage de la préconfiguration (Welcome) : chacun change quelques options d'un coup, le reste garde sa valeur. */
export const PROFILES: readonly { key: string; label: string; help: string; values: Partial<Settings> }[] = [
  { key: 'learn', label: 'Je découvre les configurations', help: 'Explication de chaque bloc dépliée, commentaires dans le texte copié et les fichiers.', values: { explanations: true, comments: true } },
  { key: 'quick', label: 'Je prépare vite mes configurations', help: 'Explications repliées, et Koala rouvre ton dernier projet au lancement.', values: { explanations: false, comments: false, start: 'resume' } },
  { key: 'class', label: 'Je projette Koala en classe', help: 'Texte agrandi, configuration en grand sous le formulaire.', values: { textSize: 130, codeSize: 'l', outputPosition: 'below' } },
];

export const defaultSettings = () => Object.fromEntries(OPTION_IDS.map((id) => [id, OPTIONS[id].default])) as Settings;

/** Valeur acceptable pour cette option ? Lue dans le navigateur ou dans un fichier, elle peut être n'importe quoi. */
export function isValid(id: OptionId, v: unknown): boolean {
  const o: Option = OPTIONS[id];
  switch (o.type) {
    case 'toggle': return typeof v === 'boolean';
    case 'choice': return o.options.some((x) => x.value === v);
    case 'text': return typeof v === 'string' && v.length <= o.maxlength && !o.check(v);
    // Automatique (null) : les limites sont celles de l'écran, pas du curseur.
    case 'range': return o.default === null ? v === null || (typeof v === 'number' && v > 0) : typeof v === 'number' && v >= o.min && v <= o.max;
  }
}
