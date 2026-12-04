import { checkInstance, parlaMessage } from '@parlajs/core';
import type { Locale } from '@parlajs/core';
import {
  createComponent,
  createContext,
  createMemo,
  createSignal,
  onCleanup,
  useContext,
} from 'solid-js';
import type { Accessor, Element } from 'solid-js';

import type { Parla } from './parla.ts';

export interface Source {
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
    checkInstance(parla);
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
export function useSource(): Accessor<Source> {
  const source = useContext(ParlaContext);
  if (!source) {
    throw new Error(parlaMessage('wrap your app in <ParlaProvider parla={…}>'));
  }
  return source;
}
