import type { Namespace } from '@parlajs/core';
import { useEffect, useReducer, useState } from 'react';

import { useParlaInstance } from './provider.ts';
import type { Loaded } from './server.ts';

/**
 * `{ t }` once the namespaces load for the current locale, `{ t: undefined }` until then: it never
 * suspends. A failed download reaches the error boundary, as with `useParla`.
 */
export function useParlaLoaded<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: Loaded<L> | undefined } {
  const parla = useParlaInstance();
  const t = parla.loaded(namespaces);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [failure, setFailure] = useState<{ readonly error: unknown }>();
  // No deps: `namespaces` is a new array each render, and `load` returns the cached promise.
  useEffect(() => {
    if (!t) {
      void (async (): Promise<void> => {
        try {
          await parla.load(namespaces);
          rerender();
        } catch (error) {
          setFailure({ error });
        }
      })();
    }
  });
  if (failure) {
    throw failure.error;
  }
  return { t };
}
