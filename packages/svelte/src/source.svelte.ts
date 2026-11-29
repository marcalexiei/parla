import type { Locale } from '@parlajs/core';
import { onDestroy } from 'svelte';

import type { Parla } from './index.ts';

/** An instance and the locale on screen, which Svelte may hold back while data loads. */
export class Source {
  readonly parla: Parla;
  // Rather than `parla.locale`, which is ahead of the screen meanwhile.
  locale: Locale;

  constructor(parla: Parla) {
    this.parla = parla;
    this.locale = $state(parla.locale);
    onDestroy(
      parla.subscribe(() => {
        this.locale = parla.locale;
      }),
    );
  }
}
