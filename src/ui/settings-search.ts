import { plain } from './setting-index';
import { OPTIONS, OPTION_IDS, choicesOf, type Option, type OptionId } from './settings-list';

/** Passages d'un texte à surligner : [début, fin[ dans sa version sans accents ni majuscules (plain). */
export type Finder = (line: string) => [number, number][];

/**
 * Petits mots : tapés avec d'autres, ils ne comptent pas (« taille du texte ») ; seuls les mots qui portent le sens répondent à
 * une lettre. Sinon « l » trouverait chaque « le » et « d » chaque « de ».
 */
const SMALL = new Set(('a à au aux c ce ces d dans de des du elle en est et il ils je l la le les ma mes n ne on ou par pas pour qu que qui s sa se '
  + 'ses si son sont sur ta tes ton tu un une y').split(' '));
const LETTER = /[\p{L}\p{N}]/u;

/** Débuts de mots du texte qui commencent par w ; small : les petits mots répondent aussi. */
function starts(line: string, w: string, small: boolean): [number, number][] {
  const out: [number, number][] = [];
  for (let at = line.indexOf(w); at >= 0; at = line.indexOf(w, at + 1)) {
    if (at > 0 && LETTER.test(line[at - 1])) continue;
    let end = at;
    while (end < line.length && LETTER.test(line[end])) end++;
    // « l » s'arrête dans le petit mot « l' » ; « l'ordi » le dépasse.
    if (small || at + w.length > end || !SMALL.has(line.slice(at, end))) out.push([at, at + w.length]);
  }
  return out;
}

/** Actions de la catégorie « Confidentialité et données » : un bloc, trouvé par les mots qu'il montre. */
export const ACTIONS = {
  export: 'Exporter mes paramètres',
  import: 'Importer des paramètres',
  relaunch: 'Relancer la préconfiguration',
  erase: 'Effacer mes données',
  eraseAll: 'Tout effacer',
  note: 'Tes réglages restent dans ce navigateur. Exporte-les pour les retrouver sur un autre ordinateur. « Tout rétablir » se trouve avec la liste de ce que tu as changé.',
  eraseNote: 'Le projet gardé dans ce navigateur et tous tes réglages. À faire en quittant un ordinateur partagé.',
};
export type ResultId = OptionId | 'actions';

/** Ce que la recherche lit : seulement des textes affichés, du plus parlant au moins parlant. */
const INDEX: { id: ResultId; labels: string[]; rest: string[] }[] = [
  ...OPTION_IDS.map((id) => {
    const o: Option = OPTIONS[id];
    return { id, labels: [plain(o.label)], rest: [[o.say, ...choicesOf(o).map((c) => c.label)].join(' / '), o.help ?? ''].map(plain) };
  }),
  { id: 'actions' as const, labels: [ACTIONS.export, ACTIONS.import, ACTIONS.relaunch, ACTIONS.erase, ACTIONS.eraseAll].map(plain), rest: [ACTIONS.note, ACTIONS.eraseNote].map(plain) },
];

export interface Search {
  /** Du plus pertinent au moins pertinent ; à égalité, dans l'ordre de la page. */
  ids: ResultId[];
  /** Surlignage, avec la règle qui a trouvé : dans un nom de réglage, puis dans les autres textes. */
  inLabel: Finder;
  inText: Finder;
  /** Le texte contient tous les mots cherchés. */
  covers: (text: string) => boolean;
}

/** Recherche dans les paramètres ; null si rien n'est tapé. Chaque mot doit commencer un mot affiché du réglage. */
export function searchSettings(query: string): Search | null {
  const phrase = plain(query).trim().replace(/\s+/g, ' ');
  if (!phrase) return null;
  // « l'ordi » : le petit mot « l », puis « ordi ».
  const all = phrase.split(/[\s']+/).filter(Boolean);
  const strong = all.filter((w) => !SMALL.has(w));
  const run = (words: string[], small: boolean): Search => {
    const inText: Finder = (line) => words.flatMap((w) => starts(line, w, small));
    const inLabel: Finder = (line) => (line.startsWith(phrase) ? [[0, phrase.length]] : inText(line));
    const has = (line: string) => words.every((w) => starts(line, w, small).length);
    const rank = ({ labels, rest }: (typeof INDEX)[number]) => {
      if (labels.some((l) => l.startsWith(phrase))) return 0;
      const near = labels.join(' / ');
      if (has(near)) return 1;
      if (small) return 4;
      if (has(`${near} / ${rest[0]}`)) return 2;
      return has([near, ...rest].join(' / ')) ? 3 : 4;
    };
    const ids = INDEX.map((x) => ({ id: x.id, at: rank(x) })).filter((x) => x.at < 4).sort((a, b) => a.at - b.at).map((x) => x.id);
    return { ids, inLabel, inText, covers: (text) => has(plain(text)) };
  };
  const found = run(strong.length ? strong : all, false);
  // Rien qu'un petit mot (« le ») : à défaut de mieux, les noms de réglages qui le contiennent.
  return found.ids.length || strong.length ? found : run(all, true);
}
