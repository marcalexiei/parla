// oxlint-disable max-classes-per-file -- the compiler, its error and its chunk scope belong together
import type { Model } from 'messageformat';

/** What a custom function's value is: it types the param. */
export type FunctionKind = 'string' | 'number' | 'date';

/** Message functions beyond the built-in ones, by what their value is. */
export type CustomFunctions = Readonly<Record<string, FunctionKind>>;

const NUMERIC = new Set(['number', 'integer', 'currency', 'percent', 'unit']);
/** The options a plural category depends on. */
const SELECTING = new Set(['select', 'offset']);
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
}

export interface CompiledMessage {
  /** An expression reading params from `p` and the runtime from `$`. */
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

/** Text, an expression, or a choice of one. */
type Part =
  | string
  | { readonly code: string }
  | { readonly test: string; readonly yes: Parts; readonly no: Parts };

/** A string as the operands of `+`. */
type Parts = ReadonlyArray<Part>;

function print(parts: Parts): string {
  const operands = parts.map((part) => {
    if (typeof part === 'string') {
      return JSON.stringify(part);
    }
    if ('code' in part) {
      return part.code;
    }
    const code = `${part.test} ? ${print(part.yes)} : ${print(part.no)}`;
    return parts.length > 1 ? `(${code})` : code;
  });
  return operands.join(' + ') || '""';
}

const printList = (items: Parts): string => `[${items.map((item) => print([item])).join(', ')}]`;

/** One part per character or expression: what two variants may share. */
const atoms = (parts: Parts): Parts =>
  // oxlint-disable-next-line typescript/no-misused-spread -- joined again, so code points will do
  parts.flatMap<Part>((part) => (typeof part === 'string' ? [...part] : [part]));

// Sharing less of a text saves a byte or two, and the `+` it adds slows a plural by a third.
const MIN_SHARED = 8;

/** How many atoms both start with. */
function sharedStart(a: Parts, b: Parts, limit: number): number {
  let count = 0;
  let textLength = 0;
  while (count < limit) {
    const [own = '', other = ''] = [a[count], b[count]];
    if (own !== other && (typeof own === 'string' || print([own]) !== print([other]))) {
      break;
    }
    textLength = typeof own === 'string' ? textLength + 1 : 0;
    count += 1;
  }
  const cutsText = typeof a[count] === 'string' || typeof b[count] === 'string';
  return cutsText && textLength < MIN_SHARED ? count - textLength : count;
}

/** Joins text next to text. */
function merge(parts: Parts): Parts {
  const out: Array<Part> = [];
  for (const part of parts) {
    const last = out.at(-1);
    if (typeof last === 'string' && typeof part === 'string') {
      out[out.length - 1] = last + part;
    } else {
      out.push(part);
    }
  }
  return out;
}

/** `test ? yes : no`, around only what differs: variants mostly repeat each other. */
function choose(test: string, { yes, no }: { yes: Parts; no: Parts }): Parts {
  const a = atoms(yes);
  const b = atoms(no);
  const shortest = Math.min(a.length, b.length);
  const start = sharedStart(a, b, shortest);
  const end = sharedStart(a.toReversed(), b.toReversed(), shortest - start);
  const choice: Part = {
    test,
    yes: merge(a.slice(start, a.length - end)),
    no: merge(b.slice(start, b.length - end)),
  };
  return merge([
    ...a.slice(0, start),
    ...(choice.yes.length + choice.no.length > 0 ? [choice] : []),
    ...a.slice(a.length - end),
  ]);
}

interface Selector {
  numeric: boolean;
  raw: string;
  options: string;
}

/** `keys` holds one per selector, `null` a catch-all. */
interface Variant {
  keys: ReadonlyArray<string | null>;
  parts: Parts;
}

// A letter starts a category, never a number.
const isExact = (selector: Selector | undefined, key: string): boolean =>
  selector?.numeric === true && (key.codePointAt(0) ?? 65) < 65;

function testOf(selector: Selector, key: string | null): string | null {
  const { numeric, raw, options } = selector;
  if (key === null) {
    return null;
  }
  if (isExact(selector, key)) {
    return `Number(${raw}) === ${Number(key)}`;
  }
  return `${numeric ? `$.c(${raw}${options})` : `$.s(${raw})`} === ${JSON.stringify(key)}`;
}

/** Exact numbers and text rank first, then plural categories, then catch-alls. */
function rankOf(selector: Selector | undefined, key: string | null): number {
  if (key === null) {
    return 2;
  }
  return selector?.numeric && !isExact(selector, key) ? 1 : 0;
}

/** A test per variant, best rank first. */
function chain(selectors: ReadonlyArray<Selector>, variants: ReadonlyArray<Variant>): Parts {
  const ranked = variants
    .map(({ keys, parts }) => ({
      rank: keys.map((key, i) => rankOf(selectors[i], key)).join(''),
      test: selectors
        .flatMap((selector, i) => testOf(selector, keys[i] ?? null) ?? [])
        .join(' && '),
      parts,
    }))
    .toSorted((a, b) => a.rank.localeCompare(b.rank));
  // Both formats require a catch-all; without one, the last variant.
  let out = variants.at(-1)?.parts ?? [];
  for (const { test, parts } of ranked.toReversed()) {
    out = test ? choose(test, { yes: parts, no: out }) : parts;
  }
  return out;
}

/** The best variant's text: the first selector outranks the next. */
function decide(selectors: ReadonlyArray<Selector>, variants: ReadonlyArray<Variant>): Parts {
  const [selector, ...others] = selectors;
  const groups = new Map<string | null, Array<Variant>>();
  for (const { keys, parts } of variants) {
    const [key = null, ...rest] = keys;
    const own = groups.get(key) ?? [];
    groups.set(key, [...own, { keys: rest, parts }]);
  }
  // A tree tests each value once, but a group without a catch-all may fall through to another.
  const covered = [...groups.values()].every((own) =>
    own.some(({ keys }) => keys.every((key) => key === null)),
  );
  if (!selector || others.length === 0 || !covered) {
    return chain(selectors, variants);
  }
  return chain(
    [selector],
    [...groups].map(([key, own]) => ({ keys: [key], parts: decide(others, own) })),
  );
}

type CustomKinds = ReadonlyMap<string, FunctionKind>;

class MessageCompiler {
  private readonly vars = new Map<string, Binding>();
  private readonly scope: ModuleScope;
  private readonly custom: CustomKinds;
  readonly info: MessageInfo = { params: new Map(), markup: new Set(), rich: false };
  /** The params read outside any variant, and those the variant being compiled reads. */
  private readonly shared = new Set<string>();
  private reads: Set<string> | undefined;

  constructor(scope: ModuleScope, custom: CustomFunctions) {
    this.scope = scope;
    this.custom = new Map(Object.entries(custom));
  }

  private record(param: string, kind: ParamKind): void {
    const list = this.info.params.get(param) ?? [];
    list.push(kind);
    this.info.params.set(param, list);
    (this.reads ?? this.shared).add(param);
  }

  private resolve(name: string): Binding {
    return this.vars.get(name) ?? { raw: `p?.[${JSON.stringify(name)}]`, param: name };
  }

  private options(fn: Model.FunctionRef, read: (option: string) => boolean): string {
    const entries = Object.entries(fn.options ?? {}).filter(([option]) => read(option));
    if (entries.length === 0) {
      return '';
    }
    const parts = entries.map(
      ([k, v]) =>
        `${JSON.stringify(k)}: ${v.type === 'literal' ? literalValue(v.value) : this.resolve(v.name).raw}`,
    );
    const code = `{ ${parts.join(', ')} }`;
    const constant = entries.every(([, v]) => v.type === 'literal');
    return `, ${constant ? this.scope.hoist(code) : code}`;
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
      const inherited = binding.fn?.name === own.name ? binding.fn.options : undefined;
      binding.fn = inherited ? { ...own, options: { ...inherited, ...own.options } } : own;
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
      return `$.t(${b.raw})`;
    }
    const numeric = NUMERIC.has(b.fn.name);
    const options = this.options(b.fn, (option) => !numeric || option !== 'select');
    if (b.fn.name === 'number' && !options) {
      return `$.n(${b.raw})`;
    }
    return `$.f(${JSON.stringify(b.fn.name)}, ${b.raw}${options})`;
  }

  pattern(pattern: Model.Pattern): Parts {
    const root: Array<Part> = [];
    const stack: Array<{ name: string; items: Array<Part> }> = [];
    let rich = false;
    const top = (): Array<Part> => stack.at(-1)?.items ?? root;
    for (const part of pattern) {
      if (typeof part === 'string') {
        if (part) {
          top().push(part);
        }
      } else if (part.type === 'expression') {
        top().push({ code: this.expression(part) });
      } else {
        rich = true;
        this.info.markup.add(part.name);
        if (part.kind === 'open') {
          stack.push({ name: part.name, items: [] });
        } else if (part.kind === 'standalone') {
          top().push({ code: `$.m(p, ${JSON.stringify(part.name)}, [])` });
        } else {
          const open = stack.pop();
          if (open?.name !== part.name) {
            throw new CompileError(`closing markup {/${part.name}} has no matching open`);
          }
          top().push({ code: `$.m(p, ${JSON.stringify(part.name)}, ${printList(open.items)})` });
        }
      }
    }
    const unclosed = stack.at(-1);
    if (unclosed) {
      throw new CompileError(`markup {#${unclosed.name}} is never closed`);
    }
    if (rich) {
      this.info.rich = true;
      return [{ code: `$.r(${printList(root)})` }];
    }
    return merge(root);
  }

  select(msg: Model.SelectMessage): Parts {
    const selectors = msg.selectors.map((sel, i) => {
      const b = this.resolve(sel.name);
      if (!b.fn) {
        throw new CompileError(
          `selector $${sel.name} needs an annotation such as :number or :string`,
        );
      }
      if (NUMERIC.has(b.fn.name)) {
        if (b.param) {
          this.record(b.param, { kind: 'number' });
        }
        const options = this.options(b.fn, (option) => SELECTING.has(option));
        return { numeric: true, raw: b.raw, options };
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
    const patterns = msg.variants.map((v) => {
      this.reads = new Set();
      reads.push(this.reads);
      return this.pattern(v.value);
    });
    this.reads = undefined;
    this.branch(msg, reads);
    const variants = msg.variants.map((v, i) => ({
      keys: v.keys.map((k) => (k.type === '*' ? null : k.value)),
      parts: patterns[i] ?? [],
    }));
    return decide(selectors, variants);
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

export function compileMessage(
  msg: Model.Message,
  scope: ModuleScope = new ModuleScope(),
  custom: CustomFunctions = {},
): CompiledMessage {
  const c = new MessageCompiler(scope, custom);
  for (const decl of msg.declarations) {
    c.declare(decl);
  }
  const parts = msg.type === 'message' ? c.pattern(msg.pattern) : c.select(msg);
  return { body: print(parts), info: c.info };
}
