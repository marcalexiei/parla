import type { Catalog } from './catalog.ts';
import { escaping } from './escape.ts';
import type { Loader } from './namespace.ts';
import { createRuntime } from './runtime.ts';
import type { MessageFunction, MessageRuntime, WrapRich } from './runtime.ts';

/** One locale's runtime, and the accessors built on it. */
export interface Shared {
  readonly rt: MessageRuntime;
  /** Resolves to nothing: an accessor with a `then` message would be awaited as a promise. */
  readonly accessors: WeakMap<Loader, Promise<void>>;
  /** What `accessors` loaded, so an instance reads without waiting what another loaded. */
  readonly values: WeakMap<Loader, unknown>;
}

const RUNTIME_OPTIONS = ['wrapRich', 'functions', 'markup', 'timeZone', 'escape'] as const;

/** The options a runtime is built from, so instances with the same ones share it. */
export type SharedOptions = { readonly catalog: Catalog } & Readonly<
  Partial<Record<(typeof RUNTIME_OPTIONS)[number], unknown>>
>;

interface Store {
  readonly of: SharedOptions;
  readonly perLocale: Map<string, Shared>;
}
const stores = new WeakMap<Catalog, ReadonlyArray<Store>>();
/** Options kept per catalog, last used first: enough for a server's time zones. */
const MAX_STORES = 8;

/** What instances with the same options share, as a server makes one per request. */
export function sharedBy(options: SharedOptions): Map<string, Shared> {
  const kept = stores.get(options.catalog) ?? [];
  const hit = kept.find(({ of }) => RUNTIME_OPTIONS.every((key) => of[key] === options[key]));
  const store = hit ?? { of: { ...options }, perLocale: new Map<string, Shared>() };
  if (store !== kept[0]) {
    stores.set(options.catalog, [store, ...kept.filter((s) => s !== store)].slice(0, MAX_STORES));
  }
  return store.perLocale;
}

/** A locale's runtime, built on its first load. */
export function sharedIn(locale: string, options: SharedOptions): Shared {
  const { fallbacks = {}, plainDigits = [] } = options.catalog;
  const escape = options.escape as ((text: string) => string) | undefined;
  const rt = createRuntime(locale, {
    wrapRich: options.wrapRich as WrapRich<unknown> | undefined,
    functions: options.functions as Readonly<Record<string, MessageFunction>> | undefined,
    markup: options.markup as Readonly<Record<string, (children: unknown) => unknown>> | undefined,
    fallbacks: fallbacks[locale],
    timeZone: options.timeZone as string | undefined,
    plainDigits: plainDigits.includes(locale),
  });
  return {
    rt: escape ? escaping(rt, escape) : rt,
    accessors: new WeakMap(),
    values: new WeakMap(),
  };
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

/** The loader's accessor, fetched once per locale for every instance sharing it. */
// oxlint-disable-next-line typescript/promise-function-async -- `async` would add microtasks
export function accessorIn(shared: Shared, loader: Loader): Promise<void> {
  let promise = shared.accessors.get(loader);
  if (!promise) {
    promise = fetchAccessor(loader, shared);
    shared.accessors.set(loader, promise);
  }
  return promise;
}
