import type { Namespace } from '@parlajs/core';
import { computed } from 'vue';
import type { ComputedRef } from 'vue';

import type { Loaded } from './parla.ts';
import { useInstance } from './provider.ts';

/**
 * Messages for the namespaces, keyed by namespace: `const { t } = await useParla([ns])` in an async
 * `setup`, which waits in the nearest `<Suspense>`. A locale switch never waits: `switchLocale` loads first.
 */
export async function useParla<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): Promise<{ readonly t: ComputedRef<Loaded<L>> }> {
  const parla = useInstance();
  const t = computed(() => parla.value.loaded(namespaces));
  // A switch meanwhile loads them too, so `t` then has them in the new locale.
  await parla.value.load(namespaces);
  return { t: t as ComputedRef<Loaded<L>> };
}
