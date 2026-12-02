import { isNode, stringValue } from './ast.ts';
import type { Node } from './ast.ts';
import { loadedBy, namespacesOf, translationsOf } from './namespaces.ts';

/** What a name holds: a `t` keyed by namespace, or one namespace's messages. */
type Holds = { readonly namespaces: ReadonlyArray<string> } | { readonly namespace: string };

/** A name that holds messages, visible inside `scope`. */
export type Binding = Holds & { readonly name: string; readonly scope: Node };

const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);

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
  readonly callees: ReadonlySet<string>;
  readonly imports: ReadonlyMap<string, string>;
  readonly out: Array<Binding>;
}

export function collectBindings(node: Node, collect: Collect): void {
  const { scope, callees, imports, out } = collect;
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
  const within = inner === scope ? collect : { ...collect, scope: inner };
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) {
      if (isNode(child)) {
        collectBindings(child, within);
      }
    }
  }
}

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
