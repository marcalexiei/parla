import type { Namespace } from '@parlajs/core';
import { createMemo, untrack } from 'solid-js';
import type { Accessor } from 'solid-js';

import type { Loaded } from './parla.ts';
import { useSource } from './provider.ts';

async function settled(promise: Promise<unknown>): Promise<boolean> {
  await promise;
  return true;
}

/**
 * Messages for the namespaces, keyed by namespace. Reading `t()` waits, in the nearest `<Loading>`,
 * until they load for the current locale; loaded ones never wait, and neither does a locale switch.
 */
export function useParla<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: Accessor<Loaded<L>> } {
  const source = useSource();
  // Before the memos: hydration runs those it adopts with a fake `Promise`, which core would cache.
  untrack(() => {
    const { parla, locale } = source();
    void parla.load(namespaces, locale());
  });
  // Solid serializes what an async memo resolves to: a flag, as it cannot serialize `t`'s functions.
  const ready = createMemo((): boolean | Promise<boolean> => {
    const { parla, locale } = source();
    const t = parla.loaded(namespaces, locale());
    return t ? true : settled(parla.load(namespaces, locale()));
  });
  return {
    t: createMemo((): Loaded<L> | Promise<Loaded<L>> => {
      const { parla, locale } = source();
      ready();
      return parla.loaded(namespaces, locale()) ?? parla.load(namespaces, locale());
    }),
  };
}
