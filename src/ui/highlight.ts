/** Coloration d'une ligne de configuration IOS : purement visuelle, le texte reste identique. */
export type TokenKind = 'plain' | 'comment' | 'keyword' | 'iface' | 'addr';
export type Token = { text: string; kind: TokenKind };

const IFACE = /^(GigabitEthernet|FastEthernet|Ethernet|Serial|Vlan|Loopback|Port-channel|TenGigabitEthernet)\d/i;
const ADDR = /^\d{1,3}(\.\d{1,3}){3}(\/\d{1,2})?$/;

export function highlightLine(line: string): Token[] {
  if (line.trimStart().startsWith('!')) return [{ text: line, kind: 'comment' }];
  const out: Token[] = [];
  let words = 0;
  let afterNo = false;
  for (const part of line.split(/(\s+)/)) {
    if (!part) continue;
    if (/^\s+$/.test(part)) {
      out.push({ text: part, kind: 'plain' });
      continue;
    }
    words++;
    // La commande : premier mot, et celui qui suit un « no ».
    const kind: TokenKind = words === 1 || afterNo ? 'keyword'
      : IFACE.test(part) ? 'iface'
      : ADDR.test(part) ? 'addr'
      : 'plain';
    afterNo = words === 1 && part === 'no';
    out.push({ text: part, kind });
  }
  return out;
}

/** Mot de passe d'une ligne remplacé par des points, à l'écran seulement (même longueur pour tous : elle ne dit rien). */
export const maskSecret = (line: string): string => line.replace(/^(enable secret | password |username \S+ secret ).+$/, '$1••••••');

/** Le texte montre au moins un mot de passe. */
export const hasSecret = (text: string): boolean => text.split('\n').some((l) => maskSecret(l) !== l);
