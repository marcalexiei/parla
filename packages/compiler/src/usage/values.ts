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

/** The values a binding pattern reads, to `visit`: defaults and computed keys, not the names it binds. */
function patternValues(node: unknown, visit: (value: Node) => void): void {
  if (!isNode(node)) {
    return;
  }
  if (node.type === 'AssignmentPattern') {
    patternValues(node['left'], visit);
    visit(node['right'] as Node);
  } else if (node.type === 'ObjectPattern' || node.type === 'ArrayPattern') {
    for (const element of (node['properties'] ?? node['elements']) as Array<unknown>) {
      patternValues(element, visit);
    }
  } else if (node.type === 'Property') {
    if (node['computed']) {
      visit(node['key'] as Node);
    }
    patternValues(node['value'], visit);
  } else if (node.type === 'RestElement') {
    patternValues(node['argument'], visit);
  } else if (node.type === 'TSParameterProperty') {
    patternValues(node['parameter'], visit);
  }
}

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
    if (NAMES[node.type] === name) {
      for (const pattern of Array.isArray(value) ? value : [value]) {
        patternValues(pattern, (child) => {
          valuesIn(child, out);
        });
      }
      // Of TypeScript's nodes, only `x as T` and its like hold a value.
    } else if (!isKey && (!isType || name === 'expression')) {
      for (const child of Array.isArray(value) ? value : [value]) {
        if (isNode(child)) {
          valuesIn(child, out);
        }
      }
    }
  }
}
