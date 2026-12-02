import { createParla as createCoreParla } from '@parlajs/core';
import type {
  Loaded as CoreLoaded,
  Namespace,
  Parla as CoreParla,
  ParlaOptions as CoreParlaOptions,
  Translations as CoreTranslations,
  WrapRich as CoreWrapRich,
} from '@parlajs/core';
import type { VNodeChild } from 'vue';

/* Core's types with rich text as a Vue `VNodeChild`. */
export type Parla = CoreParla<VNodeChild>;
export type ParlaOptions = CoreParlaOptions<VNodeChild>;
export type Translations<NS extends Namespace> = CoreTranslations<NS, VNodeChild>;
export type Loaded<L extends ReadonlyArray<Namespace>> = CoreLoaded<L, VNodeChild>;
export type WrapRich = CoreWrapRich<VNodeChild>;

/** `createParla` from `@parlajs/core`, with rich text as Vue vnodes. */
// No `wrapRich`: core's array of parts is a `VNodeChild` already.
export const createParla: (options: ParlaOptions) => Parla = createCoreParla<VNodeChild>;
