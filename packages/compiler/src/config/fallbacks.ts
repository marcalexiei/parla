import type { ResolvedConfig } from './config.ts';

/** The locales listed for `locale`, then its parents: `zh-Hant-TW` → `zh-Hant`, `zh`. */
export function parents(config: ResolvedConfig, locale: string): Array<string> {
  const subtags = locale.split('-');
  const bases = subtags.map((_, i) => subtags.slice(0, -1 - i).join('-'));
  return [
    ...(config.fallbacks[locale] ?? []),
    ...bases.filter((base) => config.locales.includes(base)),
  ];
}

/** Locales to try, in order, when `locale` lacks a key. */
export function fallbackChain(config: ResolvedConfig, locale: string): Array<string> {
  return [...new Set([...parents(config, locale), config.sourceLocale])].filter(
    (l) => l !== locale,
  );
}
