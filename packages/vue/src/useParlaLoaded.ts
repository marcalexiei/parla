import type { Namespace } from '@parlajs/core';
import { computed, shallowRef, watch } from 'vue';
import type { ComputedRef } from 'vue';

import type { Loaded } from './parla.ts';
import { useInstance } from './provider.ts';

/** `t` is `undefined` until the namespaces load: for components outside `<Suspense>`. */
export function useParlaLoaded<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: ComputedRef<Loaded<L> | undefined> } {
  const parla = useInstance();
  const settled = shallowRef(0);
  const t = computed(() => {
    // oxlint-disable-next-line typescript/no-meaningless-void-operator -- reading the ref subscribes the computed to it
    void settled.value;
    return parla.value.loaded(namespaces);
  });
  watch(
    // The locale too: after a failed download, a switch is the next chance to load.
    [t, (): string => parla.value.locale],
    async ([value]) => {
      if (!value) {
        await parla.value.load(namespaces);
        settled.value += 1;
      }
    },
    { immediate: true },
  );
  return { t };
}
