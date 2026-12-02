import type { Locale } from '@parlajs/core';
import type { Accessor } from 'solid-js';

import { useSource } from './provider.ts';

/** The locale on screen, the supported ones, and a switch that loads first. */
export function useLocale(): {
  readonly locale: Accessor<Locale>;
  readonly locales: Accessor<ReadonlyArray<Locale>>;
  readonly switchLocale: (locale: Locale) => Promise<void>;
} {
  const source = useSource();
  return {
    locale: () => source().locale(),
    locales: () => source().parla.locales,
    switchLocale: async (locale) => source().parla.switchLocale(locale),
  };
}
