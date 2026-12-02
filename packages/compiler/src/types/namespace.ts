import type { MessageInfo } from '../compile/info.ts';

import { prop } from './names.ts';
import { OTHER, signature } from './signature.ts';

interface Leaf {
  readonly leaf: string;
  readonly doc?: string;
  readonly rich?: boolean;
}

// A map, as a key may be `constructor` or `__proto__`.
// oxlint-disable-next-line typescript/no-empty-object-type -- a type alias cannot refer to itself here
interface Tree extends Map<string, Tree | Leaf> {}

const isLeaf = (n: Tree | Leaf): n is Leaf => !(n instanceof Map);

/** Whether `node` holds a message with markup (`rich`) or one without. */
const holds = (node: Tree | Leaf, rich: boolean): boolean =>
  isLeaf(node) ? Boolean(node.rich) === rich : [...node.values()].some((n) => holds(n, rich));

function render(tree: Tree, indent: string): string {
  const lines: Array<string> = [];
  for (const [key, node] of tree) {
    if (isLeaf(node)) {
      if (node.doc !== undefined) {
        // Not `/\s*\n\s*/g`, quadratic in a run of spaces.
        const doc = node.doc.split('\n').map((line) => line.trim());
        const text = doc
          .filter(Boolean)
          .join(' ')
          .replaceAll('*/', String.raw`*\/`);
        lines.push(`${indent}/** ${text} */`);
      }
      lines.push(`${indent}${prop(key)}${node.leaf};`);
    } else {
      lines.push(`${indent}${prop(key)}: {`, render(node, `${indent}  `), `${indent}};`);
    }
  }
  return lines.join('\n');
}

export interface NamespaceTypes {
  /** The interfaces, without imports. */
  readonly code: string;
  /** Whether the namespace's interface takes `Node`: only markup needs it. */
  readonly generic: boolean;
  /** Whether `code` names `Text`. */
  readonly usesText: boolean;
}

function treeOf(entries: ReadonlyArray<[path: Array<string>, leaf: Leaf]>): Tree {
  const tree: Tree = new Map();
  for (const [path, leaf] of entries) {
    const last = path.at(-1) ?? '';
    let node = tree;
    for (const segment of path.slice(0, -1)) {
      let child = node.get(segment);
      if (!child || isLeaf(child)) {
        child = new Map();
        node.set(segment, child);
      }
      node = child;
    }
    node.set(last, leaf);
  }
  return tree;
}

const pascal = (key: string): string =>
  key
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');

/**
 * Plain messages in a non-generic `XText`, and those with markup in `XMessages<Node> extends XText`,
 * so instantiating `Node` skips every plain message. A group holding both splits the same way.
 */
function declare(
  tree: Tree,
  { name, unique, out }: { name: string; unique: (name: string) => string; out: Array<string> },
): void {
  const plain: Tree = new Map();
  const rich: Tree = new Map();
  for (const [key, node] of tree) {
    if (!holds(node, true)) {
      plain.set(key, node);
    } else if (isLeaf(node) || !holds(node, false)) {
      rich.set(key, node);
    } else {
      const group = unique(name.replace(/Messages$/, `${pascal(key)}Messages`));
      declare(node, { name: group, unique, out });
      rich.set(key, { leaf: `: ${group}<Node>` });
    }
  }
  const text = name.replace(/Messages$/, 'Text');
  const body = (members: Tree): string => render(members, '  ');
  if (rich.size === 0) {
    out.push(`export interface ${name} {\n${body(plain)}\n}`);
  } else if (plain.size === 0) {
    out.push(`export interface ${name}<Node> {\n${body(rich)}\n}`);
  } else {
    out.push(
      `export interface ${text} {\n${body(plain)}\n}`,
      `export interface ${name}<Node> extends ${text} {\n${body(rich)}\n}`,
    );
  }
}

function withAliases(code: string): string {
  const aliases = [
    ...(code.includes('Markup<Node>') ? ['type Markup<Node> = (children: Node) => Node;'] : []),
    ...(code.includes('Other<G>') ? [OTHER] : []),
  ];
  return aliases.length > 0 ? `${aliases.join('\n')}\n\n${code}\n\nexport {};` : code;
}

export function namespaceTypes(
  messages: Map<string, { info: MessageInfo; source: string }>,
  { name, defaults }: { name: string; defaults: ReadonlySet<string> },
): NamespaceTypes {
  const leaves: Array<[Array<string>, Leaf]> = [...messages].map(([key, { info, source }]) => [
    key.split('.'),
    { leaf: signature(info, defaults), doc: source, rich: info.rich },
  ]);
  const tree = treeOf(leaves);
  const used = new Set([name]);
  const unique = (base: string): string => {
    let group = base;
    for (let n = 2; used.has(group); n += 1) {
      group = base.replace(/Messages$/, `${n}Messages`);
    }
    used.add(group);
    return group;
  };
  const out: Array<string> = [];
  declare(tree, { name, unique, out });
  const code = out.join('\n\n');
  return {
    // One alias: TypeScript instantiates it once per node type, not once per tag. `export {}` keeps
    // it private, as a .d.ts otherwise exports every top-level name.
    code: withAliases(code),
    generic: holds(tree, true),
    usesText: leaves.some(([, leaf]) => leaf.leaf === ': Text'),
  };
}
