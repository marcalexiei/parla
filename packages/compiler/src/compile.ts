// oxlint-disable max-classes-per-file -- the compiler, its error and its chunk scope belong together
import type { Model } from 'messageformat';

import { inheritedOptions, intlOptions } from './options.ts';

/** What a custom function's value is: it types the param. */
export type FunctionKind = 'string' | 'number' | 'date';

/** Message functions beyond the built-in ones, by what their value is. */
export type CustomFunctions = Readonly<Record<string, FunctionKind>>;

const NUMERIC = new Set(['number', 'integer', 'currency', 'percent', 'unit', 'offset']);
/** MF2 gives the other number functions no selection. */
const SELECTS = new Set(['number', 'integer', 'percent']);
const DATES = new Set(['date', 'time', 'datetime']);
/** The built-in message functions; the config's `functions` add to them. */
export const BUILTIN_FUNCTIONS: ReadonlySet<string> = new Set([...NUMERIC, ...DATES, 'string']);

/** What a message needs from one parameter. `any` is an unannotated placeholder. */
export type ParamKind =
  | { kind: 'number' }
  | { kind: 'date' }
  | { kind: 'string' }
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

export class CompileError extends Error {
  override name = 'CompileError';
}

/** Module-level constants shared by every message in one generated chunk. */
export class ModuleScope {
  readonly consts: Array<string> = [];
  private readonly seen = new Map<string, string>();
  hoist(code: string): string {
    let name = this.seen.get(code);
    if (!name) {
      name = `v${this.consts.length}`;
      this.consts.push(`const ${name} = ${code};`);
      this.seen.set(code, name);
    }
    return name;
  }
}

interface Binding {
  raw: string;
  fn?: Model.FunctionRef;
  param?: string;
}

function literalValue(value: string): string {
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
const params = (markup: string): string =>
  markup in Object.prototype ? '{ __proto__: null, ...p }' : 'p';

/** A call's `{ __proto__: value }` sets the object's prototype, so the message would never get it. */
function checkName(name: string): void {
  if (name === '__proto__') {
    throw new CompileError('a param or markup cannot be named "__proto__": rename it');
  }
}

function kindOf(fn: Model.FunctionRef | undefined, custom: CustomKinds): ParamKind {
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

/** `:offset`'s `add` or `subtract`, as an operation. */
function offsetBy({ options = {} }: Model.FunctionRef): string {
  const [[name, value] = [], ...rest] = Object.entries(options);
  const isDigits = value?.type === 'literal' && /^\d+$/.test(value.value);
  if (!isDigits || rest.length > 0 || (name !== 'add' && name !== 'subtract')) {
    throw new CompileError(':offset needs one literal integer, add or subtract');
  }
  return `${name === 'add' ? '+' : '-'} ${Number(value.value)}`;
}

/** The number a selector picks by: the one its function writes. */
function selected(name: string, raw: string): string {
  if (name === 'integer') {
    return `Math.round(Number(${raw}))`;
  }
  // Rounded, as 0.29 * 100 is 28.999999999999996.
  return name === 'percent' ? `Math.round(Number(${raw}) * 1e4) / 100` : raw;
}

interface Selector {
  numeric: boolean;
  raw: string;
  options: string;
}

function switchOn(value: string, cases: ReadonlyMap<string, string>): string {
  const body = [...cases].map(([key, code]) => `case ${key}: return ${code};`);
  return body.length > 0 ? `switch (${value}) { ${body.join(' ')} } ` : '';
}

/** One selector needs no `pick`: exact numbers first, then the category or text, then the catch-all. */
function single(
  { numeric, raw, options }: Selector,
  variants: ReadonlyArray<{ key: string | null; code: string }>,
): string {
  const exact = new Map<string, string>();
  const named = new Map<string, string>();
  let rest: string | undefined;
  for (const { key, code } of variants) {
    if (key === null) {
      rest ??= code;
      continue;
    }
    // A letter starts a category, never a number.
    const isExact = numeric && (key.codePointAt(0) ?? 65) < 65;
    const cases = isExact ? exact : named;
    const literal = isExact ? String(Number(key)) : JSON.stringify(key);
    cases.set(literal, cases.get(literal) ?? code);
  }
  // Both formats require a catch-all; without one, `pick` takes the last variant too.
  rest ??= variants.at(-1)?.code ?? '""';
  const number = `Number(${raw})`;
  const value = numeric ? `$.c(${raw}${options})` : `$.s(${raw})`;
  if (exact.size > 1 || named.size > 1) {
    return `{ ${switchOn(number, exact)}${switchOn(value, named)}return ${rest}; }`;
  }
  let code = rest;
  for (const [key, matched] of named) {
    code = `${value} === ${key} ? ${matched} : ${code}`;
  }
  for (const [key, matched] of exact) {
    code = `${number} === ${key} ? ${matched} : ${code}`;
  }
  return code;
}

export interface CompileOptions {
  readonly scope?: ModuleScope;
  readonly custom?: CustomFunctions;
  /** The locale whose plural rules apply, when not the chunk's. */
  readonly pluralsOf?: string | undefined;
}

type CustomKinds = ReadonlyMap<string, FunctionKind>;

class MessageCompiler {
  private readonly vars = new Map<string, Binding>();
  private readonly scope: ModuleScope;
  private readonly custom: CustomKinds;
  readonly info: MessageInfo = { params: new Map(), markup: new Set(), rich: false, plurals: [] };
  /** The params read outside any variant, and those the variant being compiled reads. */
  private readonly shared = new Set<string>();
  private reads: Set<string> | undefined;
  private readonly pluralsOf: string | undefined;

  constructor({ scope = new ModuleScope(), custom = {}, pluralsOf }: CompileOptions) {
    this.scope = scope;
    this.custom = new Map(Object.entries(custom));
    this.pluralsOf = pluralsOf;
  }

  private record(param: string, kind: ParamKind): void {
    checkName(param);
    const list = this.info.params.get(param) ?? [];
    list.push(kind);
    this.info.params.set(param, list);
    (this.reads ?? this.shared).add(param);
  }

  private resolve(name: string): Binding {
    return this.vars.get(name) ?? { raw: `p[${JSON.stringify(name)}]`, param: name };
  }

  private options(fn: Model.FunctionRef, extra: Record<string, Model.Literal> = {}): string {
    const entries = Object.entries({ ...this.resolved(fn), ...extra });
    if (entries.length === 0) {
      return '';
    }
    const parts = entries.map(
      ([k, v]) =>
        `${JSON.stringify(k)}: ${v.type === 'literal' ? literalValue(v.value) : this.variable(v)}`,
    );
    const code = `{ ${parts.join(', ')} }`;
    const constant = entries.every(([, v]) => v.type === 'literal');
    return `, ${constant ? this.scope.hoist(code) : code}`;
  }

  /** An option's variable, which the call then needs as it does any placeholder. */
  private variable({ name }: Model.VariableRef): string {
    const { raw, param } = this.resolve(name);
    if (param) {
      this.record(param, { kind: 'any' });
    }
    return raw;
  }

  private resolved(fn: Model.FunctionRef): Model.Options {
    if (this.custom.has(fn.name)) {
      return fn.options ?? {};
    }
    try {
      return intlOptions(fn);
    } catch (error) {
      throw new CompileError((error as Error).message, { cause: error });
    }
  }

  private effective(expr: Model.Expression): Binding {
    let binding: Binding;
    if (expr.arg?.type === 'literal') {
      binding = { raw: JSON.stringify(expr.arg.value) };
    } else if (expr.arg?.type === 'variable') {
      binding = { ...this.resolve(expr.arg.name) };
    } else {
      binding = { raw: 'undefined' };
    }
    const own = expr.functionRef;
    if (own) {
      if (!BUILTIN_FUNCTIONS.has(own.name) && !this.custom.has(own.name)) {
        throw new CompileError(`unknown function :${own.name}`);
      }
      const { name } = own;
      const isOffset = name === 'offset' && !this.custom.has(name);
      const inherited = binding.fn ? inheritedOptions(binding.fn, isOffset ? 'number' : name) : {};
      if (isOffset) {
        binding.raw = `(Number(${binding.raw}) ${offsetBy(own)})`;
        binding.fn = { type: 'function', name: 'number', options: inherited };
      } else {
        binding.fn = { ...own, options: { ...inherited, ...own.options } };
      }
    }
    return binding;
  }

  declare(decl: Model.Declaration): void {
    const binding = this.effective(decl.value);
    if (decl.type === 'input') {
      binding.param = decl.name;
    }
    this.vars.set(decl.name, binding);
    if (binding.param && binding.fn) {
      this.record(binding.param, kindOf(binding.fn, this.custom));
    }
  }

  private expression(expr: Model.Expression): string {
    const b = this.effective(expr);
    if (b.param) {
      this.record(b.param, kindOf(b.fn, this.custom));
    }
    if (!b.fn) {
      return `$.str(${b.raw})`;
    }
    const options = this.options(b.fn);
    if (b.fn.name === 'number' && !options) {
      return `$.n(${b.raw})`;
    }
    return `$.f(${JSON.stringify(b.fn.name)}, ${b.raw}${options})`;
  }

  pattern(pattern: Model.Pattern): { code: string; rich: boolean } {
    const root: Array<string> = [];
    const stack: Array<{ name: string; items: Array<string> }> = [];
    let rich = false;
    const top = (): Array<string> => stack.at(-1)?.items ?? root;
    for (const part of pattern) {
      if (typeof part === 'string') {
        if (part) {
          top().push(JSON.stringify(part));
        }
      } else if (part.type === 'expression') {
        top().push(this.expression(part));
      } else {
        rich = true;
        checkName(part.name);
        this.info.markup.add(part.name);
        if (part.kind === 'open') {
          stack.push({ name: part.name, items: [] });
        } else if (part.kind === 'standalone') {
          top().push(`$.tag(${params(part.name)}, ${JSON.stringify(part.name)}, [])`);
        } else {
          const open = stack.pop();
          if (open?.name !== part.name) {
            throw new CompileError(`closing markup {/${part.name}} has no matching open`);
          }
          top().push(
            `$.tag(${params(part.name)}, ${JSON.stringify(part.name)}, [${open.items.join(', ')}])`,
          );
        }
      }
    }
    const unclosed = stack.at(-1);
    if (unclosed) {
      throw new CompileError(`markup {#${unclosed.name}} is never closed`);
    }
    if (rich) {
      this.info.rich = true;
      return { code: `$.rich([${root.join(', ')}])`, rich };
    }
    return { code: root.length > 0 ? root.join(' + ') : '""', rich };
  }

  select(msg: Model.SelectMessage): string {
    const selectors = msg.selectors.map((sel, i) => {
      const b = this.resolve(sel.name);
      if (!b.fn) {
        throw new CompileError(
          `selector $${sel.name} needs an annotation such as :number or :string`,
        );
      }
      if (SELECTS.has(b.fn.name)) {
        if (b.param) {
          this.record(b.param, { kind: 'number' });
        }
        const raw = selected(b.fn.name, b.raw);
        return { numeric: true, raw, options: this.plural(b.fn, msg, i) };
      }
      if (b.fn.name === 'string') {
        if (b.param) {
          const keys = new Set<string>();
          let open = false;
          for (const v of msg.variants) {
            const key = v.keys[i];
            if (key?.type === '*') {
              open = true;
            } else if (key) {
              keys.add(key.value);
            }
          }
          this.record(b.param, { kind: 'select', keys: [...keys], open });
        }
        return { numeric: false, raw: b.raw, options: '' };
      }
      throw new CompileError(`:${b.fn.name} cannot be used as a selector`);
    });
    const reads: Array<Set<string>> = [];
    const codes = msg.variants.map((v) => {
      this.reads = new Set();
      reads.push(this.reads);
      return this.pattern(v.value).code;
    });
    this.reads = undefined;
    this.branch(msg, reads);
    const keys = msg.variants.map((v) => v.keys.map((k) => (k.type === '*' ? null : k.value)));
    const [only] = selectors;
    if (only && selectors.length === 1) {
      return single(
        only,
        keys.map(([key = null], i) => ({ key, code: codes[i] ?? '""' })),
      );
    }
    const values = selectors.map((s) => `$.${s.numeric ? 'sn' : 'ss'}(${s.raw}${s.options})`);
    const pick = `$.pick([${values.join(', ')}], ${this.scope.hoist(JSON.stringify(keys))})`;
    // `one`/`other` is the commonest select, and a ternary a fraction of a switch's size.
    if (codes.length === 2) {
      const [first, second] = codes as [string, string];
      return `${pick} ? ${second} : ${first}`;
    }
    const cases = codes.map((code, i) => `case ${i}: return ${code};`);
    return `{ switch (${pick}) { ${cases.join(' ')} } }`;
  }

  /** A numeric selector's options, noting the categories it picks by. */
  private plural(fn: Model.FunctionRef, msg: Model.SelectMessage, at: number): string {
    const keys = new Set<string>();
    for (const { keys: own } of msg.variants) {
      const key = own[at];
      if (key && key.type !== '*') {
        keys.add(key.value);
      }
    }
    const select = fn.options?.['select'];
    const kind = select?.type === 'literal' ? select.value : 'cardinal';
    if (kind === 'exact') {
      return this.options(fn);
    }
    const type = kind === 'ordinal' ? 'ordinal' : 'cardinal';
    this.info.plurals.push({ type, keys });
    const { pluralsOf } = this;
    return this.options(fn, pluralsOf ? { locale: { type: 'literal', value: pluralsOf } } : {});
  }

  /** Fills `info.branches` when exactly one selector is a `:string` param's. */
  private branch(msg: Model.SelectMessage, reads: ReadonlyArray<Set<string>>): void {
    const strings = msg.selectors.flatMap((sel, i) => {
      const b = this.resolve(sel.name);
      return b.fn?.name === 'string' && b.param ? [{ i, param: b.param }] : [];
    });
    const [only] = strings;
    const kinds = only && this.info.params.get(only.param);
    if (
      strings.length !== 1 ||
      !only ||
      kinds?.some((k) => k.kind !== 'select' && k.kind !== 'string' && k.kind !== 'any')
    ) {
      return;
    }
    const keyOf = (v: Model.Variant): string | null => {
      const key = v.keys[only.i];
      return !key || key.type === '*' ? null : key.value;
    };
    const readBy = (match: (v: Model.Variant) => boolean): Set<string> => {
      const out = new Set(this.shared);
      for (const [n, v] of msg.variants.entries()) {
        for (const param of match(v) ? (reads[n] ?? []) : []) {
          out.add(param);
        }
      }
      return out;
    };
    const needs = new Map<string | null, Set<string>>();
    for (const key of new Set(msg.variants.map(keyOf))) {
      if (key === null) {
        needs.set(
          null,
          readBy((v) => keyOf(v) === null),
        );
        continue;
      }
      // First, the selector decides alone where a variant has `*` for every other selector.
      const covered =
        only.i === 0 &&
        msg.variants.some(
          (v) => keyOf(v) === key && v.keys.every((k, j) => j === 0 || k.type === '*'),
        );
      needs.set(
        key,
        readBy((v) => keyOf(v) === key || (!covered && keyOf(v) === null)),
      );
    }
    const sets = [...needs.values()];
    if (sets.some((set) => set.size !== sets[0]?.size || [...set].some((p) => !sets[0]?.has(p)))) {
      this.info.branches = { param: only.param, needs };
    }
  }
}

export function compileMessage(msg: Model.Message, options: CompileOptions = {}): CompiledMessage {
  const c = new MessageCompiler(options);
  for (const decl of msg.declarations) {
    c.declare(decl);
  }
  const body = msg.type === 'message' ? c.pattern(msg.pattern).code : c.select(msg);
  return { body, info: c.info };
}
