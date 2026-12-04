import { isNode, segmentOf, stringValue } from './ast.ts';
import type { Node } from './ast.ts';

// Parla writes each namespace to `namespaces/<name>.js`, so the path names it whatever the binding.
// A bundler needs no extension.
const NAMESPACE_MODULE = /\/namespaces\/(?<name>[^/]+?)(?:\.js)?$/;

/** The namespace a module specifier names, as `…/namespaces/checkout.js`. */
export const namespaceOf = (source: unknown): string | undefined =>
  stringValue(source)?.match(NAMESPACE_MODULE)?.groups?.['name'];

// A module path in any text, `.mdx` say: `…/namespaces/checkout.js'`.
const MENTION = /(?<=\/namespaces\/)[\w.-]+?(?=(?:\.js)?["'])/g;

/** The namespaces whose modules a text names. */
export const mentionedNamespaces = (text: string): Array<string> =>
  [...text.matchAll(MENTION)].map(([name]) => name);

/** Local names of the namespace objects a file imports, to their namespace. */
export function namespaceImports(program: Node): Map<string, string> {
  const out = new Map<string, string>();
  for (const statement of program['body'] as Array<Node>) {
    const name =
      statement.type === 'ImportDeclaration' ? namespaceOf(statement['source']) : undefined;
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
export function namespacesOf(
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
export function translationsOf(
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

export const WRAPPERS = new Set([
  'TSNonNullExpression',
  'ParenthesizedExpression',
  'ChainExpression',
]);

/** The namespaces of `await x.load([a, b])` or `x.loaded([a, b])`, whatever `x` is. */
export function loadedBy(
  init: unknown,
  imports: ReadonlyMap<string, string>,
): Array<string> | undefined {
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
