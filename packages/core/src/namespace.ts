import type { Locale } from './catalog.ts';
import type { MessageRuntime } from './runtime.ts';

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
