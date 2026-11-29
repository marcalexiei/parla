import {
  getNumberFormatOptions,
  parseNumberPattern,
  parseNumberSkeleton,
} from '@messageformat/number-skeleton';
import type { Model } from 'messageformat';

type Options = Readonly<Record<string, string | number | boolean>>;

const call = (name: string, options: Options): Model.FunctionRef => ({
  type: 'function',
  name,
  options: Object.fromEntries(
    Object.entries(options).map(([k, v]) => [k, { type: 'literal', value: String(v) }]),
  ),
});

const isSkeleton = (style: string): boolean => style.startsWith('::');

/** The skeleton parser knows every concise stem but these. */
const STEMS: Readonly<Record<string, string>> = {
  '+?': 'sign-except-zero',
  '()?': 'sign-accounting-except-zero',
};

const expand = (skeleton: string): string =>
  skeleton
    .split(' ')
    .map((stem) => STEMS[stem] ?? stem)
    .join(' ');

/** `{n, number, style}`. */
export function numberFunction(style: string): Model.FunctionRef {
  if (style === '' || style === 'integer' || style === 'percent') {
    return call(style || 'number', {});
  }
  const fail = (detail: string): never => {
    throw new Error(`ICU number style "${style}" is not supported: ${detail}`);
  };
  // The pattern parser drops padding.
  if (!isSkeleton(style) && style.includes('*')) {
    fail('padding');
  }
  const { scale = 1, ...skeleton } = isSkeleton(style)
    ? parseNumberSkeleton(expand(style.slice(2)), (error) => fail(error.message))
    : parseNumberPattern(style, 'XXX', (error) => fail(error.message));
  const percent = skeleton.unit?.style === 'percent';
  // As in FormatJS, 0.25 is 25% without `scale/100` too.
  if (percent && scale !== 1 && scale !== 100) {
    fail(`scale/${scale}`);
  }
  const { style: kind = 'decimal', ...options } = getNumberFormatOptions(
    percent ? { ...skeleton, scale: 100 } : skeleton,
    (stem, option) => fail(option === undefined ? stem : `${stem}/${option}`),
  );
  if (options.currency === 'XXX' && !style.includes('XXX')) {
    fail('it names no currency, as ::currency/EUR does');
  }
  return call(kind === 'decimal' ? 'number' : kind, {
    ...(options as Options),
    ...(percent || scale === 1 ? {} : { scale }),
  });
}

const STYLES = new Set(['short', 'medium', 'long', 'full']);
const DIGITS = ['numeric', '2-digit'];
const TEXT = ['short', 'short', 'short', 'long', 'narrow'];

/** Each skeleton letter: its option and that option's value per length; a gap is unsupported. */
const FIELDS: Readonly<Record<string, readonly [string, ReadonlyArray<string | undefined>]>> = {
  G: ['era', TEXT],
  y: ['year', ['numeric', '2-digit', 'numeric', 'numeric']],
  M: ['month', [...DIGITS, 'short', 'long', 'narrow']],
  L: ['month', [...DIGITS, 'short', 'long', 'narrow']],
  d: ['day', DIGITS],
  E: ['weekday', TEXT],
  e: ['weekday', [undefined, undefined, 'short', 'long', 'narrow']],
  c: ['weekday', [undefined, undefined, 'short', 'long', 'narrow']],
  h: ['hour', DIGITS],
  H: ['hour', DIGITS],
  K: ['hour', DIGITS],
  k: ['hour', DIGITS],
  j: ['hour', DIGITS],
  m: ['minute', DIGITS],
  s: ['second', DIGITS],
  S: ['fractionalSecondDigits', ['1', '2', '3']],
  B: ['dayPeriod', TEXT],
  z: ['timeZoneName', ['short', 'short', 'short', 'long']],
  O: ['timeZoneName', ['shortOffset', undefined, undefined, 'longOffset']],
  v: ['timeZoneName', ['shortGeneric', undefined, undefined, 'longGeneric']],
};
const CYCLES: Readonly<Record<string, string>> = { h: 'h12', H: 'h23', K: 'h11', k: 'h24' };

/** `{d, date, style}` or `{d, time, style}`. */
export function dateFunction(name: 'date' | 'time', style: string): Model.FunctionRef {
  if (style === '') {
    return call(name, name === 'time' ? { style: 'medium' } : {});
  }
  if (STYLES.has(style)) {
    return call(name, { style });
  }
  if (!isSkeleton(style)) {
    throw new Error(
      `ICU ${name} style "${style}" is not supported: use short, medium, long, full or a skeleton, ::yMMMd`,
    );
  }
  const options: Record<string, string> = {};
  for (const [run] of style.slice(2).matchAll(/(?<letter>.)\k<letter>*/gsu)) {
    const letter = run.charAt(0);
    // Punctuation is the locale's, and `h` already asks for a day period.
    if (/[A-Zb-z]/u.test(letter)) {
      const [option, values] = FIELDS[letter] ?? ['', []];
      const value = values[run.length - 1];
      if (value === undefined || options[option] !== undefined) {
        throw new Error(`ICU ${name} skeleton "${style}" is not supported: "${run}"`);
      }
      options[option] = value;
    }
    const cycle = CYCLES[letter];
    if (cycle) {
      options['hourCycle'] = cycle;
    }
  }
  return call(name, options);
}
