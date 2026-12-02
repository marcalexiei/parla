import type { Model } from 'messageformat';

const TAG = /<(?<close>\/?)(?<name>[A-Za-z][\w-]*)\s*(?<self>\/?)>/g;

/** Stands for a quoted `<` until tags are split; a private-use character no catalog contains. */
const LT = '\uE000';

/**
 * `'<` quotes up to the next `'` (FormatJS): `'<b>'` is the text `<b>`, not markup.
 * Inside, `{`, `}` and `#` are re-quoted for the ICU parser, which quotes only those.
 */
export function quoteTags(source: string): string {
  // `''` first: an escaped apostrophe never opens a quote
  return source.replaceAll(/''|'(?<quoted><(?:[^']|'')*)'/g, (match, ...args) => {
    const { quoted } = args.at(-1) as { quoted?: string };
    return quoted === undefined
      ? match
      : quoted.replaceAll(/[{}#]/g, (c) => `'${c}'`).replaceAll('<', LT);
  });
}

/** ICU tags (`<link>…</link>`, a FormatJS convention) become MF2 markup. */
export function splitTags(text: string): Model.Pattern {
  const out: Model.Pattern = [];
  const push = (slice: string): void => {
    out.push(slice.replaceAll(LT, '<'));
  };
  let last = 0;
  for (const m of text.matchAll(TAG)) {
    if (m.index > last) {
      push(text.slice(last, m.index));
    }
    const { close, name = '', self } = m.groups ?? {};
    let kind: Model.Markup['kind'] = 'open';
    if (close) {
      kind = 'close';
    } else if (self) {
      kind = 'standalone';
    }
    out.push({ type: 'markup', kind, name });
    last = m.index + m[0].length;
  }
  if (last < text.length) {
    push(text.slice(last));
  }
  return out;
}
