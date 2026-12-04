import type { Namespace } from '@parlajs/core';

import { useSource } from './context.ts';
import type { Loaded } from './parla.ts';

/**
 * Messages for the namespaces, keyed by namespace: `const t = $derived(await messages.t)` waits in
 * the nearest `<svelte:boundary>` until they load. Needs Svelte's `experimental.async`.
 */
export function useParla<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: Promise<Loaded<L>> } {
  const source = useSource();
  return {
    get t(): Promise<Loaded<L>> {
      return source.parla.load(namespaces, source.locale);
    },
  };
}
