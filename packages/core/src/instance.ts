import type { Catalog, FunctionName, Locale, MarkupName } from './catalog.ts';
import type { Loaded, Namespace } from './namespace.ts';
import type { MessageFunction, WrapRich } from './runtime.ts';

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
