/** Remplace les ligatures et retire les accents (« Élèves » → « Eleves », « Œuvre » → « OEuvre »). */
function transliterate(s: string): string {
  // Sans accent ni ligature, le cas courant : rien à remplacer.
  if (/^[\x00-\x7f]*$/.test(s)) return s;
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

/** Longueur maximale de la bannière et des descriptions écrites. */
export const TEXT_MAX = 200;

/** Bannière ou description telle qu'elle est écrite : toIosText coupé à TEXT_MAX caractères. */
export const toShortText = (s: string): string => toIosText(s).slice(0, TEXT_MAX).trim();

/**
 * Mot de passe nettoyé : sans caractère de contrôle (saut de ligne, tabulation…), de format (invisible, comme l'espace
 * de largeur nulle) ni séparateur de ligne ou de paragraphe, et sans espace au début ni à la fin.
 */
export function toSecret(s: string): string {
  return s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').trim();
}

/** Mot de passe qu'un chiffre seul ouvre (« 5 abc », « 7 », « 0 x ») : l'IOS lirait ce chiffre comme un type de chiffrement. */
export const hasTypePrefix = (s: string): boolean => /^\s*\d(\s|$)/.test(toSecret(s));

/** Mot de passe tel qu'il est écrit : vide (ligne omise) s'il ne reste rien ou s'il commence par un type de chiffrement. */
export const writtenSecret = (s: string): string => (hasTypePrefix(s) ? '' : toSecret(s));

/** Longueur maximale d'un mot de passe de ligne (console, VTY) : au-delà, l'IOS le tronque. */
export const LINE_PASSWORD_MAX = 25;

/** Nom de domaine IOS : accents retirés, ne garde que [A-Za-z0-9.-]. */
export const toDomainName = (s: string): string => transliterate(s).replace(/[^A-Za-z0-9.-]/g, '');

/** Utilisateur SSH tel qu'il est écrit. */
export const toUsername = (s: string): string => toIosWord(s, 64);

/** Premier délimiteur de bannière absent du texte. */
export function pickBannerDelimiter(text: string): string {
  return ['#', '^', '$', '%', '~', '@', '*', '&', '|'].find((c) => !text.includes(c)) ?? '#';
}
