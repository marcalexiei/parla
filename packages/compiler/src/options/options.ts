import type { Model } from 'messageformat';

import { dateOptions } from './date.ts';
import type { Options } from './literal.ts';
import { DATES, NUMBERS } from './names.ts';
import { numberOptions } from './number.ts';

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
