/** Transforme un texte libre en mot accepté par l'IOS (sans espace ni accent). */
export function toIosWord(s: string, maxLen: number): string {
  return s
    .replace(/[Œœ]/g, (c) => (c === 'Œ' ? 'OE' : 'oe'))
    .replace(/[Ææ]/g, (c) => (c === 'Æ' ? 'AE' : 'ae'))
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-z0-9_.-]/g, '')
    .slice(0, maxLen);
}

/** Supprime les sauts de ligne. */
export const oneLine = (s: string): string => s.replace(/[\r\n]+/g, '');

/** Nom de domaine IOS : ne garde que [A-Za-z0-9.-]. */
export const toDomainName = (s: string): string => s.replace(/[^A-Za-z0-9.-]/g, '');

/** Premier délimiteur de bannière absent du texte. */
export function pickBannerDelimiter(text: string): string {
  return ['#', '^', '$', '%', '~', '@', '*', '&', '|'].find((c) => !text.includes(c)) ?? '#';
}
