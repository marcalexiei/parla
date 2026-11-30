import { createParla as createCoreParla } from '@parlajs/core';
import type {
  Loaded as CoreLoaded,
  Locale,
  Namespace,
  Parla as CoreParla,
  ParlaOptions as CoreParlaOptions,
  Translations as CoreTranslations,
  WrapRich as CoreWrapRich,
} from '@parlajs/core';
import { getContext, setContext } from 'svelte';
import type { Component, Snippet } from 'svelte';
import { createSubscriber } from 'svelte/reactivity';

import RichComponent from './Rich.svelte';
import { Source } from './source.svelte.ts';

// Named rather than `export *`, which would clash with this module's own exports.
export {
  createRuntime,
  direction,
  matchLocale,
  parseAcceptLanguage,
  type Catalog,
  type FunctionName,
  type FunctionRegistry,
  type Loader,
  type Locale,
  type LocaleRegistry,
  type MarkupName,
  type MarkupRegistry,
  type MessageFactory,
  type MessageFunction,
  type MessageFunctionInput,
  type MessageModule,
  type MessageRuntime,
  type RuntimeOptions,
  type Namespace,
  type NamespaceKind,
  type SelectorValue,
  type Text,
} from '@parlajs/core';

/** Svelte has no element values: rich text is data, which the `Rich` component renders. */
// oxlint-disable-next-line no-redeclare -- a type and a value share the name
export type Rich =
  | string
  | ReadonlyArray<Rich>
  | { readonly snippet: Snippet<[Rich]>; readonly children: Rich };

/** Renders rich text: `<Rich value={t.checkout.terms({ … })} />`. */
// Typed here, as a `.svelte` import has no types under `nodenext`.
export const Rich: Component<{ readonly value: Rich }> = RichComponent;

/* Core's types with rich text as `Rich`. */
export type Parla = CoreParla<Rich>;
export type ParlaOptions = CoreParlaOptions<Rich>;
export type Translations<NS extends Namespace> = CoreTranslations<NS, Rich>;
export type Loaded<L extends ReadonlyArray<Namespace>> = CoreLoaded<L, Rich>;
export type WrapRich = CoreWrapRich<Rich>;

/** `createParla` from `@parlajs/core`, with rich text as `Rich`. */
// No `wrapRich`: core's array of parts is a `Rich` already.
export const createParla: (options: ParlaOptions) => Parla = createCoreParla<Rich>;

const PARLA = Symbol('parla');

/** Provides the instance to the component's children: call it in the root component. */
export function setParla(parla: Parla): void {
  setContext(PARLA, new Source(parla));
}

function useSource(): Source {
  const source = getContext<Source | undefined>(PARLA);
  if (!source) {
    throw new Error('[parla] call setParla(parla) in your root component');
  }
  return source;
}

/**
 * Messages for the namespaces, keyed by namespace: `const t = $derived(await messages.t)` waits in
 * the nearest `<svelte:boundary>` until they load. Needs Svelte's `experimental.async`.
 */
export function useParla<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: Promise<Loaded<L>> } {
  const source = useSource();
  return {
    get t() {
      return source.parla.load(namespaces, source.locale);
    },
  };
}

/** `t` is `undefined` until the namespaces load: for components without `experimental.async`. */
export function useParlaLoaded<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: Loaded<L> | undefined } {
  const source = useSource();
  let failure: { readonly error: unknown } | undefined;
  const settle = createSubscriber((update) => {
    void (async (): Promise<void> => {
      try {
        await source.parla.load(namespaces, source.locale);
      } catch (error) {
        failure = { error };
      }
      update();
    })();
  });
  return {
    get t() {
      const t = source.parla.loaded(namespaces, source.locale);
      if (!t) {
        settle();
        if (failure) {
          throw failure.error;
        }
      }
      return t;
    },
  };
}

/** The locale on screen, the supported ones, and a setter that loads before switching. */
export function useLocale(): {
  readonly locale: Locale;
  readonly locales: ReadonlyArray<Locale>;
  readonly setLocale: (locale: Locale) => Promise<void>;
} {
  const source = useSource();
  return {
    get locale() {
      return source.locale;
    },
    get locales() {
      return source.parla.locales;
    },
    setLocale: async (locale) => source.parla.setLocale(locale),
  };
}
