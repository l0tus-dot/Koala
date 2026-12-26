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
  /** Début de la phrase que le choix termine : « Koala s’affiche … en sombre ». */
  say: string;
  help?: string;
  /** Pourquoi l'option n'a pas d'effet pour l'instant (un autre réglage l'annule) ; rien sinon. */
  idle?: (s: Record<string, unknown>) => string | false;
};
export type Option = Common & (
  /** on, off : fin de la phrase selon l'état. */
  | { type: 'toggle'; default: boolean; on: string; off: string }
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

const docked = (s: Record<string, unknown>) => s.nav === 'dock' && 'Sans effet avec le dock : il n’y a plus de menu à gauche.';

export const OPTIONS = {
  theme: {
    category: 'look', type: 'choice', default: 'system', label: 'Thème', say: 'Koala s’affiche', help: '« Comme l’ordinateur » suit le réglage clair ou sombre de ton système.',
    options: [{ value: 'system', label: 'comme l’ordinateur' }, { value: 'light', label: 'en clair' }, { value: 'dark', label: 'en sombre' }],
  },
  textSize: {
    category: 'look', type: 'range', default: 100, min: 90, max: 150, step: 10, unit: '%', label: 'Taille du texte', say: 'Le texte est à',
    help: 'Agrandit tout Koala.',
  },
  contrast: {
    category: 'look', type: 'toggle', default: false, label: 'Contraste renforcé', say: 'Textes et bordures sont', on: 'plus marqués', off: 'normaux',
  },
  motion: {
    category: 'look', type: 'choice', default: 'system', label: 'Animations', say: 'Les animations', help: 'Réduites : plus rien ne bouge dans Koala.',
    options: [{ value: 'system', label: 'suivent l’ordinateur' }, { value: 'reduced', label: 'sont toujours réduites' }],
  },
  decor: {
    category: 'look', type: 'choice', default: 'wood', label: 'Décorations', say: 'Autour de ton travail :', help: 'Des dessins discrets. Le changement est immédiat.',
    options: DECORS, preview: true, idle: (s) => s.contrast === true && 'Masquées tant que « Contraste renforcé » est activé.',
  },
  fields: {
    category: 'look', type: 'choice', default: 'phrase', label: 'Style des menus et recherches', say: 'Les menus déroulants',
    help: 'En phrase : des mots soulignés, et une règle d’ACL se lit d’une traite. Au surligneur : un trait sous le champ, un coup de surligneur sur le choix.',
    options: [{ value: 'phrase', label: 'se lisent comme une phrase' }, { value: 'marker', label: 'sont passés au surligneur' }],
  },

  nav: {
    category: 'menu', type: 'choice', default: 'bar', label: 'Disposition des boutons', say: 'Les boutons de Koala sont',
    help: '« Dans le menu Koala » : Accueil, Ouvrir et Paramètres se rangent sous le nom Koala. « Dans un dock » : le menu vert passe en bas, le travail prend toute la largeur.',
    options: [{ value: 'bar', label: 'rangés en haut' }, { value: 'menu', label: 'dans le menu Koala' }, { value: 'dock', label: 'dans un dock, en bas' }],
  },
  menuCollapsed: {
    category: 'menu', type: 'toggle', default: false, label: 'Menu replié', say: 'Le menu de gauche est', on: 'replié', off: 'ouvert', help: 'Une colonne étroite, avec les icônes et les noms.', idle: docked,
  },
  sideWidth: {
    category: 'menu', type: 'range', default: null, min: 208, max: 384, step: 8, unit: 'px', label: 'Largeur du menu', say: 'Largeur :',
    help: 'Se règle aussi en glissant le bord du menu.', idle: (s) => docked(s) || (s.menuCollapsed === true && 'Sans effet tant que le menu est replié.'),
  },
  deviceSort: {
    category: 'menu', type: 'choice', default: 'added', label: 'Ordre des équipements', say: 'Les équipements sont rangés',
    help: 'Dans le menu et sur la page « Configurations ». « Comme je les place » : glisse une carte du menu pour la déplacer. Les autres choix ne changent pas cet ordre.',
    options: [
      { value: 'added', label: 'comme je les place' }, { value: 'name', label: 'par nom' }, { value: 'kind', label: 'switchs puis routeurs' },
      { value: 'problems', label: 'problèmes d’abord' },
    ],
  },
  openPage: {
    category: 'menu', type: 'choice', default: 'device', label: 'Page affichée en ouvrant un projet', say: 'Un projet s’ouvre sur',
    help: 'Un projet sans équipement s’ouvre sur le plan, ou sur le schéma si tu le choisis ; un équipement seul, sur son formulaire.',
    options: [{ value: 'device', label: 'le premier équipement' }, { value: 'plan', label: 'le plan d’adressage' }, { value: 'schema', label: 'le schéma' }, { value: 'configs', label: 'les configurations' }, { value: 'tests', label: 'les tests' }],
  },
  start: {
    category: 'menu', type: 'choice', default: 'home', label: 'Au lancement de Koala', say: 'Koala démarre sur',
    help: 'Le dernier projet est repris sans ses mots de passe, jamais gardés dans le navigateur.',
    options: [{ value: 'home', label: 'l’accueil' }, { value: 'resume', label: 'le dernier projet' }],
  },

  outputPosition: {
    category: 'work', type: 'choice', default: 'right', label: 'Place de la configuration générée', say: 'La configuration se place',
    help: 'Masquée, elle reste sur la page « Configurations ». Un équipement seul la montre toujours.',
    options: [{ value: 'right', label: 'à droite' }, { value: 'below', label: 'dessous' }, { value: 'hidden', label: 'nulle part' }],
  },
  fitSpace: {
    category: 'work', type: 'toggle', default: true, label: 'Ajustement à la place disponible', say: 'Le formulaire', on: 's’ajuste à la place libre', off: 'garde une largeur fixe',
    help: 'Le formulaire et ses champs s’élargissent ou se resserrent selon la place que laisse la configuration.',
  },
  vlanBubble: {
    category: 'work', type: 'toggle', default: true, label: 'Bulle de détails des VLAN', say: 'Au survol d’un VLAN,', on: 'une bulle montre son réseau', off: 'rien ne s’affiche', help: 'Réseau et passerelle au survol d’un VLAN dans le formulaire.',
  },

  colors: { category: 'output', type: 'toggle', default: true, label: 'Couleurs des commandes', say: 'Les commandes sont', on: 'en couleurs', off: 'd’une seule couleur' },
  lineNumbers: { category: 'output', type: 'toggle', default: false, label: 'Numéros de ligne', say: 'Les lignes sont', on: 'numérotées', off: 'sans numéro', help: 'À l’écran seulement : jamais copiés.' },
  codeSize: {
    category: 'output', type: 'choice', default: 'm', label: 'Taille du texte de la configuration', say: 'Le texte est',
    options: [{ value: 's', label: 'petit' }, { value: 'm', label: 'moyen' }, { value: 'l', label: 'grand' }],
  },
  explanations: { category: 'output', type: 'toggle', default: false, label: 'Explications dépliées', say: 'Les explications sont', on: 'dépliées', off: 'repliées', help: 'Ouvre d’office l’explication de chaque bloc.' },
  comments: { category: 'output', type: 'toggle', default: false, label: 'Commentaires', say: 'Le texte copié et les fichiers sont', on: 'commentés', off: 'sans commentaires' },
  vlanDetails: {
    category: 'output', type: 'toggle', default: false, label: 'Détails des VLAN', say: 'Le réseau de chaque VLAN est', on: 'noté en commentaire', off: 'laissé de côté', help: 'Dans la configuration affichée, le texte copié et les fichiers.',
  },
  split: { category: 'output', type: 'toggle', default: false, label: 'Un fichier par équipement', say: '« Tout télécharger » donne', on: 'un fichier par équipement', off: 'un seul fichier', help: 'Pour « Tout télécharger », sur la page « Configurations ».' },

  switchModel: { category: 'devices', type: 'choice', default: '2960-24TT', label: 'Modèle de switch', say: 'Un nouveau switch est un', options: models('switch') },
  routerModel: { category: 'devices', type: 'choice', default: '2911', label: 'Modèle de routeur', say: 'Un nouveau routeur est un', options: models('router') },
  switchPrefix: {
    category: 'devices', type: 'text', default: 'SW', maxlength: 20, label: 'Début du nom des switchs', say: 'Son nom commence par', help: 'Suivi d’un numéro : SW1, SW2…', check: prefixError,
  },
  routerPrefix: {
    category: 'devices', type: 'text', default: 'R', maxlength: 20, label: 'Début du nom des routeurs', say: 'Son nom commence par', help: 'Suivi d’un numéro : R1, R2…', check: prefixError,
  },
  noDomainLookup: { category: 'devices', type: 'toggle', default: true, label: 'Pas de recherche DNS', say: 'La recherche DNS est', on: 'coupée', off: 'laissée active', help: 'no ip domain-lookup' },
  loggingSync: { category: 'devices', type: 'toggle', default: true, label: 'Console lisible', say: 'Les messages de la console', on: 'ne coupent pas la saisie', off: 'arrivent à tout moment', help: 'logging synchronous' },
  encryptPasswords: { category: 'devices', type: 'toggle', default: true, label: 'Mots de passe chiffrés', say: 'Les mots de passe sont', on: 'chiffrés', off: 'en clair', help: 'service password-encryption' },
  save: { category: 'devices', type: 'toggle', default: true, label: "Enregistrement sur l'équipement", say: 'À la fin, la configuration', on: 'est enregistrée sur l’équipement', off: 'reste en mémoire vive', help: 'write memory, à la fin' },

  hideSecrets: {
    category: 'data', type: 'toggle', default: false, label: 'Masquer les mots de passe de la configuration', say: 'À l’écran, ils sont', on: 'masqués', off: 'visibles',
    help: '« Copier » et « Télécharger » donnent toujours les vrais.',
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
  { key: 'learn', label: 'Je découvre les configurations', help: 'Chaque partie est expliquée, à l’écran comme dans le texte copié.', values: { explanations: true, comments: true } },
  { key: 'quick', label: 'Je prépare vite mes configurations', help: 'Juste les commandes, et ton dernier projet rouvert au lancement.', values: { explanations: false, comments: false, start: 'resume' } },
  { key: 'class', label: 'Je projette Koala en classe', help: 'Tout s’affiche en plus grand, lisible du fond de la salle.', values: { textSize: 130, codeSize: 'l', outputPosition: 'below' } },
];

export const defaultSettings = () => Object.fromEntries(OPTION_IDS.map((id) => [id, OPTIONS[id].default])) as Settings;

/** Choix d'une option, celui d'origine d'abord pour un oui ou non ; vide pour un curseur ou un texte. */
export function choicesOf(o: Option): readonly { value: string | boolean; label: string }[] {
  if (o.type === 'toggle') return [o.default, !o.default].map((value) => ({ value, label: value ? o.on : o.off }));
  return o.type === 'choice' ? o.options : [];
}

/** Valeur telle que la page la dit : « en sombre », « 120 % », « automatique ». */
export function valueText(id: OptionId, v: unknown): string {
  const o: Option = OPTIONS[id];
  if (o.type === 'range') return v === null ? 'automatique' : `${Math.round(Number(v))} ${o.unit}`;
  return choicesOf(o).find((c) => c.value === v)?.label ?? String(v);
}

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
