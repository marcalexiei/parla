import { checkInstance, parlaMessage } from '@parlajs/core';
import { getContext, setContext } from 'svelte';

import type { Parla } from './parla.ts';
import { Source } from './source.svelte.ts';

const PARLA = Symbol('parla');

/** Provides the instance to the component's children: call it in the root component. */
export function setParla(parla: Parla): void {
  checkInstance(parla);
  setContext(PARLA, new Source(parla));
}

export function useSource(): Source {
  const source = getContext<Source | undefined>(PARLA);
  if (!source) {
    throw new Error(parlaMessage('call setParla(parla) in your root component'));
  }
  return source;
}
