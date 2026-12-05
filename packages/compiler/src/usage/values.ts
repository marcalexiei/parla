import { isNode } from './ast.ts';
import type { Node } from './ast.ts';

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
export function valuesIn(node: Node, out: Array<Node>): void {
  if (node.type === 'ImportDeclaration') {
    return;
  }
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
