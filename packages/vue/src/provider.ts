import { checkInstance, parlaMessage } from '@parlajs/core';
import {
  defineComponent,
  inject,
  onBeforeMount,
  onScopeDispose,
  provide,
  shallowRef,
  toRaw,
  triggerRef,
} from 'vue';
import type { InjectionKey, PropType, ShallowRef, VNodeChild } from 'vue';

import type { Parla } from './parla.ts';

// Triggered on each locale switch.
const PARLA: InjectionKey<Readonly<ShallowRef<Parla>>> = Symbol('parla');

export const ParlaProvider = defineComponent({
  name: 'ParlaProvider',
  props: { parla: { type: Object as PropType<Parla>, required: true } },
  setup(props, { slots }) {
    // A reactive proxy is not the instance core made.
    checkInstance(toRaw(props.parla));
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

export function useInstance(): Readonly<ShallowRef<Parla>> {
  const parla = inject(PARLA, null);
  if (!parla) {
    throw new Error(parlaMessage('wrap your app in <ParlaProvider :parla>'));
  }
  return parla;
}
