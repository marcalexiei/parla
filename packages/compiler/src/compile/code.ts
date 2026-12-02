import type { Model } from 'messageformat';

import { CompileError } from './error.ts';

export function literalValue(value: string): string {
  if (/^-?\d+(?:\.\d+)?$/.test(value)) {
    // `02` would be a legacy octal literal: a syntax error in the chunk, which is a module
    return String(Number(value));
  }
  if (value === 'true' || value === 'false') {
    return value;
  }
  return JSON.stringify(value);
}

/** Where markup finds its callback, without what objects inherit: a check at run time costs 30%. */
export const params = (markup: string): string =>
  markup in Object.prototype ? '{ __proto__: null, ...p }' : 'p';

/** A call's `{ __proto__: value }` sets the object's prototype, so the message would never get it. */
export function checkName(name: string): void {
  if (name === '__proto__') {
    throw new CompileError('a param or markup cannot be named "__proto__": rename it');
  }
}

/** A parser that assigns a `__proto__` option sets the prototype instead, dropping the option. */
export function checkOptions(options: object | undefined): void {
  if (options && Object.getPrototypeOf(options) !== Object.prototype) {
    throw new CompileError('an option cannot be named "__proto__": rename it');
  }
}

/** `:offset`'s `add` or `subtract`, as an operation. */
export function offsetBy({ options = {} }: Model.FunctionRef): string {
  const [[name, value] = [], ...rest] = Object.entries(options);
  const isDigits = value?.type === 'literal' && /^\d+$/.test(value.value);
  if (!isDigits || rest.length > 0 || (name !== 'add' && name !== 'subtract')) {
    throw new CompileError(':offset needs one literal integer, add or subtract');
  }
  return `${name === 'add' ? '+' : '-'} ${Number(value.value)}`;
}

/** The number a selector picks by: the one its function writes. */
export function selected(name: string, raw: string): string {
  if (name === 'integer') {
    return `Math.round(Number(${raw}))`;
  }
  // Rounded, as 0.29 * 100 is 28.999999999999996.
  return name === 'percent' ? `Math.round(Number(${raw}) * 1e4) / 100` : raw;
}
