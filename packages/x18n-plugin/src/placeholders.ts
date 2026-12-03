import { compileMessage } from '@parlajs/compiler';

import type { Declared, Placeholder, PlaceholderSyntax } from './types.ts';

// A namespace's format is in parla's config, which a placeholder syntax never sees: only MF2
// writes `{$name}` or starts with a declaration, and ICU is tried first. Other formats are known for
// the messages `declare` read.
const MF2_ONLY = /\{\s*\$|^\s*\.(?:input|local|match)\b/;

/** Params and markup a message reads, through parla's own parsers. Throws on invalid syntax. */
function messageNames(value: string, declared: Declared): Array<string> {
  const own = declared.syntaxes.get(value);
  const builtIn = (MF2_ONLY.test(value) ? ['mf2'] : ['icu', 'mf2']).flatMap(
    (id) => declared.formats.get(id) ?? [],
  );
  let firstError: Error | undefined;
  for (const format of own ? [own] : builtIn) {
    try {
      const { info } = compileMessage(format.parse(value), { custom: declared.functions });
      return [...new Set([...info.params.keys(), ...info.markup])];
    } catch (error) {
      firstError ??= error as Error;
    }
  }
  // No config reads ICU or MF2, so this message has no syntax to check.
  if (firstError === undefined) {
    return [];
  }
  throw firstError;
}

/** Where `name` opens a placeholder or tag (`{name`, `{$name`, `{#name`, `<name`), not inside text. */
function nameAt(value: string, name: string): number {
  const escaped = name.replaceAll(/[$()*+.?[\\\]^{|}-]/g, String.raw`\$&`);
  const match = new RegExp(String.raw`[{<]\s*[$#/]?\s*(?:${escaped})(?![\w.-])`).exec(value);
  return match ? match.index + match[0].length - name.length : value.indexOf(name);
}

export const placeholders = (declared: Declared): PlaceholderSyntax => ({
  id: 'parla',
  example: '{name}',
  implicit: declared.markup,
  find(value): Array<Placeholder> {
    let names: Array<string>;
    try {
      names = messageNames(value, declared);
    } catch {
      return [];
    }
    return names.map((name): Placeholder => {
      const start = Math.max(nameAt(value, name), 0);
      return { syntax: 'parla', text: name, name, range: { start, end: start + name.length } };
    });
  },
  validate(value): Array<string> {
    try {
      messageNames(value, declared);
      return [];
    } catch (error) {
      return [(error as Error).message];
    }
  },
});
