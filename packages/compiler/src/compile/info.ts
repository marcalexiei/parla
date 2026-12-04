import type { Model } from 'messageformat';

/** What a custom function's value is: it types the param. */
export type FunctionKind = 'string' | 'number' | 'date' | 'list';

/** Message functions beyond the built-in ones, by what their value is. */
export type CustomFunctions = Readonly<Record<string, FunctionKind>>;

const NUMERIC = new Set(['number', 'integer', 'currency', 'percent', 'unit', 'offset']);

/** MF2 gives the other number functions no selection. */
export const SELECTS = new Set(['number', 'integer', 'percent']);

const DATES = new Set(['date', 'time', 'datetime']);

/** The built-in message functions; the config's `functions` add to them. */
export const BUILTIN_FUNCTIONS: ReadonlySet<string> = new Set([...NUMERIC, ...DATES, 'string']);

/** What a message needs from one parameter. `any` is an unannotated placeholder. */
export type ParamKind =
  | { kind: 'number' }
  | { kind: 'date' }
  | { kind: 'string' }
  | { kind: 'list' }
  | { kind: 'any' }
  | { kind: 'select'; keys: Array<string>; open: boolean };

export interface MessageInfo {
  params: Map<string, Array<ParamKind>>;
  markup: Set<string>;
  rich: boolean;
  /**
   * Set when a `:string` selector's value decides which params a call needs: the params each key
   * needs, `null` for any other string. Unset when every key needs the same.
   */
  branches?: { param: string; needs: Map<string | null, Set<string>> };
  /** Each selector that picks by plural category, with the keys its variants name. */
  plurals: Array<{ type: Intl.PluralRuleType; keys: Set<string> }>;
}

export interface CompiledMessage {
  /** A function body reading params from `p` and the runtime from `$`. */
  body: string;
  info: MessageInfo;
}

export type CustomKinds = ReadonlyMap<string, FunctionKind>;

export function kindOf(fn: Model.FunctionRef | undefined, custom: CustomKinds): ParamKind {
  if (!fn) {
    return { kind: 'any' };
  }
  const declared = custom.get(fn.name);
  if (declared) {
    return { kind: declared };
  }
  if (NUMERIC.has(fn.name)) {
    return { kind: 'number' };
  }
  if (DATES.has(fn.name)) {
    return { kind: 'date' };
  }
  return { kind: 'string' };
}
