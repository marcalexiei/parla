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
  computed,
  defineComponent,
  inject,
  onBeforeMount,
  onScopeDispose,
  provide,
  shallowRef,
  triggerRef,
  watch,
} from 'vue';
import type { ComputedRef, InjectionKey, PropType, ShallowRef, VNodeChild } from 'vue';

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

/* Core's types with rich text as a Vue `VNodeChild`. */
export type Parla = CoreParla<VNodeChild>;
export type ParlaOptions = CoreParlaOptions<VNodeChild>;
export type Translations<NS extends Namespace> = CoreTranslations<NS, VNodeChild>;
export type Loaded<L extends ReadonlyArray<Namespace>> = CoreLoaded<L, VNodeChild>;
export type WrapRich = CoreWrapRich<VNodeChild>;

/** `createParla` from `@parlajs/core`, with rich text as Vue vnodes. */
// No `wrapRich`: core's array of parts is a `VNodeChild` already.
export const createParla: (options: ParlaOptions) => Parla = createCoreParla<VNodeChild>;

// Triggered on each locale switch.
const PARLA: InjectionKey<Readonly<ShallowRef<Parla>>> = Symbol('parla');

export const ParlaProvider = defineComponent({
  name: 'ParlaProvider',
  props: { parla: { type: Object as PropType<Parla>, required: true } },
  setup(props, { slots }) {
    // One instance for life: another may not have loaded what `t` already promised.
    const instance = shallowRef(props.parla);
    // A server, where nothing unsubscribes, never mounts. `onMounted` would wait for a `<Suspense>` above.
    onBeforeMount(() => {
      onScopeDispose(
        props.parla.subscribe(() => {
          triggerRef(instance);
        }),
      );
    });
    provide(PARLA, instance);
    return (): VNodeChild => slots['default']?.();
  },
});

function useInstance(): Readonly<ShallowRef<Parla>> {
  const parla = inject(PARLA, null);
  if (!parla) {
    throw new Error('[parla] wrap your app in <ParlaProvider :parla>');
  }
  return parla;
}

/**
 * Messages for the namespaces, keyed by namespace: `const { t } = await useParla([ns])` in an async
 * `setup`, which waits in the nearest `<Suspense>`. A locale switch never waits: `switchLocale` loads first.
 */
export async function useParla<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): Promise<{ readonly t: ComputedRef<Loaded<L>> }> {
  const parla = useInstance();
  const t = computed(() => parla.value.loaded(namespaces));
  // A switch meanwhile loads them too, so `t` then has them in the new locale.
  await parla.value.load(namespaces);
  return { t: t as ComputedRef<Loaded<L>> };
}

/** `t` is `undefined` until the namespaces load: for components outside `<Suspense>`. */
export function useParlaLoaded<const L extends ReadonlyArray<Namespace>>(
  namespaces: L,
): { readonly t: ComputedRef<Loaded<L> | undefined> } {
  const parla = useInstance();
  const settled = shallowRef(0);
  const t = computed(() => {
    void settled.value;
    return parla.value.loaded(namespaces);
  });
  watch(
    t,
    async (value) => {
      if (!value) {
        await parla.value.load(namespaces);
        settled.value += 1;
      }
    },
    { immediate: true },
  );
  return { t };
}

/** The current locale, the supported ones, and a switch that loads first. */
export function useLocale(): {
  readonly locale: ComputedRef<Locale>;
  readonly locales: ComputedRef<ReadonlyArray<Locale>>;
  readonly switchLocale: (locale: Locale) => Promise<void>;
} {
  const parla = useInstance();
  return {
    locale: computed(() => parla.value.locale),
    locales: computed(() => parla.value.locales),
    switchLocale: async (locale) => parla.value.switchLocale(locale),
  };
}
