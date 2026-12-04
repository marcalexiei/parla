import type { Namespace } from '@parlajs/core';
import { createSubscriber } from 'svelte/reactivity';

import { useSource } from './context.ts';
import type { Loaded } from './parla.ts';

/** `t` is `undefined` until the namespaces load: for components without `experimental.async`. */
export function useParlaLoaded<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: Loaded<L> | undefined } {
  const source = useSource();
  let failure: { readonly error: unknown } | undefined;
  const settle = createSubscriber((update) => {
    void (async (): Promise<void> => {
      try {
        await source.parla.load(namespaces, source.locale);
      } catch (error) {
        failure = { error };
      }
      update();
    })();
  });
  return {
    get t(): Loaded<L> | undefined {
      const t = source.parla.loaded(namespaces, source.locale);
      if (!t) {
        settle();
        if (failure) {
          throw failure.error;
        }
      }
      return t;
    },
  };
}
