import { parseSync, Visitor } from 'oxc-parser';
import type { Program } from 'oxc-parser';

import { isNode, keyOf, memberChain, staticKeys } from './ast.ts';
import type { Chain, Node, Segment } from './ast.ts';
import { collectBindings, resolve } from './bindings.ts';
import type { Binding } from './bindings.ts';
import { escapedNamespaces } from './escapes.ts';
import { mentionedNamespaces, namespaceImports } from './namespaces.ts';
import { scriptView, viewName } from './templates.ts';
import { valuesIn } from './values.ts';

export interface Range {
  readonly start: number;
  readonly end: number;
}

/** A key a file reads from `t`, or with `prefix`, any key under it. */
export interface KeyUsage {
  readonly namespace: string;
  /** Dotted; with `prefix`, the group whose keys may all be read, `''` for the whole namespace. */
  readonly key: string;
  readonly prefix: boolean;
  /** The key's own range, or with `prefix`, the expression's. */
  readonly range: Range;
  /** A call: its range, and the keys it passes, undefined when they are not static. */
  readonly call?: { readonly range: Range; readonly params: ReadonlyArray<string> | undefined };
}

/** Files `scanUsages` reads. */
export const USAGE_EXTENSIONS = [
  'js',
  'jsx',
  'mjs',
  'ts',
  'tsx',
  'mts',
  'vue',
  'svelte',
  'astro',
] as const;

/** Hooks that take a list of namespaces and return `{ t }`. */
export const CALLEES: ReadonlySet<string> = new Set(['useParla', 'useParlaLoaded']);

/** The keys a call passes: none without an argument, unknown when they are not static. */
const paramKeys = (params: Node | undefined): Array<string> | undefined =>
  params ? staticKeys(params) : [];

// Offsets in the view are the file's, so usages point into the template itself.
const TEMPLATE = /\.(?:vue|svelte|astro)$/;

type KeyChain = Chain & { namespace: string; key: ReadonlyArray<Segment> };

/** `t.ns.…` on a bound `t`, with the key split from its namespace. */
function keyChainOf(node: Node, bindings: ReadonlyArray<Binding>): KeyChain | undefined {
  const chain = memberChain(node);
  const binding =
    chain && resolve(bindings, { name: chain.root['name'] as string, position: node.start });
  if (!binding) {
    return undefined;
  }
  if ('namespace' in binding) {
    return { ...chain, namespace: binding.namespace, key: chain.segments };
  }
  if ('promise' in binding) {
    return undefined;
  }
  let { segments } = chain;
  if ('hook' in binding) {
    // A hook's result not destructured: `messages.t.checkout.title()`.
    if (segments[0]?.name !== 't') {
      return undefined;
    }
    segments = segments.slice(1);
  }
  const namespaces = 'hook' in binding ? binding.hook : binding.namespaces;
  // Vue's ref: `t.value.checkout.title()`.
  if (segments[0]?.name === 'value' && !namespaces.includes('value')) {
    segments = segments.slice(1);
  }
  // `t` is keyed by namespace: `t.checkout.title()`.
  const [namespace, ...key] = segments;
  return namespace && namespaces.includes(namespace.name)
    ? { ...chain, namespace: namespace.name, key }
    : undefined;
}

/** A namespace taken out of a load, then passed on: any key may be used. */
function passedOn(
  root: Node,
  { bindings, read }: { bindings: ReadonlyArray<Binding>; read: ReadonlySet<Node> },
): Array<KeyUsage> {
  const usages: Array<KeyUsage> = [];
  const values: Array<Node> = [];
  if (bindings.some((binding) => 'namespace' in binding)) {
    valuesIn(root, values);
  }
  for (const node of values) {
    const binding = read.has(node)
      ? undefined
      : resolve(bindings, { name: node['name'] as string, position: node.start });
    if (binding && 'namespace' in binding) {
      const range = { start: node.start, end: node.end };
      usages.push({ namespace: binding.namespace, key: '', prefix: true, range });
    }
  }
  return usages;
}

// JSX is common in `.js`, which oxc reads as plain JavaScript.
const JS = /\.[cm]?js$/;

/** A file's program, and whether parts of it could not be parsed. */
function parse({ path, text }: { readonly path: string; readonly text: string }): {
  program: Program;
  partial: boolean;
} {
  if (TEMPLATE.test(path)) {
    const view = scriptView(path, text);
    const parsed = parseSync(viewName(path, text), view.text);
    return { program: parsed.program, partial: view.partial || parsed.errors.length > 0 };
  }
  const parsed = parseSync(path, text, JS.test(path) ? { lang: 'jsx' } : {});
  return { program: parsed.program, partial: parsed.errors.length > 0 };
}

/** What a file reads: its keys, and the namespaces it may read in ways the scan cannot follow. */
export interface Scan {
  readonly usages: ReadonlyArray<KeyUsage>;
  readonly escaped: ReadonlySet<string>;
}

/** Every `t.ns.key` a file reads, through the hooks `callees` names or `parla.load`. */
export function scanUsages(
  file: { readonly path: string; readonly text: string },
  callees: ReadonlySet<string> = CALLEES,
): Scan {
  const { program, partial } = parse(file);
  const bindings: Array<Binding> = [];
  const root = program as unknown as Node;
  const imports = namespaceImports(root);
  collectBindings(root, { scope: root, callees, imports, out: bindings });
  const usages: Array<KeyUsage> = [];
  // A chain is read whole, from its outermost member.
  const read = new Set<Node>();

  const keyChain = (node: Node): KeyChain | undefined => keyChainOf(node, bindings);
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
      const [params] = call['arguments'] as Array<Node>;
      usages.push({
        namespace: chain.namespace,
        key: keyOf(chain.key),
        prefix: false,
        range: { start: first.start, end: last.end },
        call: { range: { start: call.start, end: call.end }, params: paramKeys(params) },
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
      const [first] = key;
      const last = key.at(-1);
      if (isStatic && first && last) {
        usages.push({
          namespace,
          key: raw,
          prefix: false,
          range: { start: first.start, end: last.end },
        });
      }
      usages.push({
        namespace,
        key: raw,
        prefix: true,
        range: { start: node.start, end: node.end },
      });
    },
  }).visit(program);

  const escaped = escapedNamespaces(root, { imports, bindings, read, callees });
  // What the parser skipped may read any namespace the file names.
  for (const name of partial ? mentionedNamespaces(file.text) : []) {
    escaped.add(name);
  }
  return { usages: [...usages, ...passedOn(root, { bindings, read })], escaped };
}
