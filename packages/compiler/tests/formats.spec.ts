import { icu } from '@parlajs/format-icu';
import { mf2 } from '@parlajs/format-mf2';
import { IntlMessageFormat } from 'intl-messageformat';
import { MessageFormat } from 'messageformat';
import { DraftFunctions } from 'messageformat/functions';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { createRuntime } from '../../core/src/runtime.ts';
import { compileMessage } from '../src/compile/compile.ts';
import { ModuleScope } from '../src/compile/scope.ts';

const run = (
  { parse }: typeof icu,
  { source, params, locale = 'en' }: { source: string; params: object; locale?: string },
): unknown => {
  const scope = new ModuleScope();
  const { body } = compileMessage(parse(source), { scope });
  // oxlint-disable-next-line no-new-func, typescript/no-implied-eval -- evaluates the generated chunk code
  const fn = new Function(
    'p',
    '$',
    `${scope.consts.join('\n')}\n${body.startsWith('{') ? body : `return ${body}`}`,
  ) as (p: object, rt: unknown) => unknown;
  return fn(params, createRuntime(locale, { timeZone: 'UTC' }));
};

const d = new Date(Date.UTC(2026, 10, 29, 13, 5, 9));

const formatJs = (source: string, params: Record<string, unknown>, locale = 'en'): unknown =>
  new IntlMessageFormat(source, locale).format(params);

const messageFormat = (source: string, params: Record<string, unknown>, locale = 'en'): unknown =>
  new MessageFormat(locale, source, {
    bidiIsolation: 'none',
    functions: DraftFunctions,
  }).format(params, (error) => {
    throw error;
  });

/** The references format in the machine's zone. */
function inUtc(): void {
  vi.stubEnv('TZ', 'UTC');
  onTestFinished(() => {
    vi.unstubAllEnvs();
  });
}

const dated = (source: string): unknown => run(mf2, { source, params: { d } });

const times = (count: number, part: (n: number) => string): string =>
  Array.from({ length: count }, (_, n) => part(n)).join('');

describe('ICU, against intl-messageformat', () => {
  it.each([
    '{d, date, medium}',
    '{d, date, long}',
    '{d, date, full}',
    '{d, date, ::MMMM}',
    '{d, date, ::yyyyMMdd}',
    '{d, date, ::yMMMd}',
    '{d, date, ::EEEEdMMMMy}',
    '{d, date, ::EEE, MMM d}',
    '{d, date, ::yyMMMMM}',
    '{d, date, ::hhmm}',
    '{d, time}',
    '{d, time, short}',
    '{d, time, medium}',
    '{d, time, long}',
    '{d, time, ::Hms}',
    '{d, time, ::HHmm}',
    '{d, time, ::hmma}',
    '{d, time, ::hmz}',
    '{d, time, ::yMMMdHmzzzz}',
  ])('formats %s', (source) => {
    inUtc();
    for (const locale of ['en', 'en-GB']) {
      expect(run(icu, { source, params: { d }, locale })).toBe(formatJs(source, { d }, locale));
    }
  });

  it.each([
    '{n, number}',
    '{n, number, integer}',
    '{n, number, percent}',
    '{n, number, ::percent}',
    '{n, number, ::percent .00}',
    '{n, number, ::group-off}',
    '{n, number, ::,_}',
    '{n, number, ::scale/100}',
    '{n, number, ::scale/0.01 .00}',
    '{n, number, ::currency/EUR}',
    '{n, number, ::currency/JPY}',
    '{n, number, ::currency/EUR unit-width-full-name}',
    '{n, number, ::currency/CAD unit-width-narrow}',
    '{n, number, ::currency/EUR sign-accounting}',
    '{n, number, ::unit/kilometer}',
    '{n, number, ::unit/mile-per-hour unit-width-full-name}',
    '{n, number, ::measure-unit/length-meter}',
    '{n, number, ::compact-short}',
    '{n, number, ::compact-long}',
    '{n, number, ::K currency/USD}',
    '{n, number, ::scientific}',
    '{n, number, ::engineering}',
    '{n, number, ::.00}',
    '{n, number, ::.0#}',
    '{n, number, ::.##}',
    '{n, number, ::.00*}',
    '{n, number, ::@@@}',
    '{n, number, ::@##}',
    '{n, number, ::precision-integer}',
    '{n, number, ::precision-integer rounding-mode-floor}',
    '{n, number, ::sign-always}',
    '{n, number, ::+?}',
    '{n, number, ::sign-never}',
    '{n, number, ::integer-width/*000}',
  ])('formats %s', (source) => {
    for (const n of [0, 1, 0.256, 1234.5, -1_234_567.891]) {
      expect(run(icu, { source, params: { n } })).toBe(formatJs(source, { n }));
    }
  });

  it.each([
    '{n, plural, offset:1 =0 {none} =1 {{n}} one {{n} and # more} other {{n} and # more}}',
    '{n, plural, one {{n, number, ::.0} item} other {{n, number, ::.0} items}}',
    '{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}',
  ])('selects by %s', (source) => {
    for (const n of [0, 1, 2, 3, 11, 21]) {
      expect(run(icu, { source, params: { n } })).toBe(formatJs(source, { n }));
    }
  });

  it.each(["'{a}' {n}", "'{'", "It''s '{''}' }", "'{{' {n}", 'a } b', "l'{n}'o'"])(
    '%s quotes as FormatJS does',
    (source) => {
      expect(run(icu, { source, params: { n: 5 } })).toBe(formatJs(source, { n: 5 }));
    },
  );

  // FormatJS differs from ICU on these.
  it('follows ICU where FormatJS does not', () => {
    for (const source of ['{n, number, ::percent scale/100}', '{n, number, ::%x100}']) {
      expect(run(icu, { source, params: { n: 0.25 } })).toBe('25%');
    }
    const short = '{n, number, ::currency/EUR unit-width-short}';
    expect(run(icu, { source: short, params: { n: 5 } })).toBe('€5.00');
    const date = (style: string): unknown => run(icu, { source: `{d, ${style}}`, params: { d } });
    expect(date('date')).toBe('Nov 29, 2026');
    expect(run(icu, { source: '{d, date, short}', params: { d }, locale: 'en-GB' })).toBe(
      '29/11/2026',
    );
    expect(date('time, full')).toBe('1:05:09 PM Coordinated Universal Time');
    expect(date('time, ::jmmO')).toBe('1:05 PM GMT+0');
    expect(run(icu, { source: '{n, number, #,##0.0}', params: { n: 1234.56 } })).toBe('1,234.6');
  });

  it.each([
    ['{n, number, ::percent scale/10}', 'scale/10'],
    ['{n, number, ::permille}', 'permille'],
    ['{n, number, ::precision-increment/0.05}', 'precision-increment'],
    ['{n, number, ::sparkle}', 'sparkle'],
    ['{n, number, currency}', 'is not supported'],
    ['{n, number, ¤0.00}', 'it names no currency'],
    ['{n, number, 0.0.0}', 'more than one decimal separator'],
    ['{n, number, *x0}', 'padding'],
    ['{d, date, yyyy-MM-dd}', 'use short, medium, long, full or a skeleton'],
    ['{d, date, ::QQQ}', '"QQQ"'],
    ['{d, date, ::yMMMMMM}', '"MMMMMM"'],
    ['{d, time, ::hH}', '"H"'],
    ['{n, duration}', 'duration'],
    ['{n, spellout}', 'spellout'],
    ['{n, ago, short}', '"ago" takes no style'],
    ['Hello {{name}}', 'ICU "{" opens no argument: write {name}'],
    ['{{n, number}}', '"{" opens no argument'],
    ['Use {}', '"{" opens no argument'],
    ["It''s {", '"{" opens no argument'],
    ["'{a}' {", '"{" opens no argument'],
    ['{n, plural, other {<b>{</b>}}', '"{" opens no argument'],
    ['{n, plural, one {#}}', 'plural of "n" has no "other"'],
    ['{n, plural, other {{g, select, a {A}}}}', 'select of "g" has no "other"'],
  ])('rejects %s', (source, message) => {
    expect(() => icu.parse(source)).toThrow(message);
  });

  it.each([
    ['{n, plural, one {#} other {#}', 'ICU Unexpected message end at line 1 col 30 of the message'],
    ['Hi\n{a b}', 'ICU invalid syntax at line 2 col 4 of the message'],
  ])('explains invalid syntax in one line: %j', (source, message) => {
    expect(() => icu.parse(source)).toThrow(new Error(message));
  });

  const ARABIC = 'zero {a} one {b} two {c} few {d} many {e} other {f}';

  it.each([
    ['beside each other', times(14, (n) => `{n${n}, plural, one {a} other {b}}`)],
    [
      'in each other',
      `${times(14, (n) => `{n${n}, plural, one {a} other {`)}b${times(14, () => '}}')}`,
    ],
    ['of selects', times(5, (n) => `{n${n}, select, ${times(7, (k) => `k${k} {a} `)}other {b}}`)],
  ])('rejects over 10,000 variants of selectors %s', (_, source) => {
    expect(() => icu.parse(source)).toThrow('over 10000 variants: split the message');
  });

  it.each([
    [7776, times(5, (n) => `{n${n}, plural, ${ARABIC}}`)],
    [6, times(40, () => `{n, plural, ${ARABIC}}`)],
    [300, `{n, select, ${times(299, (k) => `k${k} {a} `)}other {b}}`],
  ])('takes %i variants', (variants, source) => {
    expect(icu.parse(source)).toMatchObject({ variants: { length: variants } });
  });
});

describe('MF2, against messageformat', () => {
  it.each([
    ['Hello {$name', 'MF2 "}" is missing, at 12: "…llo {$name"'],
    ['{{unclosed', 'MF2 "}}" is missing, at 10: "{{unclosed"'],
    [
      'Pick {$x :number one=1 one=2} now, please',
      'MF2 an option is given twice: keep one, at 23: "…ber one=1 one=2} now…"',
    ],
    [
      '.input {$n :number}\n.match $n\none {{one}}',
      'MF2 .match needs a variant of "*" keys only: add * {{…}}',
    ],
    [
      '.local $x = {$y}\n.match $x\n* {{a}}',
      'MF2 .match reads a variable with no function: declare it with .input {$n :number} or :string',
    ],
  ])('explains an MF2 error in a sentence: %j', (source, message) => {
    expect(() => mf2.parse(source)).toThrow(new Error(message));
  });

  it.each([
    '{$n :number}',
    '{$n :number minimumFractionDigits=1}',
    '{$n :number useGrouping=never}',
    '{$n :number signDisplay=always}',
    '{$n :number maximumSignificantDigits=2}',
    '{$n :integer}',
    '{$n :percent}',
    '{$n :percent maximumFractionDigits=1}',
    '{$n :currency currency=USD}',
    '{$n :currency currency=USD fractionDigits=0}',
    '{$n :currency currency=USD fractionDigits=auto}',
    '{$n :currency currency=USD currencyDisplay=code useGrouping=never}',
    '{$n :unit unit=kilometer unitDisplay=long}',
    '.input {$n :number minimumFractionDigits=2} {{{$n} {$n :percent}}}',
    '.input {$n :number minimumFractionDigits=2} {{{$n :integer}}}',
  ])('formats %s', (source) => {
    for (const n of [0, 1, 0.256, 1234.5]) {
      expect(run(mf2, { source, params: { n } })).toBe(messageFormat(source, { n }));
    }
  });

  it.each([
    '{$d :date}',
    '{$d :date length=long}',
    '{$d :date fields=month-day}',
    '{$d :date fields=month-day length=long}',
    '{$d :date fields=year-month-day-weekday length=short}',
    '{$d :date fields=weekday length=long}',
    '{$d :time}',
    '{$d :time precision=hour}',
    '{$d :time precision=second}',
    '{$d :time hour12=false}',
    '{$d :time timeZoneStyle=short}',
    '{$d :datetime dateFields=month-day timePrecision=second}',
    '{$d :datetime timePrecision=hour}',
    '{$d :datetime dateFields=year-month-day dateLength=long timeZoneStyle=long}',
    '{$d :datetime timeZone=UTC}',
    '.input {$d :datetime hour12=false dateLength=long timePrecision=second} {{{$d} {$d :time}}}',
  ])('formats %s', (source) => {
    inUtc();
    expect(run(mf2, { source, params: { d } })).toBe(messageFormat(source, { d }));
  });

  it.each([
    '.input {$n :number minimumFractionDigits=1} .match $n one {{{$n} item}} * {{{$n} items}}',
    '.input {$n :integer} .match $n 1 {{exactly {$n}}} one {{one {$n}}} * {{{$n} items}}',
    '.input {$n :integer} .input {$g :string} .match $n $g 1 a {{A}} one * {{B}} * * {{C}}',
    '.input {$n :percent} .match $n 100 {{all}} one {{one}} * {{{$n}}}',
    '.input {$n :number select=exact} .match $n 1 {{one}} * {{other}}',
    '.local $m = {$n :offset subtract=1} .match $m 0 {{only {$n}}} one {{{$m} more}} * {{{$m} more}}',
    '.local $m = {$n :offset add=2} .match $m one {{{$m}}} * {{{$m} items}}',
  ])('selects by %s', (source) => {
    for (const n of [0, 1, 1.2, 0.01, 2, 5]) {
      const params = { n, g: 'a' };
      expect(run(mf2, { source, params })).toBe(messageFormat(source, params));
    }
  });

  it('selects a percentage by the number it writes', () => {
    const source = '.input {$n :percent} .match $n 29 {{exact}} * {{{$n}}}';
    expect(run(mf2, { source, params: { n: 0.29 } })).toBe('exact');
  });

  it('keeps :date styles, and hour12 on a styled time', () => {
    expect(dated('{$d :date style=full}')).toBe('Sunday, November 29, 2026');
    expect(dated('{$d :time style=medium hour12=false}')).toBe('13:05:09');
    expect(dated('{$d :datetime dateStyle=short timeStyle=medium}')).toBe('11/29/26, 1:05:09 PM');
    expect(dated('{$d :datetime style=long}')).toBe('November 29, 2026 at 1:05 PM');
    expect(dated('.input {$d :date style=full} {{{$d :date timeZone=UTC}}}')).toBe(
      'Sunday, November 29, 2026',
    );
    expect(dated('{$d :date weekday=long}')).toBe('Sunday');
    expect(dated('{$d :date timeZone=|Asia/Tokyo|}')).toBe('Nov 29, 2026');
  });

  it.each([
    ['{$n :number sparkle=1}', ':number has no option "sparkle"'],
    ['{$n :number minimumFractionDigits=999}', ':number: minimumFractionDigits'],
    ['{$n :number select=few}', 'select must be one of'],
    ['{$n :currency}', ':currency: Currency code is required'],
    ['{$n :unit unit=parsec}', ':unit: Invalid unit'],
    ['{$n :integer maximumFractionDigits=1}', ':integer has no option'],
    ['{$n :offset}', ':offset needs one literal integer'],
    ['{$n :offset add=1 subtract=1}', ':offset needs one literal integer'],
    ['{$n :offset add=$x}', ':offset needs one literal integer'],
    ['{$n :offset add=|1.5|}', ':offset needs one literal integer'],
    ['{$d :date fields=year}', 'fields must be one of'],
    ['{$d :date fields=$f}', 'fields must be a literal'],
    ['{$d :date fields=weekday length=full}', 'length must be one of'],
    ['{$d :time precision=day}', 'precision must be one of'],
    ['{$d :date fields=weekday style=full}', 'style cannot be combined'],
    ['{$d :datetime dateFields=month-day dateStyle=full}', 'dateStyle cannot be combined'],
    ['{$d :datetime timePrecision=second timeStyle=short}', 'timeStyle cannot be combined'],
    ['{$d :date style=huge}', ':date: '],
    ['{$d :date style=long year=numeric}', ':date: '],
    ['{$d :datetime timeZone=Nowhere}', ':datetime: '],
    ['{$s :string upper=true}', ':string has no option "upper"'],
    [
      '.input {$n :currency currency=EUR} .match $n one {{a}} * {{b}}',
      ':currency cannot be used as a selector',
    ],
  ])('rejects %s', (source, message) => {
    expect(() => compileMessage(mf2.parse(source))).toThrow(message);
  });

  it('checks only options known at build time', () => {
    const source = '{$n :currency currency=$c fractionDigits=$f} {$n :number u:id=x}';
    expect(run(mf2, { source, params: { n: 5, c: 'EUR', f: 1 } })).toBe('€5.0 5');
  });
});
