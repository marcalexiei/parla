import { isNode, segmentOf, stringValue } from './ast.ts';
import type { Node } from './ast.ts';
import { loadedBy, namespacesOf, translationsOf, WRAPPERS } from './namespaces.ts';

/** What a name holds: a `t`, one namespace's messages, a hook's result with a `t`, or a promise of `t`. */
type Holds =
  | { readonly namespaces: ReadonlyArray<string> }
  | { readonly namespace: string }
  | { readonly hook: ReadonlyArray<string> }
  | { readonly promise: ReadonlyArray<string> };

/** A name that holds messages, visible inside `scope`. */
export type Binding = Holds & { readonly name: string; readonly scope: Node };

/** The innermost binding of `name` whose scope holds `position`. */
export function resolve(
  bindings: ReadonlyArray<Binding>,
  { name, position }: { name: string; position: number },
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

const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
// Where `let` and `const` are scoped, beside functions.
const BLOCKS = new Set([
  'BlockStatement',
  'StaticBlock',
  'SwitchStatement',
  'CatchClause',
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
]);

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
  /** The innermost function around the node, or the program. */
  readonly scope: Node;
  /** The innermost block around the node. */
  readonly block?: Node;
  /** Where the declaration around a declarator puts its names. */
  readonly declares?: Node | undefined;
  readonly callees: ReadonlySet<string>;
  readonly imports: ReadonlyMap<string, string>;
  readonly out: Array<Binding>;
}

type Context = Omit<Collect, 'scope' | 'block' | 'declares'> & { readonly position: number };

/** What `await x`, `x!`, `(x)` or Svelte's `$derived(x)` wraps. */
function wrapped(node: Node): unknown {
  if (node.type === 'AwaitExpression' || WRAPPERS.has(node.type)) {
    return node['argument'] ?? node['expression'];
  }
  const { callee } = node;
  const args = node['arguments'] as Array<unknown> | undefined;
  const isDerived = isNode(callee) && callee['name'] === '$derived' && args?.length === 1;
  return node.type === 'CallExpression' && isDerived ? args[0] : undefined;
}

export function unwrap(node: unknown): { node: unknown; awaited: boolean } {
  let current = node;
  let awaited = false;
  let next = isNode(current) ? wrapped(current) : undefined;
  while (next !== undefined) {
    awaited ||= (current as Node).type === 'AwaitExpression';
    current = next;
    next = isNode(current) ? wrapped(current) : undefined;
  }
  return { node: current, awaited };
}

/** A hook's result, or `x.load([…])` not awaited. */
function called(
  node: Node,
  { awaited, callees, imports }: Context & { awaited: boolean },
): Holds | undefined {
  const { callee } = node;
  const namespaces = namespacesOf((node['arguments'] as Array<Node>)[0], imports);
  if (!namespaces || !isNode(callee)) {
    return undefined;
  }
  if (callee.type === 'Identifier' && callees.has(callee['name'] as string)) {
    return { hook: namespaces };
  }
  const isLoad = callee.type === 'MemberExpression' && segmentOf(callee)?.name === 'load';
  return isLoad && !awaited ? { promise: namespaces } : undefined;
}

/** What a declaration's `init` holds, if anything Parla's. */
function holdsOf(init: unknown, context: Context): Holds | undefined {
  const loaded = loadedBy(init, context.imports);
  if (loaded) {
    return { namespaces: loaded };
  }
  const { node, awaited } = unwrap(init);
  if (!isNode(node)) {
    return undefined;
  }
  if (node.type === 'CallExpression') {
    return called(node, { ...context, awaited });
  }
  // `messages.t` of a hook's result, or a promise of `t`.
  const held = node.type === 'MemberExpression' ? node['object'] : node;
  const binding =
    isNode(held) && held.type === 'Identifier'
      ? resolve(context.out, { name: held['name'] as string, position: context.position })
      : undefined;
  if (binding && 'hook' in binding && held !== node && segmentOf(node)?.name === 't') {
    return { namespaces: binding.hook };
  }
  if (binding && 'promise' in binding && held === node) {
    return awaited ? { namespaces: binding.promise } : { promise: binding.promise };
  }
  return undefined;
}

/** The names `id` binds to what `holds` holds. */
function bind(id: unknown, holds: Holds): Array<Holds & { readonly name: string }> {
  if ('namespaces' in holds) {
    return boundNames(id, holds.namespaces);
  }
  if (isNode(id) && id.type === 'Identifier') {
    return [{ ...holds, name: id['name'] as string }];
  }
  const name = 'hook' in holds && isNode(id) && id.type === 'ObjectPattern' ? tName(id) : undefined;
  return 'hook' in holds && name !== undefined ? [{ name, namespaces: holds.hook }] : [];
}

/** `promise.then((t) => …)` on a promise of `t`. */
function thenBindings(node: Node, context: Context): Array<Binding> {
  const { callee } = node;
  if (node.type !== 'CallExpression' || !isNode(callee) || segmentOf(callee)?.name !== 'then') {
    return [];
  }
  const [callback] = node['arguments'] as Array<Node>;
  const [param] =
    isNode(callback) && FUNCTIONS.has(callback.type) ? (callback['params'] as Array<Node>) : [];
  const holds = holdsOf(callee['object'], context);
  return param && holds && 'promise' in holds
    ? boundNames(param, holds.promise).map((bound) => ({ ...bound, scope: callback as Node }))
    : [];
}

export function collectBindings(node: Node, collect: Collect): void {
  const { scope, out } = collect;
  const inner = FUNCTIONS.has(node.type) ? node : scope;
  const block = FUNCTIONS.has(node.type) || BLOCKS.has(node.type) ? node : (collect.block ?? scope);
  for (const param of FUNCTIONS.has(node.type) ? (node['params'] as Array<Node>) : []) {
    const binding = paramBinding(param, collect.imports);
    if (binding) {
      out.push({ name: binding[0], namespaces: binding[1], scope: node });
    }
  }
  const context = { ...collect, position: node.start };
  if (node.type === 'VariableDeclarator') {
    const holds = holdsOf(node['init'], context);
    for (const bound of holds ? bind(node['id'], holds) : []) {
      out.push({ ...bound, scope: collect.declares ?? inner });
    }
  }
  out.push(...thenBindings(node, context));
  let declares: Node | undefined;
  if (node.type === 'VariableDeclaration') {
    declares = node['kind'] === 'var' ? inner : block;
  }
  const within = { ...collect, scope: inner, block, declares };
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) {
      if (isNode(child)) {
        collectBindings(child, within);
      }
    }
  }
}
