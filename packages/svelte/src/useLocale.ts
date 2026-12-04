import type { Locale } from '@parlajs/core';

import { useSource } from './context.ts';

/** The locale on screen, the supported ones, and a switch that loads first. */
export function useLocale(): {
  readonly locale: Locale;
  readonly locales: ReadonlyArray<Locale>;
  readonly switchLocale: (locale: Locale) => Promise<void>;
} {
  const source = useSource();
  return {
    get locale(): Locale {
      return source.locale;
    },
    get locales(): ReadonlyArray<Locale> {
      return source.parla.locales;
    },
    switchLocale: async (locale) => source.parla.switchLocale(locale),
  };
}
