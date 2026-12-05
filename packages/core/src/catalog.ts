/*
 * Augmented by generated code, one member per name, so several generated files add up instead of
 * clashing. Do not augment them by hand.
 */
// oxlint-disable-next-line typescript/no-empty-object-type -- the augmentation target
export interface LocaleRegistry {}
// oxlint-disable-next-line typescript/no-empty-object-type -- the augmentation target
export interface FunctionRegistry {}
// oxlint-disable-next-line typescript/no-empty-object-type -- the augmentation target
export interface MarkupRegistry {}

/** Every locale a generated catalog declares; `string` before any is registered. */
export type Locale = [keyof LocaleRegistry] extends [never]
  ? string
  : Extract<keyof LocaleRegistry, string>;
/** The config's `functions`: each needs an implementation in `createParla({ functions })`. */
export type FunctionName = Extract<keyof FunctionRegistry, string>;
/** The config's `markup`: each needs a renderer in `createParla({ markup })`. */
export type MarkupName = Extract<keyof MarkupRegistry, string>;

/** Emitted by `parla build` as `catalog.js`. */
export interface Catalog {
  /** The shape of the generated code, which this core must read; a catalog before 0.2 lacks it. */
  readonly format: number;
  readonly locales: ReadonlyArray<Locale>;
  readonly sourceLocale: Locale;
  /** Each locale's fallback chain, which `Intl` also follows where it lacks the locale's data. */
  readonly fallbacks?: Readonly<Partial<Record<string, ReadonlyArray<string>>>>;
  /**
   * The locales where `Intl` writes 0 to 999 as JavaScript does, so formatting those skips it: each
   * with what it puts between an integer's groups of three, so those skip it too, or `true`.
   */
  readonly plainDigits?: Readonly<Partial<Record<string, string | true>>>;
}
