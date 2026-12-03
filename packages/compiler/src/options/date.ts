import { chosen, literal } from './literal.ts';
import type { Options } from './literal.ts';
import { FIELDS, SETTINGS } from './names.ts';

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

/** MF2's fields, length and precision, as `Intl`'s fields. */
function semanticFields(name: string, options: Options): Options {
  const { fields, dateFields, length, dateLength, precision, timePrecision, timeZoneStyle } =
    options;
  const out: Options = {};
  if (name !== 'time') {
    const size = length ?? dateLength;
    const isLong = size ? chosen('length', { value: size, allowed: LENGTHS }) : 'medium';
    const asked = fields ?? dateFields;
    const set = asked ? chosen('fields', { value: asked, allowed: DATE_FIELDS }) : 'year-month-day';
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
    const until = asked
      ? chosen('precision', { value: asked, allowed: new Set(PRECISIONS) })
      : 'minute';
    for (const field of PRECISIONS.slice(0, PRECISIONS.indexOf(until) + 1)) {
      out[field] = literal('numeric');
    }
    if (timeZoneStyle) {
      out['timeZoneName'] = timeZoneStyle;
    }
  }
  return out;
}

const STYLES = ['style', 'dateStyle', 'timeStyle'];

const SEMANTIC = ['fields', 'dateFields', 'precision', 'timePrecision', 'timeZoneStyle'];

export function dateOptions(name: string, options: Options): Options {
  const out = Object.fromEntries(
    Object.entries(options).filter(([k]) => SETTINGS.includes(k) || FIELDS.includes(k)),
  );
  if (SEMANTIC.some((k) => options[k])) {
    const style = STYLES.find((k) => options[k]);
    if (style) {
      throw new Error(`${style} cannot be combined with fields or a precision: use length`);
    }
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
