interface Subtags {
  readonly language: string;
  readonly script?: string | undefined;
  readonly region?: string | undefined;
}

/** Without `Intl.Locale` (Hermes), the tag's own subtags: `en-US` still matches `en`. */
function subtags(tag: string): Subtags | undefined {
  const [language = '', ...rest] = tag.toLowerCase().split('-');
  if (!/^[a-z]{2,8}$/.test(language)) {
    return undefined;
  }
  return {
    language,
    script: rest.find((s) => /^[a-z]{4}$/.test(s)),
    region: rest.find((s) => /^(?:[a-z]{2}|\d{3})$/.test(s)),
  };
}

/** `zh-TW` → `zh-Hant-TW`: the likely script and region, to compare tags that omit them. */
export function maximize(tag: string): Subtags | undefined {
  // Android reports `it_IT`, which `Intl.Locale` rejects.
  const bcp47 = tag.replaceAll('_', '-');
  try {
    return typeof Intl.Locale === 'function' ? new Intl.Locale(bcp47).maximize() : subtags(bcp47);
  } catch {
    return undefined;
  }
}

/**
 * Picks the best supported locale from a preference list such as `navigator.languages` or, in
 * React Native, `getLocales().map((l) => l.languageTag)` from `expo-localization`.
 */
export function matchLocale<L extends string>(
  requested: ReadonlyArray<string>,
  supported: ReadonlyArray<L>,
  fallback: L,
): L {
  const candidates = supported.map((tag) => ({ tag, locale: maximize(tag) }));
  for (const req of requested) {
    const exact = supported.find((l) => l.toLowerCase() === req.toLowerCase());
    if (exact !== undefined) {
      return exact;
    }
    const want = maximize(req);
    if (!want) {
      continue;
    }
    // Same language; then the same script (zh-Hant ≠ zh-Hans) outranks the same region.
    let best: { tag: L; score: number } | undefined;
    for (const { tag, locale } of candidates) {
      if (locale?.language === want.language) {
        const score =
          (locale.script === want.script ? 2 : 0) + (locale.region === want.region ? 1 : 0);
        if (!best || score > best.score) {
          best = { tag, score };
        }
      }
    }
    if (best) {
      return best.tag;
    }
  }
  return fallback;
}
