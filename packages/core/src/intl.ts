import { parlaMessage } from './message.ts';

export type IntlName = 'NumberFormat' | 'DateTimeFormat' | 'PluralRules';

/** Hermes (React Native) lacks `PluralRules`: name the polyfill, not "not a constructor". */
function intl<K extends IntlName>(name: K): (typeof Intl)[K] {
  const ctor = typeof Intl === 'undefined' ? undefined : Intl[name];
  if (typeof ctor !== 'function') {
    const pkg = `@formatjs/intl-${name.toLowerCase()}`;
    throw new Error(
      parlaMessage(`Intl.${name} is missing: import a polyfill such as ${pkg} first`),
    );
  }
  return ctor;
}

export type Select = (n: number) => string;
type Formatter = Intl.NumberFormat | Intl.DateTimeFormat | Select;

/** Formatters kept per constructor. A catalog's constant options need far fewer. */
const CACHE_SIZE = 256;

/** The longest key kept, as options bound to params may hold text of any length. */
const MAX_KEY = 1024;

// Shared by every runtime, as a server's instance per request would build its own; by constructor,
// so a polyfill installed later gets its own.
const formats = new WeakMap<object, Map<string, Formatter>>();

/** The formatter `make` builds for `key`, shared by every runtime. */
export function cached<K extends IntlName, T extends Formatter>(
  name: K,
  { key, make }: { readonly key: string; readonly make: (ctor: (typeof Intl)[K]) => T },
): T {
  const ctor = intl(name);
  if (key.length > MAX_KEY) {
    return make(ctor);
  }
  let cache = formats.get(ctor);
  if (!cache) {
    cache = new Map();
    formats.set(ctor, cache);
  }
  let hit = cache.get(key) as T | undefined;
  if (!hit) {
    // Options bound to params (`minimumFractionDigits=$d`) make new keys: drop the oldest.
    const [oldest] = cache.keys();
    if (cache.size >= CACHE_SIZE && oldest !== undefined) {
      cache.delete(oldest);
    }
    cache.set(key, (hit = make(ctor)));
  }
  return hit;
}

// The first `NumberFormat` of a page costs ~8 ms, and each call 10 times this.
export const isSmall = (value: unknown): value is number =>
  // `1 / value` tells -0, which `Intl` writes as "-0".
  typeof value === 'number' && value < 1000 && value % 1 === 0 && 1 / value > 0;

// `select` costs 20 times a lookup, and the categories of 0 to 999 are few enough to keep.
export function selecting(rules: Intl.PluralRules): Select {
  const small: Array<string> = [];
  return (n) => (isSmall(n) ? (small[n] ??= rules.select(n)) : rules.select(n));
}
