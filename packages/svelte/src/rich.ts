import type { Component, Snippet } from 'svelte';

import RichComponent from './Rich.svelte';

/** Svelte has no element values: rich text is data, which the `Rich` component renders. */
// oxlint-disable-next-line no-redeclare -- a type and a value share the name
export type Rich =
  | string
  | ReadonlyArray<Rich>
  | { readonly snippet: Snippet<[Rich]>; readonly children: Rich };

/** Renders rich text: `<Rich value={t.checkout.terms({ … })} />`. */
// Typed here, as a `.svelte` import has no types under `nodenext`.
export const Rich: Component<{ readonly value: Rich }> = RichComponent;
