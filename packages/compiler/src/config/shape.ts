import { ConfigError } from './config.ts';
import type { ParlaConfig } from './config.ts';

type Check = (value: unknown) => boolean;

const isString: Check = (value) => typeof value === 'string';
const isBoolean: Check = (value) => typeof value === 'boolean';
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const arrayOf =
  (item: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every((v) => item(v));
const recordOf =
  (item: Check): Check =>
  (value) =>
    isObject(value) && Object.values(value).every((v) => item(v));

const KINDS = new Set(['string', 'number', 'date', 'list']);

/** Each key of a config, what it must be, and how to say so. */
const CONFIG: Record<string, readonly [Check, string]> = {
  locales: [arrayOf(isString), 'an array of locale tags'],
  sourceLocale: [isString, 'a locale tag'],
  fallbacks: [recordOf(arrayOf(isString)), 'an object of locale arrays'],
  outDir: [isString, 'a path'],
  namespaces: [isObject, 'an object of { format, path }'],
  functions: [
    recordOf((kind) => KINDS.has(kind as string)),
    `an object of ${[...KINDS].map((k) => `'${k}'`).join(', ')}`,
  ],
  markup: [arrayOf(isString), 'an array of tag names'],
  formats: [recordOf((f) => isObject(f) && typeof f['parse'] === 'function'), 'imported formats'],
  runtime: [isString, 'a package name'],
  usage: [isObject, 'an object of { include, exclude, callees, prune }'],
};

const USAGE: Record<string, readonly [Check, string]> = {
  include: [arrayOf(isString), 'an array of globs'],
  exclude: [arrayOf(isString), 'an array of globs'],
  callees: [arrayOf(isString), 'an array of hook names'],
  prune: [isBoolean, 'a boolean'],
};

const NAMESPACE: Record<string, readonly [Check, string]> = {
  format: [isString, 'a key of formats'],
  path: [isString, 'a path with {locale}'],
};

// Indexes stay in range, so the casts drop only `noUncheckedIndexedAccess`'s `undefined`.
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i += 1) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j += 1) {
      const swap = (row[j] as number) + (a[i] === b[j] ? 0 : 1);
      next.push(Math.min((row[j + 1] as number) + 1, (next[j] as number) + 1, swap));
    }
    row = next;
  }
  return row[b.length] as number;
}

/** The known key a misspelling is closest to, or the list of them. */
function hint(key: string, known: ReadonlyArray<string>): string {
  const [nearest = ''] = known.toSorted(
    (a, b) =>
      distance(key.toLowerCase(), a.toLowerCase()) - distance(key.toLowerCase(), b.toLowerCase()),
  );
  return distance(key.toLowerCase(), nearest.toLowerCase()) <= 3
    ? `did you mean "${nearest}"?`
    : `known: ${known.join(', ')}`;
}

function checkKeys(
  object: Record<string, unknown>,
  { shape, where }: { shape: Record<string, readonly [Check, string]>; where: string },
): void {
  for (const [key, value] of Object.entries(object)) {
    const entry = shape[key];
    if (!entry) {
      throw new ConfigError(`${where}"${key}" is no option: ${hint(key, Object.keys(shape))}`);
    }
    if (value !== undefined && !entry[0](value)) {
      throw new ConfigError(`${where}"${key}" must be ${entry[1]}`);
    }
  }
}

/** Node strips a config's types unchecked: a misspelled key would fall back to its default. */
export function checkShape(config: Record<string, unknown>): ParlaConfig {
  checkKeys(config, { shape: CONFIG, where: '' });
  const { usage } = config;
  if (isObject(usage)) {
    checkKeys(usage, { shape: USAGE, where: 'usage: ' });
    if (usage['include'] === undefined) {
      throw new ConfigError('usage: "include" is missing');
    }
  }
  for (const [name, ns] of Object.entries((config['namespaces'] as object | undefined) ?? {})) {
    const where = `Namespace "${name}": `;
    if (!isObject(ns)) {
      throw new ConfigError(`${where}must be { format, path }`);
    }
    checkKeys(ns, { shape: NAMESPACE, where });
    const missing = Object.keys(NAMESPACE).find((k) => ns[k] === undefined);
    if (missing !== undefined) {
      throw new ConfigError(`${where}"${missing}" is missing`);
    }
  }
  return config;
}
