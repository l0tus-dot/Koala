import type { Block } from './types';

const WIDTH = 76;

const MAX_QUOTED = 40;

/** Mots du texte ; une expression « … » de 40 caractères au plus reste un seul mot. */
function tokens(text: string): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (words[i].startsWith('«')) {
      const end = words.findIndex((w, j) => j >= i && w.includes('»'));
      const quoted = end >= 0 ? words.slice(i, end + 1).join(' ') : '';
      if (quoted && quoted.length <= MAX_QUOTED) {
        out.push(quoted);
        i = end;
        continue;
      }
    }
    out.push(words[i]);
  }
  return out;
}

function wrap(text: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (const word of tokens(text)) {
    if (cur && cur.length + 1 + word.length > WIDTH) {
      out.push(cur);
      cur = word;
    } else {
      cur = cur ? `${cur} ${word}` : word;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function renderBlock(block: Block, comments: boolean): string[] {
  if (block.lines.length === 0) return [];
  if (!comments) return block.lines;
  return [
    `! === ${block.title} ===`,
    ...wrap(block.explanation).map((l) => `! ${l}`),
    ...block.lines,
    '!',
  ];
}

export function renderConfig(blocks: Block[], opts: { comments: boolean }): string {
  const out = ['enable'];
  const config = blocks.filter((b) => b.mode === 'config' && b.lines.length > 0);
  // Pas de « configure terminal » / « end » vides (bloc exec copié seul, tous les blocs exclus).
  if (config.length) out.push('configure terminal', ...config.flatMap((b) => renderBlock(b, opts.comments)), 'end');
  for (const b of blocks) if (b.mode === 'exec') out.push(...renderBlock(b, opts.comments));
  return out.join('\n') + '\n';
}
