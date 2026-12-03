// A locale of another script, such as `ar`, has latin digits in some engines and its own in others.
const DIGITLESS_SCRIPTS = new Set([
  'Armn',
  'Cyrl',
  'Geor',
  'Grek',
  'Hans',
  'Hant',
  'Hebr',
  'Jpan',
  'Kore',
  'Latn',
]);

/** Whether `Intl` writes 0 to 999 as JavaScript does: asking it in a browser costs what this saves. */
export function hasPlainDigits(locale: string): boolean {
  const { script = '' } = new Intl.Locale(locale).maximize();
  const numbers = new Intl.NumberFormat(locale);
  return (
    DIGITLESS_SCRIPTS.has(script) &&
    Array.from({ length: 1000 }, (_, n) => n).every((n) => numbers.format(n) === String(n))
  );
}

// Languages every engine has data for: another may be written as one of its fallbacks.
const COMMON_LANGUAGES = new Set(
  'af am ar bg bn ca cs da de el en es et fa fi fil fr gu he hi hr hu id it ja kn ko lt lv ml mr ms nb nl pl pt ro ru sk sl sr sv sw ta te th tr uk ur vi zh'.split(
    ' ',
  ),
);

/** The integers checked against `Intl`: at each power of ten up to the runtime's limit, and between. */
const PROBES = Array.from({ length: 13 }, (_, i) => 10 ** (i + 3)).flatMap((power) => [
  power,
  power + 1,
  power + Math.floor(power / 7),
  power * 9 - 1,
]);

/** What `Intl` puts between the groups of three of every integer from 1000 up, if that is all it does. */
function separatorOf(locale: string): string | undefined {
  if (Intl.NumberFormat.supportedLocalesOf(locale).length === 0) {
    // It would answer for the machine's own locale.
    return undefined;
  }
  const numbers = new Intl.NumberFormat(locale);
  // Not from 10 000, as Italian does since 2022: engines differ on which locales do.
  const [separator] = /\D+/.exec(numbers.format(1000)) ?? [];
  return separator !== undefined &&
    PROBES.every((n) => numbers.format(n) === String(n).replaceAll(/\B(?=(?:\d{3})+$)/g, separator))
    ? separator
    : undefined;
}

/** The locale, then what an engine without its region or script reads instead. */
function lineage(locale: string): Array<string> {
  const subtags = new Intl.Locale(locale).baseName.split('-');
  return [locale, ...subtags.slice(1).map((_, i) => subtags.slice(0, -1 - i).join('-'))];
}

/**
 * What every engine puts between the groups of three of `locale`'s integers, or nothing where they
 * may differ: its parents, and for a language some engines lack its `fallbacks` too, must agree.
 */
export function groupSeparator(
  locale: string,
  fallbacks: ReadonlyArray<string>,
): string | undefined {
  const common = COMMON_LANGUAGES.has(new Intl.Locale(locale).language);
  const [own, ...rest] = [...lineage(locale), ...(common ? [] : fallbacks)].map((tag) =>
    separatorOf(tag),
  );
  return rest.every((other) => other === own) ? own : undefined;
}
