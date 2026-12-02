import type { Locale } from '@parlajs/core';
import { computed } from 'vue';
import type { ComputedRef } from 'vue';

import { useInstance } from './provider.ts';

/** The current locale, the supported ones, and a switch that loads first. */
export function useLocale(): {
  readonly locale: ComputedRef<Locale>;
  readonly locales: ComputedRef<ReadonlyArray<Locale>>;
  readonly switchLocale: (locale: Locale) => Promise<void>;
} {
  const parla = useInstance();
  return {
    locale: computed(() => parla.value.locale),
    locales: computed(() => parla.value.locales),
    switchLocale: async (locale) => parla.value.switchLocale(locale),
  };
}
