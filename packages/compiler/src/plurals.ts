import type { MessageInfo } from './compile.ts';

// Italian's `many` is for millions: asking every catalog for it would be noise.
const COMMON = Array.from({ length: 1000 }, (_, n) => n);
const CATEGORIES: ReadonlySet<string> = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

interface Rules {
  readonly rules: Intl.PluralRules;
  /** The numbers below 1000 of each category. */
  readonly numbers: ReadonlyMap<string, ReadonlyArray<string>>;
}

const known = new Map<string, Rules | undefined>();

function makeRules(locale: string, type: Intl.PluralRuleType): Rules | undefined {
  try {
    if (Intl.PluralRules.supportedLocalesOf(locale).length === 0) {
      // It would answer for the machine's own locale.
      return undefined;
    }
    const rules = new Intl.PluralRules(locale, { type });
    return { rules, numbers: Map.groupBy(COMMON.map(String), (n) => rules.select(Number(n))) };
  } catch {
    // `pt_BR`, which `Intl` rejects.
    return undefined;
  }
}

/** `undefined` for a locale whose plurals `Intl` does not know. */
function rulesOf(locale: string, type: Intl.PluralRuleType): Rules | undefined {
  const key = `${locale} ${type}`;
  if (!known.has(key)) {
    known.set(key, makeRules(locale, type));
  }
  return known.get(key);
}

const same = new Map<string, boolean>();

/** Whether a message's plurals read the same under both locales' rules. */
export function samePlurals(a: string, b: string): boolean {
  const key = `${a} ${b}`;
  let answer = same.get(key);
  if (answer === undefined) {
    answer = (['cardinal', 'ordinal'] as const).every((type) => {
      const [one, two] = [rulesOf(a, type)?.rules, rulesOf(b, type)?.rules];
      return (
        one !== undefined &&
        two !== undefined &&
        [...COMMON, 0.1, 0.5, 1.5, 2.5, 1e6].every((n) => one.select(n) === two.select(n))
      );
    });
    same.set(key, answer);
  }
  return answer;
}

const hasCategory = (keys: ReadonlySet<string>): boolean =>
  [...keys].some((key) => CATEGORIES.has(key));

/** The categories `locale` uses for everyday numbers that a plural leaves to its catch-all. */
export function missingPlurals(
  locale: string,
  { own, source }: { own: MessageInfo; source: MessageInfo | undefined },
): Array<string> {
  const missing = new Set<string>();
  for (const { type, keys } of own.plurals) {
    // One form for every ordinal (`8º`) is a choice; for every count, only where the source has one too.
    const counts =
      type === 'cardinal' &&
      source?.plurals.some((p) => p.type === type && hasCategory(p.keys)) === true;
    if (counts || hasCategory(keys)) {
      for (const [category, numbers] of rulesOf(locale, type)?.numbers ?? []) {
        if (category !== 'other' && !keys.has(category) && !numbers.every((n) => keys.has(n))) {
          missing.add(category);
        }
      }
    }
  }
  return [...missing];
}
