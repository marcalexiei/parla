import type { Locale } from './catalog.ts';
import { parlaMessage } from './message.ts';
import type { Loader } from './namespace.ts';

/** What the runtime reads of a namespace, whatever locales the app declares. */
export interface Loadable {
  readonly name: string;
  readonly load: Readonly<Record<string, Loader>>;
}

export interface NamespaceIds {
  /** `[name, id]` per namespace, sorted by name: one cache key for any order. */
  readonly resolve: (namespaces: ReadonlyArray<Loadable>) => Array<[name: string, id: number]>;
  readonly loaderOf: (id: number, locale: string) => Loader;
}

// A missed lookup such as `{ checkout }[name]` passes `undefined`, which must fail before it is read.
const isLoadable = (value: unknown): value is Loadable => {
  const ns = value as { name?: unknown; load?: unknown } | null;
  return (
    typeof ns === 'object' &&
    ns !== null &&
    typeof ns.name === 'string' &&
    typeof ns.load === 'object' &&
    ns.load !== null
  );
};

const describe = (value: unknown): string => {
  if (typeof value === 'object' && value !== null) {
    return 'an object without name and load';
  }
  return typeof value === 'string' ? JSON.stringify(value) : String(value);
};

/** An instance's namespaces, each checked once for every locale. */
export function namespaceIds(locales: ReadonlyArray<Locale>): NamespaceIds {
  // By object, not name: two packages may each own a `common`, and each `t` gets its own.
  const ids = new WeakMap<Loadable, number>();
  const registered = new Map<number, Loadable>();

  const adopt = (ns: Loadable): number => {
    if (!isLoadable(ns)) {
      throw new TypeError(
        parlaMessage(
          `load takes namespace objects, not ${describe(ns)}: import it from the generated namespaces/`,
        ),
      );
    }
    let id = ids.get(ns);
    if (id === undefined) {
      const missing = locales.filter((l) => !Object.hasOwn(ns.load, l));
      if (missing.length > 0) {
        throw new Error(
          parlaMessage(
            `namespace "${ns.name}" was built for ${Object.keys(ns.load).join(', ') || 'no locale'}, not ${missing.join(', ')}`,
          ),
        );
      }
      id = registered.size;
      ids.set(ns, id);
      registered.set(id, ns);
    }
    return id;
  };

  return {
    resolve(namespaces): Array<[name: string, id: number]> {
      const byName = new Map<string, number>();
      for (const ns of namespaces) {
        const id = adopt(ns);
        if ((byName.get(ns.name) ?? id) !== id) {
          throw new Error(
            parlaMessage(`two namespaces named "${ns.name}" in one load: t holds one per name`),
          );
        }
        byName.set(ns.name, id);
      }
      // Not `toSorted`: Hermes (React Native) lacks it, and the spread is a copy already.
      return [...byName].sort(([a], [b]) => (a < b ? -1 : 1));
    },
    // `adopt` checked every locale, and only adopted objects reach here.
    loaderOf: (id, locale) => registered.get(id)?.load[locale] as Loader,
  };
}
