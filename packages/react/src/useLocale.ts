import type { Locale } from '@parlajs/core';

import { useParlaInstance } from './provider.ts';

/** The current locale, the supported ones, and a switch that loads first. */
export function useLocale(): {
  readonly locale: Locale;
  readonly locales: ReadonlyArray<Locale>;
  readonly switchLocale: (locale: Locale) => Promise<void>;
} {
  const { locale, locales, switchLocale } = useParlaInstance();
  return { locale, locales, switchLocale };
}
