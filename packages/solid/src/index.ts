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
import {
  createComponent,
  createContext,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
  useContext,
} from 'solid-js';
import type { Accessor, Element } from 'solid-js';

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

/* Core's types with rich text as a Solid `Element`. */
export type Parla = CoreParla<Element>;
export type ParlaOptions = CoreParlaOptions<Element>;
export type Translations<NS extends Namespace> = CoreTranslations<NS, Element>;
export type Loaded<L extends ReadonlyArray<Namespace>> = CoreLoaded<L, Element>;
export type WrapRich = CoreWrapRich<Element>;

/** `createParla` from `@parlajs/core`, with rich text as Solid elements. */
// No `wrapRich`: core's array of parts is an `Element` already.
export const createParla: (options: ParlaOptions) => Parla = createCoreParla<Element>;

interface Source {
  readonly parla: Parla;
  readonly locale: Accessor<Locale>;
}

const ParlaContext = createContext<Accessor<Source> | null>(null);

export function ParlaProvider(props: {
  readonly parla: Parla;
  readonly children?: Element;
}): Element {
  const source = createMemo(() => {
    const { parla } = props;
    // A signal, as Solid holds a switch back while data loads: `parla.locale` is ahead of the screen.
    const [locale, setLocale] = createSignal<Locale>(parla.locale);
    onCleanup(
      parla.subscribe(() => {
        setLocale(parla.locale);
      }),
    );
    return { parla, locale };
  });
  return createComponent(ParlaContext, {
    value: source,
    get children() {
      return props.children;
    },
  });
}

// Solid's own error for a missing provider names neither the context nor Parla.
function useSource(): Accessor<Source> {
  const source = useContext(ParlaContext);
  if (!source) {
    throw new Error('[parla] wrap your app in <ParlaProvider parla={…}>');
  }
  return source;
}

async function settled(promise: Promise<unknown>): Promise<boolean> {
  await promise;
  return true;
}

/**
 * Messages for the namespaces, keyed by namespace. Reading `t()` waits, in the nearest `<Loading>`,
 * until they load for the current locale; loaded ones never wait, and neither does a locale switch.
 */
export function useParla<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: Accessor<Loaded<L>> } {
  const source = useSource();
  // Before the memos: hydration runs those it adopts with a fake `Promise`, which core would cache.
  untrack(() => {
    const { parla, locale } = source();
    void parla.load(namespaces, locale());
  });
  // Solid serializes what an async memo resolves to: a flag, as it cannot serialize `t`'s functions.
  const ready = createMemo((): boolean | Promise<boolean> => {
    const { parla, locale } = source();
    const t = parla.loaded(namespaces, locale());
    return t ? true : settled(parla.load(namespaces, locale()));
  });
  return {
    t: createMemo((): Loaded<L> | Promise<Loaded<L>> => {
      const { parla, locale } = source();
      ready();
      return parla.loaded(namespaces, locale()) ?? parla.load(namespaces, locale());
    }),
  };
}

/** The locale on screen, the supported ones, and a setter that loads before switching. */
export function useLocale(): {
  readonly locale: Accessor<Locale>;
  readonly locales: Accessor<ReadonlyArray<Locale>>;
  readonly setLocale: (locale: Locale) => Promise<void>;
} {
  const source = useSource();
  return {
    locale: () => source().locale(),
    locales: () => source().parla.locales,
    setLocale: async (locale) => source().parla.setLocale(locale),
  };
}
