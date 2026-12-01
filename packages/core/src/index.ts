import { createRuntime } from './runtime.ts';
import type { MessageFunction, MessageRuntime, WrapRich } from './runtime.ts';

export {
  createRuntime,
  type MessageFunction,
  type MessageFunctionInput,
  type MessageRuntime,
  type RuntimeOptions,
  type SelectorValue,
  type WrapRich,
} from './runtime.ts';

/*
 * Augmented by generated code, one member per name, so several generated files add up instead of
 * clashing. Do not augment them by hand.
 */
// oxlint-disable-next-line typescript/no-empty-object-type -- the augmentation target
export interface LocaleRegistry {}
// oxlint-disable-next-line typescript/no-empty-object-type -- the augmentation target
export interface FunctionRegistry {}
// oxlint-disable-next-line typescript/no-empty-object-type -- the augmentation target
export interface MarkupRegistry {}

/** Every locale a generated catalog declares; `string` before any is registered. */
export type Locale = [keyof LocaleRegistry] extends [never]
  ? string
  : Extract<keyof LocaleRegistry, string>;
/** The config's `functions`: each needs an implementation in `createParla({ functions })`. */
export type FunctionName = Extract<keyof FunctionRegistry, string>;
/** The config's `markup`: each needs a renderer in `createParla({ markup })`. */
export type MarkupName = Extract<keyof MarkupRegistry, string>;

/** A message without params or markup, shared so a catalog of them builds one type. */
export type Text = () => string;

/** A compiled chunk: called once per locale with its runtime, it returns the namespace's accessor. */
export type MessageFactory = (rt: MessageRuntime) => unknown;
export interface MessageModule {
  default: MessageFactory;
}
export type Loader = () => Promise<MessageModule>;

/**
 * A namespace's messages. A generated kind with markup reads `this['node']`, so one namespace types
 * a React and a string instance differently.
 */
export interface NamespaceKind {
  readonly node: unknown;
  readonly messages: unknown;
}

declare const kind: unique symbol;

/**
 * Emitted by `parla build` as `namespaces/<name>.js`: importing it is what makes it loadable. `L`
 * defaults to the app's locales, so `Namespace` is one built for at least those.
 */
// Declared variance and no Readonly<Record> spare each program ~140 instantiations. `L` is not `in`:
// with no catalog, `Locale` is `string`, which any namespace's locales must still satisfy.
export interface Namespace<
  out Name extends string = string,
  out Kind extends NamespaceKind = NamespaceKind,
  L extends string = Locale,
> {
  readonly name: Name;
  /** One chunk loader per locale it was built for. */
  // oxlint-disable-next-line typescript/consistent-indexed-object-style -- Readonly<Record> costs ~50 more instantiations
  readonly load: { readonly [P in L]: Loader };
  /** Types only, never set. */
  readonly [kind]?: Kind;
}

type MessagesOf<NS, Node> = NS extends { readonly [kind]?: infer K extends NamespaceKind }
  ? (K & { readonly node: Node })['messages']
  : never;

/** What the runtime reads of a namespace, whatever locales the app declares. */
interface Loadable {
  readonly name: string;
  readonly load: Readonly<Record<string, Loader>>;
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

/** Emitted by `parla build` as `catalog.js`. */
export interface Catalog {
  readonly locales: ReadonlyArray<Locale>;
  readonly sourceLocale: Locale;
  /** Each locale's fallback chain, which `Intl` also follows where it lacks the locale's data. */
  readonly fallbacks?: Readonly<Partial<Record<string, ReadonlyArray<string>>>>;
  /** The locales where `Intl` writes 0 to 999 as JavaScript does, so formatting those skips it. */
  readonly plainDigits?: ReadonlyArray<string>;
}

/** Required, with every declared name, once the config declares any. */
type Declared<K extends string, Name extends string, V> = [Name] extends [never]
  ? Partial<Record<K, undefined>>
  : Record<K, Readonly<Record<Name, V>>>;

// `Node` is inferred from `wrapRich` alone, so a renderer returning another type is an error.
export type ParlaOptions<Node = string> = {
  catalog: Catalog;
  /** Initial locale. Defaults to the source locale. */
  locale?: Locale;
  /**
   * IANA zone for `:date`, `:time` and `:datetime` unless a message sets `timeZone`. Defaults to the
   * host's, which on a server is rarely the reader's.
   */
  timeZone?: string;
  /** Turns message parts with markup into one node. Set by framework adapters. */
  wrapRich?: WrapRich<Node>;
} & Declared<'functions', FunctionName, MessageFunction> &
  Declared<'markup', MarkupName, (children: NoInfer<Node>) => NoInfer<Node>> &
  Escape<Node>;

// Only text output needs it: React escapes text itself, so escaping first would show `&lt;`.
type Escape<Node> = [Node] extends [string]
  ? {
      /** Escapes each param's text, e.g. `escapeHtml` in HTML emails; translations stay as written. */
      escape?: (text: string) => string;
    }
  : { escape?: never };

const ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** For `createParla({ escape })` in HTML: the five characters i18next escapes too. */
export function escapeHtml(text: string): string {
  return text.replaceAll(/[&<>"']/g, (c) => ENTITIES[c] ?? c);
}

// Every param becomes text through `str` or `f`; translations and markup output never do.
const escaping = (rt: MessageRuntime, escape: (text: string) => string): MessageRuntime => ({
  ...rt,
  str: (value) => escape(rt.str(value)),
  f: (name, value, options) => escape(rt.f(name, value, options)),
  n: (value) => escape(rt.n(value)),
});

/**
 * Messages keyed by namespace name, `t.checkout.title()`: holding one proves its namespaces loaded.
 * `Node` is invariant because the kind hides it from TypeScript's variance check.
 */
export type Translations<NS extends Namespace, in out Node = string> = {
  readonly [N in NS as N['name']]: MessagesOf<N, Node>;
};

type IsUnion<T, Each = T> = T extends unknown ? ([Each] extends [T] ? false : true) : never;

/** The list's namespaces, without an element that may be one of several. */
type Certain<L extends ReadonlyArray<Namespace>> = {
  readonly [I in keyof L]: IsUnion<L[I]['name']> extends false ? L[I] : never;
}[number];

/**
 * The `t` a list loads: only what it is certain to hold. An array of unknown length, or an element
 * such as `flag ? a : b`, loads but adds nothing to it.
 */
export type Loaded<L extends ReadonlyArray<Namespace>, Node = string> = L extends unknown
  ? Translations<number extends L['length'] ? never : Certain<L>, Node>
  : never;

export interface Parla<Node = string> {
  readonly locale: Locale;
  readonly locales: ReadonlyArray<Locale>;
  /** Loads every namespace loaded so far for `locale`, then switches, so nothing suspends. */
  readonly switchLocale: (locale: Locale) => Promise<void>;
  /**
   * Loads the namespaces, for the current locale by default. The same list returns the same promise,
   * carrying `status` and `value` once settled, which React's `use()` reads without suspending. A
   * failure is returned for a second, then retried. Throws at once for a namespace missing a locale.
   *
   * An adapter whose framework may hold a switch back passes the locale on screen instead.
   */
  readonly load: <const L extends ReadonlyArray<Namespace>>(
    namespaces: L,
    locale?: Locale,
  ) => Promise<Loaded<L, Node>>;
  /**
   * `t`, if the namespaces are loaded for that locale; never downloads. Frameworks without
   * Suspense render from it, and `load` otherwise. The same list returns the same `t` as `load`.
   */
  readonly loaded: <const L extends ReadonlyArray<Namespace>>(
    namespaces: L,
    locale?: Locale,
  ) => Loaded<L, Node> | undefined;
  /** Called after each locale switch. */
  readonly subscribe: (listener: () => void) => () => void;
}

const RETRY_AFTER_MS = 1000;

/** What React's `use()` reads: `value` once fulfilled. */
type Settled = Promise<object> & { readonly value?: object };

interface Read {
  readonly list: ReadonlyArray<Loadable>;
  readonly locale: string;
  readonly promise: Settled;
}

/** The lists read so far, as a tree: one step per namespace. */
interface Reads {
  promise?: Settled;
  next?: Map<Loadable, Reads>;
}

function entry<K>(map: Map<K, Reads>, key: K): Reads {
  let node = map.get(key);
  if (!node) {
    node = {};
    map.set(key, node);
  }
  return node;
}

/** One locale's runtime, and the accessors built on it. */
interface Shared {
  readonly rt: MessageRuntime;
  /** Resolves to nothing: an accessor with a `then` message would be awaited as a promise. */
  readonly accessors: WeakMap<Loader, Promise<void>>;
  /** What `accessors` loaded, so an instance reads without waiting what another loaded. */
  readonly values: WeakMap<Loader, unknown>;
}

async function fetchAccessor(loader: Loader, { rt, accessors, values }: Shared): Promise<void> {
  try {
    const mod = await loader();
    values.set(loader, mod.default(rt));
  } catch (error) {
    // A loader may throw before the promise is cached: wait, then let the next call retry.
    await Promise.resolve();
    accessors.delete(loader);
    throw error;
  }
}

const RUNTIME_OPTIONS = ['wrapRich', 'functions', 'markup', 'timeZone', 'escape'] as const;
type SharedOptions = Readonly<Partial<Record<(typeof RUNTIME_OPTIONS)[number], unknown>>>;
interface Store {
  readonly of: SharedOptions;
  readonly perLocale: Map<string, Shared>;
}
const stores = new WeakMap<Catalog, ReadonlyArray<Store>>();
/** Options kept per catalog, last used first: enough for a server's time zones. */
const MAX_STORES = 8;

/** What instances with the same options share, as a server makes one per request. */
function sharedBy(catalog: Catalog, options: SharedOptions): Map<string, Shared> {
  const kept = stores.get(catalog) ?? [];
  const hit = kept.find(({ of }) => RUNTIME_OPTIONS.every((key) => of[key] === options[key]));
  const store = hit ?? { of: { ...options }, perLocale: new Map<string, Shared>() };
  if (store !== kept[0]) {
    stores.set(catalog, [store, ...kept.filter((s) => s !== store)].slice(0, MAX_STORES));
  }
  return store.perLocale;
}

const INSTANCE = Symbol.for('parlajs.core');
const marker = {};
const g = globalThis as { [INSTANCE]?: object };
if (g[INSTANCE] && g[INSTANCE] !== marker) {
  // oxlint-disable-next-line no-console -- two instances split locale state with no error
  console.warn(
    '[parla] Several copies of @parlajs/core are loaded. Make it a peerDependency so adapters share one instance.',
  );
}
g[INSTANCE] = marker;

/** Rich text is a `string` unless `wrapRich` says otherwise: every part is then text. */
export function createParla<Node = string>(options: ParlaOptions<Node>): Parla<Node> {
  const { wrapRich, timeZone, escape } = options;
  const { locales, sourceLocale, fallbacks = {}, plainDigits = [] } = options.catalog;
  const functions = options.functions as Readonly<Record<string, MessageFunction>> | undefined;
  const markup = options.markup as
    | Readonly<Record<string, (children: unknown) => unknown>>
    | undefined;
  // By object, not name: two packages may each own a `common`, and each `t` gets its own.
  const ids = new WeakMap<Loadable, number>();
  const registered = new Map<number, Loadable>();
  let current: Locale = options.locale ?? sourceLocale;
  const listeners = new Set<() => void>();
  const perLocale = sharedBy(options.catalog, options);
  const translations = new Map<string, Promise<object>>();
  const reads = new Map<string, Reads>();
  const loaded = new Set<number>();
  let switchToken = 0;

  const known = (locale: Locale): Locale => {
    if (!locales.includes(locale)) {
      throw new Error(`[parla] unknown locale "${locale}". Known: ${locales.join(', ')}`);
    }
    return locale;
  };
  known(current);

  // `adopt` checked every locale, and only adopted objects reach here.
  const loaderOf = (id: number, locale: string): Loader =>
    registered.get(id)?.load[locale] as Loader;
  const valueOf = (id: number, locale: string): unknown =>
    perLocale.get(locale)?.values.get(loaderOf(id, locale));

  const isLoaded = (id: number, locale: string): boolean =>
    perLocale.get(locale)?.values.has(loaderOf(id, locale)) === true;

  // oxlint-disable-next-line typescript/promise-function-async -- `async` would add microtasks
  const accessor = (id: number, locale: string): Promise<void> => {
    let shared = perLocale.get(locale);
    if (!shared) {
      const rt = createRuntime(locale, {
        wrapRich: wrapRich as WrapRich<unknown> | undefined,
        functions,
        markup,
        fallbacks: fallbacks[locale],
        timeZone,
        plainDigits: plainDigits.includes(locale),
      });
      shared = {
        rt: escape ? escaping(rt, escape) : rt,
        accessors: new WeakMap(),
        values: new WeakMap(),
      };
      perLocale.set(locale, shared);
    }
    const loader = loaderOf(id, locale);
    let promise = shared.accessors.get(loader);
    if (!promise) {
      promise = fetchAccessor(loader, shared);
      shared.accessors.set(loader, promise);
    }
    return promise;
  };

  const fetchTranslations = async (
    list: ReadonlyArray<readonly [name: string, id: number]>,
    locale: string,
    key: string,
  ): Promise<object> => {
    try {
      await Promise.all(list.map(async ([, id]) => accessor(id, locale)));
      const value = Object.fromEntries(list.map(([name, id]) => [name, valueOf(id, locale)]));
      void Object.assign(translations.get(key) as object, { status: 'fulfilled', value });
      return value;
    } catch (error) {
      void Object.assign(translations.get(key) as object, { status: 'rejected', reason: error });
      // Kept a while so React's retry render reads the error instead of loading again.
      setTimeout(() => {
        translations.delete(key);
      }, RETRY_AFTER_MS);
      throw error;
    }
  };

  const adopt = (ns: Loadable): number => {
    if (!isLoadable(ns)) {
      throw new TypeError(
        `[parla] load takes namespace objects, not ${describe(ns)}: import it from the generated namespaces/`,
      );
    }
    let id = ids.get(ns);
    if (id === undefined) {
      const missing = locales.filter((l) => !Object.hasOwn(ns.load, l));
      if (missing.length > 0) {
        throw new Error(
          `[parla] namespace "${ns.name}" was built for ${Object.keys(ns.load).join(', ') || 'no locale'}, not ${missing.join(', ')}`,
        );
      }
      id = registered.size;
      ids.set(ns, id);
      registered.set(id, ns);
    }
    return id;
  };

  /** `[name, id]` per namespace, sorted by name: one cache key for any order. */
  const resolve = (namespaces: ReadonlyArray<Loadable>): Array<[name: string, id: number]> => {
    const byName = new Map<string, number>();
    for (const ns of namespaces) {
      const id = adopt(ns);
      if ((byName.get(ns.name) ?? id) !== id) {
        throw new Error(
          `[parla] two namespaces named "${ns.name}" in one load: t holds one per name`,
        );
      }
      byName.set(ns.name, id);
    }
    // Not `toSorted`: Hermes (React Native) lacks it, and the spread is a copy already.
    return [...byName].sort(([a], [b]) => (a < b ? -1 : 1));
  };

  const load = (list: ReadonlyArray<[name: string, id: number]>, locale: Locale): Settled => {
    const key = `${locale}\u0000${list.map(([, id]) => id).join('\u0000')}`;
    let promise = translations.get(key);
    if (!promise) {
      for (const [, id] of list) {
        loaded.add(id);
      }
      if (list.every(([, id]) => isLoaded(id, locale))) {
        // Loaded already, e.g. by `switchLocale`: fulfilled from the start, so a switch never suspends.
        const value = Object.fromEntries(list.map(([name, id]) => [name, valueOf(id, locale)]));
        promise = Object.assign(Promise.resolve(value), { status: 'fulfilled', value });
      } else {
        promise = fetchTranslations(list, locale, key);
      }
      translations.set(key, promise);
    }
    return promise;
  };

  // Before the namespaces settle, `load` would download them; after, it builds `t` from what settled.
  const loadedOf = (
    list: ReadonlyArray<[name: string, id: number]>,
    locale: Locale,
  ): Settled | undefined =>
    list.every(([, id]) => loaded.has(id) && isLoaded(id, locale)) ? load(list, locale) : undefined;

  /** A list read before, without resolving it again: components pass the same one on every render. */
  const again = (list: ReadonlyArray<Loadable>, locale: Locale): Settled | undefined => {
    let node = reads.get(locale);
    for (const ns of list) {
      node = node?.next?.get(ns);
    }
    return node?.promise;
  };

  const remember = ({ list, locale, promise }: Read): void => {
    if (promise.value) {
      let node = entry(reads, locale);
      for (const ns of list) {
        node.next ??= new Map();
        node = entry(node.next, ns);
      }
      node.promise = promise;
    }
  };

  // Every namespace loaded so far that `locale` still lacks.
  const missingIn = (locale: Locale): Array<number> =>
    [...loaded].filter((id) => !isLoaded(id, locale));

  // Not a getter: V8 keeps an object that has one, and all it closes over, until a full collection.
  const parla: { -readonly [K in keyof Parla<Node>]: Parla<Node>[K] } = {
    locale: current,
    locales,
    load(list, locale = current) {
      let promise = again(list, locale);
      if (!promise) {
        promise = load(resolve(list), known(locale));
        remember({ list, locale, promise });
      }
      return promise as never;
    },
    loaded(list, locale = current) {
      let promise = again(list, locale);
      if (!promise) {
        promise = loadedOf(resolve(list), known(locale));
        if (promise) {
          remember({ list, locale, promise });
        }
      }
      return promise?.value as never;
    },
    async switchLocale(locale) {
      known(locale);
      switchToken += 1;
      const token = switchToken;
      // Listeners never run inside the caller's own render.
      await Promise.resolve();
      let missing = missingIn(locale);
      while (missing.length > 0) {
        // oxlint-disable-next-line no-await-in-loop -- a load meanwhile adds to what is missing
        await Promise.all(missing.map(async (id) => accessor(id, locale)));
        // In the same microtask as the switch: a load between the two would be missing after it.
        missing = missingIn(locale);
      }
      if (token !== switchToken || locale === current) {
        return;
      }
      current = locale;
      parla.locale = locale;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  return parla;
}

interface Subtags {
  readonly language: string;
  readonly script?: string | undefined;
  readonly region?: string | undefined;
}

/** Without `Intl.Locale` (Hermes), the tag's own subtags: `en-US` still matches `en`. */
function subtags(tag: string): Subtags | undefined {
  const [language = '', ...rest] = tag.toLowerCase().split('-');
  if (!/^[a-z]{2,8}$/.test(language)) {
    return undefined;
  }
  return {
    language,
    script: rest.find((s) => /^[a-z]{4}$/.test(s)),
    region: rest.find((s) => /^(?:[a-z]{2}|\d{3})$/.test(s)),
  };
}

/** `zh-TW` → `zh-Hant-TW`: the likely script and region, to compare tags that omit them. */
function maximize(tag: string): Subtags | undefined {
  // Android reports `it_IT`, which `Intl.Locale` rejects.
  const bcp47 = tag.replaceAll('_', '-');
  try {
    return typeof Intl.Locale === 'function' ? new Intl.Locale(bcp47).maximize() : subtags(bcp47);
  } catch {
    return undefined;
  }
}

/**
 * Picks the best supported locale from a preference list such as `navigator.languages` or, in
 * React Native, `getLocales().map((l) => l.languageTag)` from `expo-localization`.
 */
export function matchLocale<L extends string>(
  requested: ReadonlyArray<string>,
  supported: ReadonlyArray<L>,
  fallback: L,
): L {
  const candidates = supported.map((tag) => ({ tag, locale: maximize(tag) }));
  for (const req of requested) {
    const exact = supported.find((l) => l.toLowerCase() === req.toLowerCase());
    if (exact !== undefined) {
      return exact;
    }
    const want = maximize(req);
    if (!want) {
      continue;
    }
    // Same language; then the same script (zh-Hant ≠ zh-Hans) outranks the same region.
    let best: { tag: L; score: number } | undefined;
    for (const { tag, locale } of candidates) {
      if (locale?.language === want.language) {
        const score =
          (locale.script === want.script ? 2 : 0) + (locale.region === want.region ? 1 : 0);
        if (!best || score > best.score) {
          best = { tag, score };
        }
      }
    }
    if (best) {
      return best.tag;
    }
  }
  return fallback;
}

// The scripts in use today; `Intl.Locale` gives the one a tag omits.
const RTL_SCRIPT = /^(?:adlm|arab|aran|hebr|mand|nkoo|rohg|samr|syrc|thaa|yezi)$/i;
// Where nothing does: without `Intl.Locale` (Hermes), or a language its data lacks.
const RTL_LANGUAGE = /^(?:ar|ckb|dv|fa|he|iw|ks|nqo|ps|sd|syr|ug|ur|yi)$/;

/** For `<html dir>`. By script, as Firefox lacks `getTextInfo` and a server and client must agree. */
export function direction(locale: string): 'ltr' | 'rtl' {
  const { language = '', script } = maximize(locale) ?? {};
  return (script === undefined ? RTL_LANGUAGE.test(language) : RTL_SCRIPT.test(script))
    ? 'rtl'
    : 'ltr';
}

/** RFC 9110's qvalue; spaces around `=` are tolerated. */
const QVALUE = /^q\s*=\s*(?<q>0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/i;

/** A client writes the header, and `matchLocale` costs time per tag. */
const MAX_TAGS = 32;

/**
 * The tags of an `Accept-Language` header, most wanted first, for `matchLocale`. Drops `*`, `q=0`
 * and invalid weights such as `q=1.5`, and all but the first 32; equal weights keep the header's order.
 */
export function parseAcceptLanguage(header: string | null | undefined): Array<string> {
  const weighted: Array<{ tag: string; q: number }> = [];
  for (const part of (header ?? '').split(',')) {
    const [tag = '', ...params] = part.split(';').map((s) => s.trim());
    const quality = params.find((param) => /^q(?:\s|=|$)/i.test(param));
    const weight = quality === undefined ? 1 : Number(QVALUE.exec(quality)?.groups?.['q'] ?? 0);
    if (tag !== '' && tag !== '*' && weight > 0) {
      weighted.push({ tag, q: weight });
    }
  }
  return weighted
    .sort((a, b) => b.q - a.q)
    .slice(0, MAX_TAGS)
    .map(({ tag }) => tag);
}
