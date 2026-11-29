/** Transforme un texte libre en mot accepté par l'IOS (sans espace ni accent). */
export function toIosWord(s: string, maxLen: number): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-z0-9_.-]/g, '')
    .slice(0, maxLen);
}

/** Premier délimiteur de bannière absent du texte. */
export function pickBannerDelimiter(text: string): string {
  return ['#', '^', '$', '%', '~'].find((c) => !text.includes(c)) ?? '#';
}
