import { mf1ToMessageData } from '@messageformat/icu-messageformat-1';
import { parse } from '@messageformat/parser';
import type { Token } from '@messageformat/parser';
import type { Model } from 'messageformat';

import { dateFunction, numberFunction } from './styles.ts';

const TAG = /<(?<close>\/?)(?<name>[A-Za-z][\w-]*)\s*(?<self>\/?)>/g;

/** Stands for a quoted `<` until tags are split; a private-use character no catalog contains. */
const LT = '\uE000';

/**
 * `'<` quotes up to the next `'` (FormatJS): `'<b>'` is the text `<b>`, not markup.
 * Inside, `{`, `}` and `#` are re-quoted for the ICU parser, which quotes only those.
 */
function quoteTags(source: string): string {
  // `''` first: an escaped apostrophe never opens a quote
  return source.replaceAll(/''|'(?<quoted><(?:[^']|'')*)'/g, (match, ...args) => {
    const { quoted } = args.at(-1) as { quoted?: string };
    return quoted === undefined
      ? match
      : quoted.replaceAll(/[{}#]/g, (c) => `'${c}'`).replaceAll('<', LT);
  });
}

/** ICU tags (`<link>…</link>`, a FormatJS convention) become MF2 markup. */
function splitTags(text: string): Model.Pattern {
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

/** The argument's type and style as written: the converter's own options lose part of them. */
function argument(attributes: Model.Attributes | undefined, name: string): string {
  const value = attributes?.[name];
  return value && value !== true ? value.value : '';
}

/** Maps the converter's `:mf1:*` functions onto Parla's canonical function set. */
function normalizeFunction(
  fn: Model.FunctionRef,
  attributes: Model.Attributes | undefined,
): Model.FunctionRef {
  const type = argument(attributes, 'mf1:argType');
  const style = argument(attributes, 'mf1:argStyle');
  switch (type) {
    // A selector's, which has no argument.
    case '':
      return { ...fn, name: fn.name === 'mf1:plural' ? 'number' : fn.name };
    case 'number':
      return numberFunction(style);
    case 'date':
    case 'time':
      return dateFunction(type, style);
    case 'duration':
    case 'spellout':
    case 'ordinal':
      throw new Error(`ICU \`${type}\` is not supported`);
    default:
      if (style) {
        throw new Error(`"${type}" takes no style: "${style}"`);
      }
      // A custom function (`{x, capitalize}`): the compiler checks it against the config.
      return { type: 'function', name: type };
  }
}

function normalizeExpression<E extends Model.Expression>(expr: E): E {
  const { attributes, ...rest } = expr;
  return (
    rest.functionRef
      ? { ...rest, functionRef: normalizeFunction(rest.functionRef, attributes) }
      : rest
  ) as E;
}

function normalizePattern(pattern: Model.Pattern): Model.Pattern {
  const out: Model.Pattern = [];
  for (const part of pattern) {
    if (typeof part === 'string') {
      out.push(...splitTags(part));
    } else if (part.type === 'expression') {
      out.push(normalizeExpression(part));
    } else {
      out.push(part);
    }
  }
  return out;
}

function normalize(msg: Model.Message): Model.Message {
  const declarations = msg.declarations.map((d) => ({
    ...d,
    value: normalizeExpression(d.value),
  })) as Array<Model.Declaration>;
  if (msg.type === 'message') {
    return { type: 'message', declarations, pattern: normalizePattern(msg.pattern) };
  }
  return {
    type: 'select',
    declarations,
    selectors: msg.selectors,
    variants: msg.variants.map((v) => ({ keys: v.keys, value: normalizePattern(v.value) })),
  };
}

// The parser's own quoting: what is left of a text has no `{`.
const QUOTED = /''|'[{}#](?:[^']|'')*'(?!')/gu;

/** Throws on what ICU rejects and the parser takes: a lone `{` as text, a selector with no `other`. */
function check(tokens: ReadonlyArray<Token>): void {
  for (const token of tokens) {
    if (token.type === 'content') {
      if (token.ctx.text.replaceAll(QUOTED, '').includes('{')) {
        throw new Error(`ICU "{" opens no argument: write {name}, or '{' for the character`);
      }
    } else if ('cases' in token) {
      if (!token.cases.some((c) => c.key === 'other')) {
        throw new Error(`ICU ${token.type} of "${token.arg}" has no "other"`);
      }
      for (const c of token.cases) {
        check(c.tokens);
      }
    }
  }
}

/** The converter multiplies selectors; five plurals of Arabic's six forms make 7,776 variants. */
const MAX_VARIANTS = 10_000;

/** Each selector's keys, by argument: the converter joins those of one argument. */
function selectorKeys(
  tokens: ReadonlyArray<Token>,
  out = new Map<string, Set<string>>(),
): Map<string, Set<string>> {
  for (const token of tokens) {
    if ('cases' in token) {
      const id = JSON.stringify([token.type, token.arg, token.pluralOffset]);
      const keys = out.get(id) ?? new Set();
      out.set(id, keys);
      for (const c of token.cases) {
        keys.add(c.key);
        selectorKeys(c.tokens, out);
      }
    }
  }
  return out;
}

/** Throws before the converter writes a message's text once per variant. */
function limitVariants(tokens: ReadonlyArray<Token>): void {
  const count = [...selectorKeys(tokens).values()].reduce((product, { size }) => product * size, 1);
  if (count > MAX_VARIANTS) {
    throw new Error(
      `ICU plurals and selects multiply to over ${MAX_VARIANTS} variants: split the message`,
    );
  }
}

/** `{n}` in a plural of `n` with an offset is a plain number: the converter takes it for `#`. */
function keepNumbers(tokens: ReadonlyArray<Token>, offset?: string): Array<Token> {
  return tokens.map((token) => {
    if (token.type === 'argument' && token.arg === offset) {
      return { type: 'function', arg: token.arg, key: 'number', ctx: token.ctx };
    }
    if ('cases' in token) {
      const own = token.pluralOffset ? token.arg : offset;
      return {
        ...token,
        cases: token.cases.map((c) => ({ ...c, tokens: keepNumbers(c.tokens, own) })),
      };
    }
    return token;
  });
}

/** The compiler's `icu` format: parses one message into the MF2 data model, or throws. */
export const icu = {
  name: 'icu',
  parse: (source: string): Model.Message => {
    let ast;
    try {
      ast = parse(quoteTags(source), { strict: false });
    } catch (error) {
      // Past its first line, which ends in `at line 1 col 5:`, the parser quotes the message.
      const [what = ''] = (error as Error).message.split('\n');
      throw new Error(`ICU ${what.replace(/:$/, ' of the message')}`, { cause: error });
    }
    check(ast);
    limitVariants(ast);
    return normalize(mf1ToMessageData(keepNumbers(ast)));
  },
};
