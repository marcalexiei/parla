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

export const SETTINGS = ['calendar', 'numberingSystem', 'timeZone', 'hour12', 'hourCycle'];

export const FIELDS = [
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

export const NUMBERS: Readonly<Record<string, ReadonlySet<string>>> = {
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

export const DATES: Readonly<Record<string, ReadonlySet<string>>> = {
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
