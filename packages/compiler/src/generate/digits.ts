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
