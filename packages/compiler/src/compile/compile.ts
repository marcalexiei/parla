import type { Model } from 'messageformat';

import { inheritedOptions, intlOptions } from '../options/options.ts';

import { checkName, checkOptions, literalValue, offsetBy, params, selected } from './code.ts';
import { CompileError } from './error.ts';
import { BUILTIN_FUNCTIONS, kindOf, SELECTS } from './info.ts';
import type {
  CompiledMessage,
  CustomFunctions,
  CustomKinds,
  MessageInfo,
  ParamKind,
} from './info.ts';
import { ModuleScope } from './scope.ts';
import { single } from './single.ts';
import { branchNeeds, keysAt } from './variants.ts';

interface Binding {
  raw: string;
  fn?: Model.FunctionRef;
  param?: string;
}

export interface CompileOptions {
  readonly scope?: ModuleScope;
  readonly custom?: CustomFunctions;
  /** The locale whose plural rules apply, when not the chunk's. */
  readonly pluralsOf?: string | undefined;
}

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
    // A custom function's options are text: `zip=01234` is no number.
    const literal = this.custom.has(fn.name) ? JSON.stringify : literalValue;
    const parts = entries.map(
      ([k, v]) =>
        `${JSON.stringify(k)}: ${v.type === 'literal' ? literal(v.value) : this.variable(v)}`,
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
      checkOptions(own.options);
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
        const [option] = Object.keys(part.options ?? {});
        if (option !== undefined) {
          throw new CompileError(
            `markup {#${part.name}} takes no options: pass ${option} as a param`,
          );
        }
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
        return { numeric: true, raw, options: this.plural(b.fn, { msg, at: i }) };
      }
      if (b.fn.name === 'string') {
        if (b.param) {
          const { keys, open } = keysAt(msg, i);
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
  private plural(
    fn: Model.FunctionRef,
    { msg, at }: { msg: Model.SelectMessage; at: number },
  ): string {
    const { keys } = keysAt(msg, at);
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
    const needs = branchNeeds(msg, { at: only.i, shared: this.shared, reads });
    if (needs) {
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
  // A call passes one value per name: the param would hide the tag's renderer.
  const both = [...c.info.markup].find((name) => c.info.params.has(name));
  if (both !== undefined) {
    throw new CompileError(`"${both}" names both markup and a param: rename one`);
  }
  return { body, info: c.info };
}
