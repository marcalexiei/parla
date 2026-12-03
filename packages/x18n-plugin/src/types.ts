import type { CustomFunctions, FormatAdapter } from '@parlajs/compiler';
import type { Plugin, Scanner } from '@x18n/core';

export type Usage = Awaited<ReturnType<Scanner['scan']>>['usages'][number];

export type PlaceholderSyntax = NonNullable<Plugin['placeholders']>[number];

export type Placeholder = ReturnType<PlaceholderSyntax['find']>[number];

export type LocaleFinder = NonNullable<Plugin['localeFinders']>[number];

export type Host = Parameters<LocaleFinder['find']>[0]['host'];

export type ReadFile = (path: string) => Promise<string | undefined>;

/** What the configs declare, filled once `configFinder` has loaded them. */
export interface Declared {
  readonly functions: Record<string, CustomFunctions[string]>;
  /** The configs' `formats` by name, the first config's winning. */
  readonly formats: Map<string, FormatAdapter>;
  /** Each message of a namespace in a format other than `icu` and `mf2`, to its parser. */
  readonly syntaxes: Map<string, FormatAdapter>;
  /** The configs' `markup`, which a call may leave out. */
  readonly markup: Array<string>;
  /** `ns:key` of each `:string` select whose keys need different params. */
  readonly branchy: Set<string>;
}
