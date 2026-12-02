import type { Loadable } from './ids.ts';

/** What React's `use()` reads: `value` once fulfilled. */
export type Settled = Promise<object> & { readonly value?: object };

/** The lists read so far, as a tree: one step per namespace. */
export interface Reads {
  promise?: Settled;
  next?: Map<Loadable, Reads>;
}

interface Read {
  readonly list: ReadonlyArray<Loadable>;
  readonly locale: string;
  readonly promise: Settled;
}

function entry<K>(map: Map<K, Reads>, key: K): Reads {
  let node = map.get(key);
  if (!node) {
    node = {};
    map.set(key, node);
  }
  return node;
}

/** A list read before, without resolving it again: components pass the same one on every render. */
export function again(root: Reads | undefined, list: ReadonlyArray<Loadable>): Settled | undefined {
  let node = root;
  for (const ns of list) {
    node = node?.next?.get(ns);
  }
  return node?.promise;
}

export function remember(reads: Map<string, Reads>, { list, locale, promise }: Read): void {
  if (promise.value) {
    let node = entry(reads, locale);
    for (const ns of list) {
      node.next ??= new Map();
      node = entry(node.next, ns);
    }
    node.promise = promise;
  }
}
