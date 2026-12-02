// x18n's JS scanner does not read accessor chains yet, so Parla's `t.cart.items()` needs its own.
import type { Scanner } from '@x18n/core';
import { parseSync, Visitor } from 'oxc-parser';

import { isNode, keyOf, memberChain, staticKeys } from './ast.ts';
import type { Chain, Node, Segment } from './ast.ts';
import { collectBindings, resolve } from './bindings.ts';
import type { Binding } from './bindings.ts';
import { namespaceImports } from './namespaces.ts';
import { scriptView, viewName } from './templates.ts';
import type { Declared, Usage } from './types.ts';
import { valuesIn } from './values.ts';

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
): Array<Usage> {
  const usages: Array<Usage> = [];
  const values: Array<Node> = [];
  if (bindings.some((binding) => 'namespace' in binding)) {
    valuesIn(root, values);
  }
  for (const node of values) {
    const binding = read.has(node)
      ? undefined
      : resolve(bindings, { name: node['name'] as string, position: node.start });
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
  return usages;
}

export function accessorScanner(callees: ReadonlySet<string>, declared: Declared): Scanner {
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
      collectBindings(root, {
        scope: root,
        callees,
        imports: namespaceImports(root),
        out: bindings,
      });
      const usages: Array<Usage> = [];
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

      return { usages: [...usages, ...passedOn(root, { bindings, read })] };
    },
  };
}
