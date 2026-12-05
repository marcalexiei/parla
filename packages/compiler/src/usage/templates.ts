import { parseSync } from 'oxc-parser';

type Range = readonly [start: number, end: number];

/** Where a comment that starts at `j` ends, or `j` when none does. */
function pastComment(text: string, j: number): number {
  const close = { '//': '\n', '/*': '*/' }[text.slice(j, j + 2)];
  if (close === undefined) {
    return j;
  }
  const end = text.indexOf(close, j + 2);
  return end === -1 ? text.length : end + close.length - 1;
}

/** `{expr}` in Svelte and Astro markup, past a block's keyword: `{#if expr}`, `{@html expr}`. */
function* braceExpressions(text: string, blocks: ReadonlyArray<Range>): Generator<Range> {
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] !== '{') {
      continue;
    }
    // A script's `don't` would open a string that never closes.
    const block = blocks.find(([from, to]) => from <= i && i < to);
    if (block) {
      i = block[1] - 1;
      continue;
    }
    let depth = 0;
    let quote: string | undefined;
    let j = i;
    for (; j < text.length; j += 1) {
      const c = text[j];
      if (quote) {
        if (c === '\\') {
          j += 1;
        } else if (c === quote) {
          quote = undefined;
        }
      } else if (c === '"' || c === "'" || c === '`') {
        quote = c;
      } else if (c === '/') {
        j = pastComment(text, j);
      } else if (c === '{') {
        depth += 1;
      } else if (c === '}') {
        depth -= 1;
        if (depth === 0) {
          break;
        }
      }
    }
    const keyword = /^\s*(?:[#:@/]\w+(?:\s+if)?)?/.exec(text.slice(i + 1, j))?.[0].length ?? 0;
    yield [i + 1 + keyword, j];
    i = j;
  }
}

const MUSTACHE = /\{\{(?<expr>[\s\S]*?)\}\}/g;
// A slot's value is a parameter list, and `v-for`'s reads only what follows `in` or `of`.
const DIRECTIVE = /\s(?<name>v-[\w-]+|[:@#])[^\s=>]*=(?<quote>["'])(?<expr>[\s\S]*?)\k<quote>/g;
const LOOP = /^[\s\S]*?\s(?:in|of)\s/;

/** `{{ expr }}` and directive values in a Vue template. */
function* vueExpressions(text: string): Generator<Range> {
  for (const match of text.matchAll(MUSTACHE)) {
    const expr = match.groups?.['expr'] ?? '';
    yield [match.index + 2, match.index + 2 + expr.length];
  }
  for (const match of text.matchAll(DIRECTIVE)) {
    const { name, expr = '' } = match.groups ?? {};
    if (name === '#' || name === 'v-slot') {
      continue;
    }
    const end = match.index + match[0].length - 1;
    const skip = name === 'v-for' ? (LOOP.exec(expr)?.[0].length ?? 0) : 0;
    yield [end - expr.length + skip, end];
  }
}

// An attribute may hold `>`: `generic="T extends Record<string, number>"`.
const BLOCK =
  /<(?<tag>script|style)\b(?:[^>"']|"[^"]*"|'[^']*')*>(?<body>[\s\S]*?)<\/\k<tag>>|<!--[\s\S]*?-->/g;
const JSX = /<script\b[^>]*\blang=["'][jt]sx["']/;
const FRONTMATTER = /^---\r?\n(?<body>[\s\S]*?)\r?\n---/;

/** The parser's file name: Astro's markup is JSX, as is a script in `lang="tsx"`; else TypeScript. */
export const viewName = (path: string, text: string): string =>
  `${path}.${path.endsWith('.astro') || JSX.test(text) ? 'tsx' : 'ts'}`;

/**
 * A Vue, Svelte or Astro file as one script, every character at its own offset: the scripts, and
 * the template expressions that parse as `;(expr);`, blanks for the rest. `partial` when one did not.
 */
export function scriptView(path: string, text: string): { text: string; partial: boolean } {
  // By UTF-16 unit, as offsets count: a spread would split by code point.
  const view = Array.from({ length: text.length }, (_, i): string =>
    text[i] === '\n' ? '\n' : ' ',
  );
  const copy = (start: number, end: number): void => {
    for (let i = start; i < end; i += 1) {
      view[i] = text[i] ?? ' ';
    }
  };
  const blocks: Array<Range> = [];
  const frontmatter = path.endsWith('.astro') ? FRONTMATTER.exec(text) : null;
  for (const match of [...(frontmatter ? [frontmatter] : []), ...text.matchAll(BLOCK)]) {
    blocks.push([match.index, match.index + match[0].length]);
    const body = match.groups?.['body'];
    if (body !== undefined && match.groups?.['tag'] !== 'style') {
      const start = match.index + match[0].indexOf(body);
      copy(start, start + body.length);
    }
  }
  const name = viewName(path, text);
  const expressions = path.endsWith('.vue') ? vueExpressions(text) : braceExpressions(text, blocks);
  // Written in order, so a `)` the next expression's `;` would overwrite makes `(a)(b)`, which parses.
  const written = new Set<number>();
  let partial = false;
  for (const [start, end] of [...expressions].toSorted(([a], [b]) => a - b)) {
    const inBlock = blocks.some(([from, to]) => from <= start && start < to);
    if (inBlock || /^\s*$/.test(text.slice(start, end))) {
      continue;
    }
    if (parseSync(name, `(${text.slice(start, end)})`).errors.length > 0) {
      partial = true;
      continue;
    }
    copy(start, end);
    // Parenthesised: `{ on: x }` alone would be a block.
    if (start >= 2 && !written.has(start - 2)) {
      view[start - 2] = ';';
    }
    view[start - 1] = '(';
    view[end] = ')';
    if (end + 1 < view.length) {
      view[end + 1] = ';';
    }
    written.add(end).add(end + 1);
  }
  return { text: view.join(''), partial };
}
