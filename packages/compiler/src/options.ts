import type { Model } from 'messageformat';

type Value = Model.Literal | Model.VariableRef;
type Options = Record<string, Value>;

const DIGITS = [
  'minimumIntegerDigits',
  'minimumSignificantDigits',
  'maximumSignificantDigits',
  'roundingIncrement',
  'roundingMode',
  'roundingPriority',
  'trailingZeroDisplay',
];
const COMMON = ['signDisplay', 'useGrouping', 'numberingSystem', 'select', 'offset', 'scale'];
const FRACTION = ['minimumFractionDigits', 'maximumFractionDigits'];
const COMPACT = ['notation', 'compactDisplay'];
const FORMAT = [...COMMON, ...DIGITS, ...FRACTION, ...COMPACT];
const SETTINGS = ['calendar', 'numberingSystem', 'timeZone', 'hour12', 'hourCycle'];
const FIELDS = [
  'weekday',
  'era',
  'year',
  'month',
  'day',
  'dayPeriod',
  'hour',
  'minute',
  'second',
  'fractionalSecondDigits',
  'timeZoneName',
];

const NUMBERS: Readonly<Record<string, ReadonlySet<string>>> = {
  number: new Set([...FORMAT, 'style']),
  integer: new Set([...COMMON, 'minimumIntegerDigits', 'maximumSignificantDigits', ...COMPACT]),
  currency: new Set([
    ...FORMAT,
    'fractionDigits',
    'currency',
    'currencyDisplay',
    'currencySign',
    'unitDisplay',
  ]),
  percent: new Set([...FORMAT, 'currencySign']),
  unit: new Set([...FORMAT, 'unit', 'unitDisplay', 'currencyDisplay']),
};
const DATES: Readonly<Record<string, ReadonlySet<string>>> = {
  date: new Set([...SETTINGS, ...FIELDS, 'style', 'length', 'fields']),
  time: new Set([...SETTINGS, ...FIELDS, 'style', 'length', 'precision', 'timeZoneStyle']),
  datetime: new Set([
    ...SETTINGS,
    ...FIELDS,
    'style',
    'dateStyle',
    'timeStyle',
    'dateFields',
    'dateLength',
    'timePrecision',
    'timeZoneStyle',
  ]),
};

const DATE_FIELDS: ReadonlySet<string> = new Set([
  'weekday',
  'day-weekday',
  'month-day',
  'month-day-weekday',
  'year-month-day',
  'year-month-day-weekday',
]);
const LENGTHS: ReadonlySet<string> = new Set(['long', 'medium', 'short']);
const PRECISIONS = ['hour', 'minute', 'second'];
const SELECTS: ReadonlySet<string> = new Set(['plural', 'cardinal', 'ordinal', 'exact']);

const literal = (value: string): Model.Literal => ({ type: 'literal', value });

/** A literal's value, which must be one of `allowed`; a variable cannot name fields at build time. */
function chosen(name: string, value: Value, allowed: ReadonlySet<string>): string {
  if (value.type !== 'literal') {
    throw new Error(`${name} must be a literal`);
  }
  if (!allowed.has(value.value)) {
    throw new Error(`${name} must be one of ${[...allowed].join(', ')}, not "${value.value}"`);
  }
  return value.value;
}

function numberOptions(options: Options): Options {
  const { fractionDigits, ...out } = options;
  if (fractionDigits && !(fractionDigits.type === 'literal' && fractionDigits.value === 'auto')) {
    out['minimumFractionDigits'] = fractionDigits;
    out['maximumFractionDigits'] = fractionDigits;
  }
  const { select, useGrouping } = out;
  if (select?.type === 'literal') {
    chosen('select', select, SELECTS);
  }
  if (useGrouping?.type === 'literal' && useGrouping.value === 'never') {
    out['useGrouping'] = literal('false');
  }
  return out;
}

/** MF2's fields, length and precision, as `Intl`'s fields. */
function semanticFields(name: string, options: Options): Options {
  const { fields, dateFields, length, dateLength, precision, timePrecision, timeZoneStyle } =
    options;
  const out: Options = {};
  if (name !== 'time') {
    const size = length ?? dateLength;
    const isLong = size ? chosen('length', size, LENGTHS) : 'medium';
    const asked = fields ?? dateFields;
    const set = asked ? chosen('fields', asked, DATE_FIELDS) : 'year-month-day';
    const months: Record<string, string> = { long: 'long', medium: 'short', short: 'numeric' };
    for (const field of set.split('-')) {
      let value = 'numeric';
      if (field === 'month') {
        value = months[isLong] ?? value;
      } else if (field === 'weekday') {
        value = isLong === 'long' ? 'long' : 'short';
      }
      out[field] = literal(value);
    }
  }
  if (name !== 'date') {
    const asked = precision ?? timePrecision;
    const until = asked ? chosen('precision', asked, new Set(PRECISIONS)) : 'minute';
    for (const field of PRECISIONS.slice(0, PRECISIONS.indexOf(until) + 1)) {
      out[field] = literal('numeric');
    }
    if (timeZoneStyle) {
      out['timeZoneName'] = timeZoneStyle;
    }
  }
  return out;
}

const SEMANTIC = ['fields', 'dateFields', 'precision', 'timePrecision', 'timeZoneStyle'];

function dateOptions(name: string, options: Options): Options {
  const out = Object.fromEntries(
    Object.entries(options).filter(([k]) => SETTINGS.includes(k) || FIELDS.includes(k)),
  );
  if (SEMANTIC.some((k) => options[k])) {
    return { ...out, ...semanticFields(name, options) };
  }
  const { style, length, dateLength, dateStyle, timeStyle } = options;
  if (style || length || dateLength || dateStyle || timeStyle) {
    const size = style ?? length;
    if (name === 'time') {
      return { ...out, timeStyle: size ?? literal('short') };
    }
    out['dateStyle'] = dateStyle ?? dateLength ?? size ?? literal('medium');
    return name === 'date' ? out : { ...out, timeStyle: timeStyle ?? literal('short') };
  }
  if (FIELDS.some((k) => options[k])) {
    return out;
  }
  // Settings alone: the runtime adds the default style only to a call without options.
  return {
    ...out,
    ...(name === 'time' ? {} : { dateStyle: literal('medium') }),
    ...(name === 'date' ? {} : { timeStyle: literal('short') }),
  };
}

// An `Intl` object per message made a build 7 times slower.
const checked = new Set<string>();

/** Throws what `Intl` would at run time, where every option is a literal. */
function check(name: string, options: Options): void {
  const key = name + JSON.stringify(options);
  if (checked.has(key)) {
    return;
  }
  const given: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(options)) {
    if (v.type !== 'literal') {
      return;
    }
    given[k] = v.value === 'false' || v.value === 'true' ? v.value === 'true' : v.value;
  }
  if (Object.hasOwn(NUMBERS, name)) {
    const style = name === 'number' || name === 'integer' ? {} : { style: name };
    // oxlint-disable-next-line no-new -- only its errors matter
    new Intl.NumberFormat('en', { ...given, ...style } as Intl.NumberFormatOptions);
  } else {
    // oxlint-disable-next-line no-new -- only its errors matter
    new Intl.DateTimeFormat('en', given);
  }
  checked.add(key);
}

/** Which of a variable's options a function applied to it takes over. */
export function inheritedOptions(from: Model.FunctionRef, to: string): Options {
  const own = NUMBERS[to];
  const entries = Object.entries(from.options ?? {});
  if (own && Object.hasOwn(NUMBERS, from.name)) {
    // `offset` is a plural's: only its own `#` subtracts it.
    return Object.fromEntries(
      entries.filter(([k]) => own.has(k) && k !== 'style' && k !== 'offset'),
    );
  }
  if (from.name === to) {
    return Object.fromEntries(entries);
  }
  return Object.hasOwn(DATES, to) && Object.hasOwn(DATES, from.name)
    ? Object.fromEntries(
        entries.filter(([k]) => k === 'calendar' || k === 'timeZone' || k === 'hour12'),
      )
    : {};
}

/** A built-in function's options as `Intl` takes them; throws for one it cannot honour. */
export function intlOptions({ name, options = {} }: Model.FunctionRef): Options {
  const known = NUMBERS[name] ?? DATES[name] ?? new Set<string>();
  const entries = Object.entries(options).filter(([k]) => k !== 'u:id');
  for (const [key] of entries) {
    if (!known.has(key)) {
      throw new Error(`:${name} has no option "${key}"`);
    }
  }
  if (entries.length === 0 && name !== 'currency' && name !== 'unit') {
    return {};
  }
  const given = Object.fromEntries(entries);
  try {
    const out = Object.hasOwn(NUMBERS, name) ? numberOptions(given) : dateOptions(name, given);
    check(name, out);
    return out;
  } catch (error) {
    throw new Error(`:${name}: ${(error as Error).message}`, { cause: error });
  }
}
