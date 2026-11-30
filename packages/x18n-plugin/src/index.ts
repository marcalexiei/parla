// x18n's JS scanner does not read accessor chains yet, so Parla's `t.cart.items()` needs its own.
import { sep } from 'node:path';

import { compileMessage, defaultFormats, loadConfig } from '@parlajs/compiler';
import type { CustomFunctions, FormatAdapter, ResolvedConfig } from '@parlajs/compiler';
import type { Plugin, Scanner } from '@x18n/core';
import { parseSync, Visitor } from 'oxc-parser';

import { scriptView, viewName } from './templates.ts';

type Usage = Awaited<ReturnType<Scanner['scan']>>['usages'][number];

type PlaceholderSyntax = NonNullable<Plugin['placeholders']>[number];
type Placeholder = ReturnType<PlaceholderSyntax['find']>[number];

type Node = { type: string; start: number; end: number } & Record<string, unknown>;

type LocaleFinder = NonNullable<Plugin['localeFinders']>[number];
type Host = Parameters<LocaleFinder['find']>[0]['host'];
type ReadFile = (path: string) => Promise<string | undefined>;

/** What the configs declare, filled once `configFinder` has loaded them. */
interface Declared {
  readonly functions: Record<string, CustomFunctions[string]>;
  /** Each message of a namespace in a config's own format, to its parser. */
  readonly syntaxes: Map<string, FormatAdapter>;
  /** The configs' `markup`, which a call may leave out. */
  readonly markup: Array<string>;
  /** `ns:key` of each `:string` select whose keys need different params. */
  readonly branchy: Set<string>;
}

const posix = (path: string): string => path.replaceAll(sep, '/');

/** `file` relative to `root`, as x18n names resources: with `/` on Windows too. */
function relative(root: string, file: string): string {
  const [dir, path] = [posix(root), posix(file)];
  return path.startsWith(`${dir}/`) ? path.slice(dir.length + 1) : path;
}

export interface ParlaOptions {
  /** Hooks that take a list of namespaces and return `{ t }`. Default: both of Parla's. */
  readonly callees?: ReadonlyArray<string>;
  /** Parla configs whose namespaces x18n reads, relative to the root. Default: every `parla.config.ts`. */
  readonly configs?: ReadonlyArray<string>;
}

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';

const stringValue = (node: unknown): string | undefined =>
  isNode(node) && node.type === 'Literal' && typeof node['value'] === 'string'
    ? node['value']
    : undefined;

interface Segment {
  readonly name: string;
  readonly start: number;
  readonly end: number;
}

interface Chain {
  readonly root: Node;
  /** Up to the first key chosen at run time. */
  readonly segments: ReadonlyArray<Segment>;
  /** Whether no key is chosen at run time: `t.cart[key]` is not static. */
  readonly isStatic: boolean;
  /** Every member expression of the chain. */
  readonly members: ReadonlyArray<Node>;
}

/** A member's name, as `.items` or `['items']`; undefined for `[key]`. */
function segmentOf({ computed, property }: Node): Segment | undefined {
  if (!isNode(property)) {
    return undefined;
  }
  const { start, end } = property;
  if (!computed) {
    return { name: property['name'] as string, start, end };
  }
  const name = stringValue(property);
  return name === undefined ? undefined : { name, start: start + 1, end: end - 1 };
}

/** `t.cart.items` → root `t`, segments `cart` and `items`; undefined unless its root is a name. */
function memberChain(node: Node): Chain | undefined {
  const members: Array<Node> = [];
  let current: unknown = node;
  while (isNode(current) && current.type === 'MemberExpression') {
    members.unshift(current);
    current = current['object'];
  }
  if (!isNode(current) || current.type !== 'Identifier' || members.length === 0) {
    return undefined;
  }
  const segments: Array<Segment> = [];
  for (const member of members) {
    const segment = segmentOf(member);
    if (!segment) {
      break;
    }
    segments.push(segment);
  }
  return { root: current, segments, isStatic: segments.length === members.length, members };
}

const keyOf = (key: ReadonlyArray<Segment>): string => key.map(({ name }) => name).join('.');

/** Names of an object literal's keys, or undefined when a spread or computed key hides some. */
function staticKeys(node: unknown): Array<string> | undefined {
  if (!isNode(node) || node.type !== 'ObjectExpression') {
    return undefined;
  }
  const keys: Array<string> = [];
  for (const property of node['properties'] as Array<Node>) {
    const { key } = property;
    if (property.type !== 'Property' || property['computed'] || !isNode(key)) {
      return undefined;
    }
    if (key.type === 'Identifier') {
      keys.push(key['name'] as string);
    } else if (key.type === 'Literal') {
      keys.push(String(key['value']));
    }
  }
  return keys;
}

/** What a name holds: a `t` keyed by namespace, or one namespace's messages. */
type Holds = { readonly namespaces: ReadonlyArray<string> } | { readonly namespace: string };

/** A name that holds messages, visible inside `scope`. */
type Binding = Holds & { readonly name: string; readonly scope: Node };

const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);

// Parla writes each namespace to `namespaces/<name>.js`, so the path names it whatever the binding.
// A bundler needs no extension.
const NAMESPACE_MODULE = /\/namespaces\/(?<name>[^/]+?)(?:\.js)?$/;

/** Local names of the namespace objects a file imports, to their namespace. */
function namespaceImports(program: Node): Map<string, string> {
  const out = new Map<string, string>();
  for (const statement of program['body'] as Array<Node>) {
    const name =
      statement.type === 'ImportDeclaration'
        ? stringValue(statement['source'])?.match(NAMESPACE_MODULE)?.groups?.['name']
        : undefined;
    for (const specifier of name ? (statement['specifiers'] as Array<Node>) : []) {
      const { local } = specifier;
      if (specifier.type === 'ImportSpecifier' && isNode(local)) {
        out.set(local['name'] as string, name as string);
      }
    }
  }
  return out;
}

/** `[a, b]`; undefined unless every element is an imported namespace object. */
function namespacesOf(
  arg: unknown,
  imports: ReadonlyMap<string, string>,
): Array<string> | undefined {
  if (!isNode(arg) || arg.type !== 'ArrayExpression') {
    return undefined;
  }
  const namespaces = (arg['elements'] as Array<unknown>).map((element) =>
    isNode(element) && element.type === 'Identifier'
      ? imports.get(element['name'] as string)
      : undefined,
  );
  return namespaces.every((ns) => ns !== undefined) ? namespaces : undefined;
}

/** `Translations<typeof a | typeof b>` → the namespaces of `a` and `b`; undefined for anything else. */
function translationsOf(
  type: unknown,
  imports: ReadonlyMap<string, string>,
): Array<string> | undefined {
  if (!isNode(type) || type.type !== 'TSTypeReference') {
    return undefined;
  }
  const name = type['typeName'];
  const arg = ((type['typeArguments'] as Node | null)?.['params'] as Array<Node> | undefined)?.at(
    0,
  );
  if (!isNode(name) || name['name'] !== 'Translations' || !arg) {
    return undefined;
  }
  const queries = arg.type === 'TSUnionType' ? (arg['types'] as Array<Node>) : [arg];
  const namespaces = queries.map((query) => {
    const expr = query['exprName'];
    return query.type === 'TSTypeQuery' && isNode(expr)
      ? imports.get(expr['name'] as string)
      : undefined;
  });
  return namespaces.every((ns) => ns !== undefined) ? namespaces : undefined;
}

/** The local name `t` is bound to in `{ t }` or `{ t: alias }`. */
function tName(pattern: Node): string | undefined {
  for (const property of pattern['properties'] as Array<Node>) {
    const { key } = property;
    const { value } = property;
    if (
      property.type === 'Property' &&
      isNode(key) &&
      key['name'] === 't' &&
      isNode(value) &&
      value.type === 'Identifier'
    ) {
      return value['name'] as string;
    }
  }
  return undefined;
}

const WRAPPERS = new Set(['TSNonNullExpression', 'ParenthesizedExpression', 'ChainExpression']);

/** The namespaces of `await x.load([a, b])` or `x.loaded([a, b])`, whatever `x` is. */
function loadedBy(init: unknown, imports: ReadonlyMap<string, string>): Array<string> | undefined {
  let node = init;
  let awaited = false;
  while (isNode(node) && (node.type === 'AwaitExpression' || WRAPPERS.has(node.type))) {
    awaited ||= node.type === 'AwaitExpression';
    node = node['argument'] ?? node['expression'];
  }
  if (!isNode(node) || node.type !== 'CallExpression') {
    return undefined;
  }
  const { callee } = node;
  const method = isNode(callee) && callee.type === 'MemberExpression' && segmentOf(callee)?.name;
  const [arg] = node['arguments'] as Array<Node>;
  return method === 'loaded' || (method === 'load' && awaited)
    ? namespacesOf(arg, imports)
    : undefined;
}

/** `const t = …`, or `const { checkout: messages } = …`, of a `t` with these namespaces. */
function boundNames(
  id: unknown,
  namespaces: ReadonlyArray<string>,
): Array<Holds & { readonly name: string }> {
  if (!isNode(id)) {
    return [];
  }
  if (id.type === 'Identifier') {
    return [{ name: id['name'] as string, namespaces }];
  }
  const properties = id.type === 'ObjectPattern' ? (id['properties'] as Array<Node>) : [];
  return properties.flatMap(({ key, value }) => {
    const namespace = isNode(key) ? (stringValue(key) ?? (key['name'] as string)) : '';
    return namespaces.includes(namespace) && isNode(value) && value.type === 'Identifier'
      ? [{ name: value['name'] as string, namespace }]
      : [];
  });
}

/** `t: Translations<typeof ns>`, or `{ t }: { t: Translations<typeof ns> }`, in a function's params. */
function paramBinding(
  param: Node,
  imports: ReadonlyMap<string, string>,
): [string, Array<string>] | undefined {
  const type = (param['typeAnnotation'] as Node | null)?.['typeAnnotation'];
  if (param.type === 'Identifier') {
    const namespaces = translationsOf(type, imports);
    return namespaces && [param['name'] as string, namespaces];
  }
  const name = param.type === 'ObjectPattern' ? tName(param) : undefined;
  if (!isNode(type) || type.type !== 'TSTypeLiteral' || name === undefined) {
    return undefined;
  }
  for (const member of type['members'] as Array<Node>) {
    const { key } = member;
    if (member.type === 'TSPropertySignature' && isNode(key) && key['name'] === 't') {
      const annotation = (member['typeAnnotation'] as Node | null)?.['typeAnnotation'];
      const namespaces = translationsOf(annotation, imports);
      return namespaces && [name, namespaces];
    }
  }
  return undefined;
}

interface Collect {
  readonly callees: ReadonlySet<string>;
  readonly imports: ReadonlyMap<string, string>;
  readonly out: Array<Binding>;
}

function collectBindings(node: Node, scope: Node, collect: Collect): void {
  const { callees, imports, out } = collect;
  const inner = FUNCTIONS.has(node.type) ? node : scope;
  for (const param of FUNCTIONS.has(node.type) ? (node['params'] as Array<Node>) : []) {
    const binding = paramBinding(param, imports);
    if (binding) {
      out.push({ name: binding[0], namespaces: binding[1], scope: node });
    }
  }
  if (node.type === 'VariableDeclarator') {
    const { init } = node;
    const { id } = node;
    const loaded = loadedBy(init, imports);
    for (const bound of loaded ? boundNames(id, loaded) : []) {
      out.push({ ...bound, scope: inner });
    }
    if (
      isNode(init) &&
      init.type === 'CallExpression' &&
      isNode(id) &&
      id.type === 'ObjectPattern'
    ) {
      const { callee } = init;
      const [arg] = init['arguments'] as Array<Node>;
      const name = tName(id);
      const namespaces = namespacesOf(arg, imports);
      if (
        isNode(callee) &&
        callee.type === 'Identifier' &&
        callees.has(callee['name'] as string) &&
        name !== undefined &&
        namespaces
      ) {
        out.push({ name, namespaces, scope: inner });
      }
    }
  }
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) {
      if (isNode(child)) {
        collectBindings(child, inner, collect);
      }
    }
  }
}

/** Children that name something, rather than read a value. */
const NAMES: Readonly<Record<string, string>> = {
  VariableDeclarator: 'id',
  FunctionDeclaration: 'params',
  FunctionExpression: 'params',
  ArrowFunctionExpression: 'params',
  CatchClause: 'param',
};
const KEYED = new Set(['MemberExpression', 'Property', 'PropertyDefinition', 'MethodDefinition']);

/** Every identifier read as a value: no declaration, key or type. */
function valuesIn(node: Node, out: Array<Node>): void {
  if (node.type === 'Identifier') {
    out.push(node);
    return;
  }
  const isType = node.type.startsWith('TS');
  for (const [name, value] of Object.entries(node)) {
    const isKey = KEYED.has(node.type) && !node['computed'] && /^(?:key|property)$/.test(name);
    // Of TypeScript's nodes, only `x as T` and its like hold a value.
    if (NAMES[node.type] !== name && !isKey && (!isType || name === 'expression')) {
      for (const child of Array.isArray(value) ? value : [value]) {
        if (isNode(child)) {
          valuesIn(child, out);
        }
      }
    }
  }
}

/** The innermost binding of `name` whose scope holds `position`. */
function resolve(
  bindings: ReadonlyArray<Binding>,
  name: string,
  position: number,
): Binding | undefined {
  let best: Binding | undefined;
  for (const binding of bindings) {
    const { scope } = binding;
    const inside = binding.name === name && scope.start <= position && position < scope.end;
    if (inside && (!best || scope.end - scope.start < best.scope.end - best.scope.start)) {
      best = binding;
    }
  }
  return best;
}

/** The keys a call passes: none without an argument, unknown when they are not static. */
const paramKeys = (params: Node | undefined): Array<string> | undefined =>
  params ? staticKeys(params) : [];

// Offsets in the view are the file's, so usages point into the template itself.
const TEMPLATE = /\.(?:vue|svelte|astro)$/;

function accessorScanner(callees: ReadonlySet<string>, declared: Declared): Scanner {
  return {
    id: 'parla:accessor',
    extensions: ['js', 'jsx', 'mjs', 'ts', 'tsx', 'mts', 'vue', 'svelte', 'astro'],
    scan(file): { usages: Array<Usage> } {
      const template = TEMPLATE.test(file.path);
      const { program } = template
        ? parseSync(viewName(file.path), scriptView(file.path, file.text))
        : parseSync(file.path, file.text);
      const bindings: Array<Binding> = [];
      const root = program as unknown as Node;
      collectBindings(root, root, { callees, imports: namespaceImports(root), out: bindings });
      const usages: Array<Usage> = [];
      // A chain is read whole, from its outermost member.
      const read = new Set<Node>();

      /** `t.ns.…` on a bound `t`, with the key split from its namespace. */
      const keyChain = (
        node: Node,
      ): (Chain & { namespace: string; key: ReadonlyArray<Segment> }) | undefined => {
        const chain = memberChain(node);
        const binding = chain && resolve(bindings, chain.root['name'] as string, node.start);
        if (!binding) {
          return undefined;
        }
        if ('namespace' in binding) {
          return { ...chain, namespace: binding.namespace, key: chain.segments };
        }
        // `t` is keyed by namespace: `t.checkout.title()`.
        const [namespace, ...key] = chain.segments;
        return namespace && binding.namespaces.includes(namespace.name)
          ? { ...chain, namespace: namespace.name, key }
          : undefined;
      };
      const markRead = ({ root: name, members }: Chain): void => {
        read.add(name);
        for (const member of members) {
          read.add(member);
        }
      };

      new Visitor({
        CallExpression(expression): void {
          const call = expression as unknown as Node;
          const { callee } = call;
          const chain = isNode(callee) ? keyChain(callee) : undefined;
          const [first] = chain?.key ?? [];
          const last = chain?.key.at(-1);
          if (!chain?.isStatic || !first || !last) {
            return;
          }
          markRead(chain);
          const { namespace } = chain;
          const [params] = call['arguments'] as Array<Node>;
          const raw = keyOf(chain.key);
          usages.push({
            raw,
            range: { start: first.start, end: last.end },
            expression: { start: call.start, end: call.end },
            // TypeScript checks such a select's params per key; x18n compares one flat list.
            params: declared.branchy.has(`${namespace}:${raw}`) ? undefined : paramKeys(params),
            kind: 'accessor',
            dynamic: false,
            namespace,
          });
        },
        // Not called: a group, a message passed on, or a key chosen at run time.
        MemberExpression(expression): void {
          const node = expression as unknown as Node;
          const chain = read.has(node) ? undefined : keyChain(node);
          if (!chain) {
            return;
          }
          markRead(chain);
          const { namespace, key, isStatic } = chain;
          const raw = keyOf(key);
          const usage = { kind: 'accessor' as const, namespace };
          const [first] = key;
          const last = key.at(-1);
          if (isStatic && first && last) {
            usages.push({
              ...usage,
              raw,
              range: { start: first.start, end: last.end },
              dynamic: false,
            });
          }
          usages.push({
            ...usage,
            // A `keyPrefix`, as x18n would write `raw` over the range on a rename, dot included; the
            // dot keeps `status` from reaching `statusText`.
            raw: '',
            keyPrefix: raw ? `${raw}.` : undefined,
            // Not the key's range: x18n keeps one usage per range.
            range: { start: node.start, end: node.end },
            dynamic: 'prefix',
          });
        },
      }).visit(program);

      // A namespace taken out of a load, then passed on: any key may be used.
      const values: Array<Node> = [];
      if (bindings.some((binding) => 'namespace' in binding)) {
        valuesIn(root, values);
      }
      for (const node of values) {
        const binding = read.has(node)
          ? undefined
          : resolve(bindings, node['name'] as string, node.start);
        if (binding && 'namespace' in binding) {
          usages.push({
            kind: 'accessor',
            namespace: binding.namespace,
            raw: '',
            range: { start: node.start, end: node.end },
            dynamic: 'prefix',
          });
        }
      }

      return { usages };
    },
  };
}

// A namespace's format is in parla's config, which a placeholder syntax never sees: only MF2
// writes `{$name}` or starts with a declaration, and ICU is tried first. A config's own formats are
// known for the messages `declare` read.
const MF2_ONLY = /\{\s*\$|^\s*\.(?:input|local|match)\b/;

/** Params and markup a message reads, through parla's own parsers. Throws on invalid syntax. */
function messageNames(value: string, declared: Declared): Array<string> {
  const own = declared.syntaxes.get(value);
  const builtIn = (MF2_ONLY.test(value) ? ['mf2'] : ['icu', 'mf2']).flatMap(
    (id) => defaultFormats[id] ?? [],
  );
  let firstError: unknown;
  for (const format of own ? [own] : builtIn) {
    try {
      const { info } = compileMessage(format.parse(value), { custom: declared.functions });
      return [...new Set([...info.params.keys(), ...info.markup])];
    } catch (error) {
      firstError ??= error;
    }
  }
  throw firstError;
}

const placeholders = (declared: Declared): PlaceholderSyntax => ({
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
      const start = Math.max(value.indexOf(name), 0);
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

interface Catalog {
  readonly [key: string]: string | Catalog;
}

/** `[path, message]` for every leaf of a catalog. */
function* leaves(catalog: Catalog, prefix = ''): Generator<[string, string]> {
  for (const [key, value] of Object.entries(catalog)) {
    if (typeof value === 'string') {
      yield [`${prefix}${key}`, value];
    } else {
      yield* leaves(value, `${prefix}${key}.`);
    }
  }
}

/** A catalog's messages, read as its format reads them; an unreadable one counts as empty. */
async function readCatalog(
  readFile: ReadFile,
  path: string,
  adapter: FormatAdapter | undefined,
): Promise<Catalog> {
  try {
    const text = await readFile(path);
    if (text === undefined) {
      return {};
    }
    return (adapter?.parseFile ? adapter.parseFile(text) : JSON.parse(text)) as Catalog;
  } catch {
    return {};
  }
}

/** Whether a message selects on keys that need different params. */
function hasBranches(
  adapter: FormatAdapter | undefined,
  value: string,
  functions: CustomFunctions,
): boolean {
  try {
    return Boolean(
      adapter && compileMessage(adapter.parse(value), { custom: functions }).info.branches,
    );
  } catch {
    // Reported by `validate`.
    return false;
  }
}

/** Fills `declared` from the configs and their source catalogs. */
async function declare(
  declared: Declared,
  configs: ReadonlyArray<ResolvedConfig>,
  readFile: ReadFile,
): Promise<void> {
  for (const config of configs) {
    Object.assign(declared.functions, config.functions);
    declared.markup.push(...config.markup.filter((tag) => !declared.markup.includes(tag)));
  }
  // Every locale of a namespace in its config's own format; the source locale of the rest.
  const sources = configs.flatMap((config) =>
    config.namespaces.flatMap((ns) => {
      const adapter = config.formats[ns.format];
      const own = adapter !== defaultFormats[ns.format];
      const locales = own ? config.locales : [config.sourceLocale];
      return locales.map((locale) => ({ config, ns, adapter, own, locale }));
    }),
  );
  const catalogs = await Promise.all(
    sources.map(async ({ ns, adapter, locale }) => readCatalog(readFile, ns.file(locale), adapter)),
  );
  for (const [index, { config, ns, adapter, own, locale }] of sources.entries()) {
    for (const [key, value] of leaves(catalogs[index] ?? {})) {
      if (own && adapter) {
        declared.syntaxes.set(value, adapter);
      }
      if (locale === config.sourceLocale && hasBranches(adapter, value, config.functions)) {
        declared.branchy.add(`${ns.name}:${key}`);
      }
    }
  }
}

/**
 * Each catalog file under the namespace its parla config gives it, so `scopeAudit` may live in
 * `scope_audit.json`; `pre`, so these names win over a `resources` pattern matching the same file.
 */
function configFinder(
  configs: ReadonlyArray<string> | undefined,
  declared: Declared,
): LocaleFinder {
  let loaded: Promise<Array<ResolvedConfig>> | undefined;
  const load = async (host: Host): Promise<Array<ResolvedConfig>> => {
    loaded ??= (async (): Promise<Array<ResolvedConfig>> => {
      const files =
        configs ??
        (await host.glob(['**/parla.config.ts'], {
          ignore: ['**/node_modules/**'],
          gitignore: true,
        }));
      const all = await Promise.all(files.map(async (file) => loadConfig(host.root, file)));
      await declare(declared, all, async (path) => host.readFile(relative(host.root, path)));
      return all;
    })();
    return loaded;
  };
  let resolved: Array<ResolvedConfig> = [];
  return {
    id: 'parla:configs',
    async find({ host }) {
      resolved = await load(host);
      return resolved.flatMap((config) =>
        config.namespaces.flatMap((ns) =>
          config.locales.map((locale) => ({
            path: relative(host.root, ns.file(locale)),
            locale,
            namespace: ns.name,
          })),
        ),
      );
    },
    resolveNew({ locale, namespace }, { host }): string | undefined {
      const file = resolved
        .filter((config) => config.locales.includes(locale))
        .flatMap((config) => config.namespaces)
        .find((ns) => ns.name === namespace)
        ?.file(locale);
      return file === undefined ? file : relative(host.root, file);
    },
  };
}

/** The x18n plugin: Parla's catalogs, `t.ns.key()` usages, and ICU and MF2 params. */
export default function parla(options: ParlaOptions = {}): Plugin {
  const declared: Declared = {
    functions: {},
    syntaxes: new Map(),
    markup: [],
    branchy: new Set(),
  };
  return {
    name: 'parla',
    enforce: 'pre',
    runtime: 'node',
    localeFinders: [configFinder(options.configs, declared)],
    scanners: [
      accessorScanner(new Set(options.callees ?? ['useParla', 'useParlaLoaded']), declared),
    ],
    placeholders: [placeholders(declared)],
  };
}
