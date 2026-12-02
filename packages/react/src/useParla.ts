import type { Namespace } from '@parlajs/core';
import { use } from 'react';

import { useParlaInstance } from './provider.ts';
import type { Loaded } from './server.ts';

/**
 * Messages for the namespaces, keyed by namespace. Suspends until they load for the current
 * locale; loaded ones never suspend, and neither does a locale switch: `switchLocale` loads first.
 */
export function useParla<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: Loaded<L> } {
  const parla = useParlaInstance();
  // No `use` once loaded: in a synchronous `act`, it stops React before updates from effects.
  return { t: parla.loaded(namespaces) ?? use(parla.load(namespaces)) };
}
