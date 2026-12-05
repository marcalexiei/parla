import { Visitor } from 'oxc-parser';

import { isNode, segmentOf } from './ast.ts';
import type { Node } from './ast.ts';
import { resolve, unwrap } from './bindings.ts';
import type { Binding } from './bindings.ts';
import { namespaceOf, namespacesOf } from './namespaces.ts';
import { valuesIn } from './values.ts';

interface Scanned {
  readonly imports: ReadonlyMap<string, string>;
  readonly bindings: ReadonlyArray<Binding>;
  /** Names and members the scan read as `t.ns.key` chains. */
  readonly read: ReadonlySet<Node>;
  readonly callees: ReadonlySet<string>;
}

/** What the walk records: lists a load reads, members by their object, and what is declared. */
interface Seen {
  readonly listed: Set<Node>;
  readonly memberOf: Map<Node, Node>;
  readonly declared: Set<Node>;
  /** Results the scan binds: a plain declarator's, not exported, or a promise's in `.then(fn)`. */
  readonly bound: Set<Node>;
  readonly exported: Set<Node>;
  readonly escaped: Set<string>;
}

const FUNCTIONS = new Set(['FunctionExpression', 'ArrowFunctionExpression']);

/** `t` or `{ t }`, `{ checkout: m }`: a name, or names one level deep, as `collectBindings` reads. */
function isPlain(id: Node): boolean {
  if (id.type === 'Identifier') {
    return true;
  }
  const properties = id.type === 'ObjectPattern' ? (id['properties'] as Array<Node>) : [];
  return (
    properties.length > 0 &&
    properties.every((p) => p.type === 'Property' && (p['value'] as Node).type === 'Identifier')
  );
}

/** Whether a call loads the list it is given: a hook `callees` names, `.load` or `.loaded`. */
function loads(callee: Node, callees: ReadonlySet<string>): boolean {
  if (callee.type === 'Identifier') {
    return callees.has(callee['name'] as string);
  }
  // any other callee has no `property`
  const name = segmentOf(callee)?.name;
  return name === 'load' || name === 'loaded';
}

function walk(program: Node, { callees, imports }: Pick<Scanned, 'callees' | 'imports'>): Seen {
  const seen: Seen = {
    listed: new Set(),
    memberOf: new Map(),
    declared: new Set(),
    bound: new Set(),
    exported: new Set(),
    escaped: new Set(),
  };
  const reexported = (node: Node): void => {
    const name = namespaceOf(node['source']);
    if (name !== undefined) {
      seen.escaped.add(name);
    }
  };
  new Visitor({
    ImportDeclaration(declaration): void {
      const node = declaration as unknown as Node;
      const specifiers = node['specifiers'] as Array<Node>;
      if (specifiers.some((s) => s.type !== 'ImportSpecifier')) {
        reexported(node);
      }
    },
    ExportNamedDeclaration(node): void {
      const declaration = (node as unknown as Node)['declaration'] as Node | null;
      for (const declarator of (declaration?.['declarations'] ?? []) as Array<Node>) {
        seen.exported.add(declarator);
      }
      reexported(node as unknown as Node);
    },
    ExportAllDeclaration(node): void {
      reexported(node as unknown as Node);
    },
    ImportExpression(node): void {
      reexported(node as unknown as Node);
    },
    CallExpression(expression): void {
      const call = expression as unknown as Node;
      const callee = call['callee'] as Node;
      const [list] = call['arguments'] as Array<Node>;
      if (segmentOf(callee)?.name === 'then' && list && FUNCTIONS.has(list.type)) {
        seen.bound.add(callee);
        seen.bound.add(unwrap(callee['object']).node as Node);
      }
      // A list whose result goes elsewhere, or that binds no `t`, is read where the scan cannot follow.
      const isBound = seen.bound.has(call) && namespacesOf(list, imports) !== undefined;
      if (isBound && loads(callee, callees) && list?.type === 'ArrayExpression') {
        for (const element of list['elements'] as Array<unknown>) {
          if (isNode(element)) {
            seen.listed.add(element);
          }
        }
      }
    },
    MemberExpression(expression): void {
      const node = expression as unknown as Node;
      seen.memberOf.set(node['object'] as Node, node);
    },
    VariableDeclarator(declarator): void {
      const { id, init } = declarator as unknown as Node;
      const { node } = unwrap(init);
      if (!isNode(node)) {
        return;
      }
      seen.declared.add(node);
      if (isPlain(id as Node) && !seen.exported.has(declarator as unknown as Node)) {
        seen.bound.add(node);
      }
    },
  }).visit(program as unknown as Parameters<Visitor['visit']>[0]);
  return seen;
}

/** Whether a name holding a hook's result is passed on whole, or as its `t`. */
function hookEscapes(id: Node, { seen, read }: { seen: Seen; read: ReadonlySet<Node> }): boolean {
  const member = seen.memberOf.get(id);
  if (!member) {
    return true;
  }
  return segmentOf(member)?.name === 't' && !read.has(member) && !seen.declared.has(member);
}

/** Whether a name holding a promise of `t` goes anywhere but `await` in a declarator, or `.then(fn)`. */
function promiseEscapes(id: Node, seen: Seen): boolean {
  const member = seen.memberOf.get(id);
  return member ? !seen.bound.has(member) : !seen.declared.has(id);
}

/** The namespaces a `t`, a hook's result, or a promise of `t`, passed on whole holds. */
function heldBy(
  binding: Binding | undefined,
  { id, seen, read }: { id: Node; seen: Seen; read: ReadonlySet<Node> },
): ReadonlyArray<string> {
  if (!binding) {
    return [];
  }
  if ('namespaces' in binding) {
    return binding.namespaces;
  }
  if ('promise' in binding) {
    return promiseEscapes(id, seen) ? binding.promise : [];
  }
  return 'hook' in binding && hookEscapes(id, { seen, read }) ? binding.hook : [];
}

/**
 * The namespaces a file may read in ways the scan cannot follow: imported other than by name,
 * re-exported, listed where no load reads the list, or a `t` passed on. Pruning keeps them whole.
 */
export function escapedNamespaces(program: Node, scanned: Scanned): Set<string> {
  const { imports, bindings, read, callees } = scanned;
  const seen = walk(program, { callees, imports });
  const values: Array<Node> = [];
  valuesIn(program, values);
  for (const id of values) {
    const name = id['name'] as string;
    const imported = imports.get(name);
    if (imported !== undefined) {
      if (!seen.listed.has(id)) {
        seen.escaped.add(imported);
      }
      continue;
    }
    const binding = read.has(id) ? undefined : resolve(bindings, { name, position: id.start });
    for (const namespace of heldBy(binding, { id, seen, read })) {
      seen.escaped.add(namespace);
    }
  }
  return seen.escaped;
}
