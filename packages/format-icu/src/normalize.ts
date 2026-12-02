import type { Model } from 'messageformat';

import { dateFunction, numberFunction } from './styles.ts';
import { splitTags } from './tags.ts';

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

export function normalize(msg: Model.Message): Model.Message {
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
