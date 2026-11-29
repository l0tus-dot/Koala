import type { Block } from './types';

const WIDTH = 76;

function wrap(text: string): string[] {
  const out: string[] = [];
  let cur = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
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
  const out = ['enable', 'configure terminal'];
  for (const b of blocks) if (b.mode === 'config') out.push(...renderBlock(b, opts.comments));
  out.push('end');
  for (const b of blocks) if (b.mode === 'exec') out.push(...renderBlock(b, opts.comments));
  return out.join('\n') + '\n';
}
