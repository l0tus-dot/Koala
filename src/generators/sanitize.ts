/** Remplace les ligatures et retire les accents (« Élèves » → « Eleves », « Œuvre » → « OEuvre »). */
function transliterate(s: string): string {
  return s
    .replace(/[Œœ]/g, (c) => (c === 'Œ' ? 'OE' : 'oe'))
    .replace(/[Ææ]/g, (c) => (c === 'Æ' ? 'AE' : 'ae'))
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

/** Transforme un texte libre en mot accepté par l'IOS (sans espace, accent ni « ? »). */
export function toIosWord(s: string, maxLen: number): string {
  return transliterate(s.trim())
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-z0-9_.-]/g, '')
    .slice(0, maxLen);
}

/**
 * Texte libre sur une ligne (bannière, description), en ASCII : accents retirés, guillemets et tirets
 * typographiques remplacés, « ? » retiré (il déclenche l'aide de l'IOS), espaces regroupés.
 */
export function toIosText(s: string): string {
  return transliterate(s)
    .replace(/[«»“”„]/g, '"')
    .replace(/[‘’‚]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/…/g, '...')
    .replace(/\?/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/**
 * Nom d'équipement : espaces et « _ » deviennent « - », ne restent que lettres, chiffres et tirets (63 au plus).
 * Vide si le résultat ne commence pas par une lettre (la commande hostname est alors omise).
 */
export function toHostname(s: string): string {
  const word = transliterate(s.trim())
    .replace(/[\s_]+/g, '-')
    .replace(/[^A-Za-z0-9-]/g, '')
    .slice(0, 63);
  return /^[A-Za-z]/.test(word) ? word : '';
}

/** Nom propre à l'équipement (ni vide, ni invalide, ni « Switch » / « Router ») : exigé pour générer la clé RSA. */
export function isCustomHostname(s: string): boolean {
  const h = toHostname(s).toLowerCase();
  return h !== '' && h !== 'switch' && h !== 'router';
}

/** Supprime les sauts de ligne. */
export const oneLine = (s: string): string => s.replace(/[\r\n]+/g, '');

/** Nom de domaine IOS : ne garde que [A-Za-z0-9.-]. */
export const toDomainName = (s: string): string => s.replace(/[^A-Za-z0-9.-]/g, '');

/** Premier délimiteur de bannière absent du texte. */
export function pickBannerDelimiter(text: string): string {
  return ['#', '^', '$', '%', '~', '@', '*', '&', '|'].find((c) => !text.includes(c)) ?? '#';
}
