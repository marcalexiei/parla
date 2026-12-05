import { parseMessage, validate } from 'messageformat';
import type { MessageSyntaxError, Model } from 'messageformat';

/** What each error means, and what to write instead. */
const SENTENCES: Record<MessageSyntaxError['type'], string> = {
  'bad-escape': String.raw`a "\" escapes only "\", "{", "}" or, in a |literal|, "|"`,
  'bad-input-expression': '.input takes a variable: .input {$count :number}',
  'duplicate-attribute': 'an attribute is given twice: keep one',
  'duplicate-declaration': 'a variable is declared twice, or after its use: rename it',
  'duplicate-option-name': 'an option is given twice: keep one',
  'duplicate-variant': 'two variants have the same keys: keep one',
  'empty-token': 'a name is missing: write one after "$", ":" or "@"',
  'extra-content': 'text follows the message: after .input, .local or .match it goes in {{…}}',
  'key-mismatch': 'a variant has another number of keys than .match has selectors',
  'missing-fallback': '.match needs a variant of "*" keys only: add * {{…}}',
  'missing-selector-annotation':
    '.match reads a variable with no function: declare it with .input {$n :number} or :string',
  'missing-syntax': 'a "}" is missing',
  'parse-error': 'this is not MF2',
};

/** Ten characters each side of `start`, on one line. */
function near(source: string, start: number): string {
  const from = Math.max(0, start - 10);
  const text = `${from > 0 ? '…' : ''}${source.slice(from, start + 10)}${start + 10 < source.length ? '…' : ''}`;
  return `, at ${start}: ${JSON.stringify(text)}`;
}

/** The compiler's `mf2` format: parses and validates one message, or throws. */
export const mf2 = {
  name: 'mf2',
  parse: (source: string): Model.Message => {
    try {
      const msg = parseMessage(source);
      validate(msg);
      return msg;
    } catch (error) {
      // Both throw only syntax errors, data model ones included.
      const { type, start, message } = error as MessageSyntaxError;
      // The parser names what it expected, `Missing }}` or `Missing ' '` where `}` would also do.
      const expected = /^Missing (?<expected>.+?)(?: at \d+)?$/
        .exec(message)
        ?.groups?.['expected']?.replaceAll("'", '')
        .trim();
      const sentence = expected === undefined ? SENTENCES[type] : `"${expected || '}'}" is missing`;
      throw new Error(`MF2 ${sentence}${start >= 0 ? near(source, start) : ''}`, {
        cause: error,
      });
    }
  },
};
