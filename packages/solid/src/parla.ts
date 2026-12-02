import { createParla as createCoreParla } from '@parlajs/core';
import type {
  Loaded as CoreLoaded,
  Namespace,
  Parla as CoreParla,
  ParlaOptions as CoreParlaOptions,
  Translations as CoreTranslations,
  WrapRich as CoreWrapRich,
} from '@parlajs/core';
import type { Element } from 'solid-js';

/* Core's types with rich text as a Solid `Element`. */
export type Parla = CoreParla<Element>;
export type ParlaOptions = CoreParlaOptions<Element>;
export type Translations<NS extends Namespace> = CoreTranslations<NS, Element>;
export type Loaded<L extends ReadonlyArray<Namespace>> = CoreLoaded<L, Element>;
export type WrapRich = CoreWrapRich<Element>;

/** `createParla` from `@parlajs/core`, with rich text as Solid elements. */
// No `wrapRich`: core's array of parts is an `Element` already.
export const createParla: (options: ParlaOptions) => Parla = createCoreParla<Element>;
