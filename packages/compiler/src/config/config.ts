import { icu } from '@parlajs/format-icu';
import { mf2 } from '@parlajs/format-mf2';
import type { Model } from 'messageformat';

import type { FunctionKind } from '../compile/info.ts';

/** Parses one message into the MF2 data model, which the compiler reads. */
export interface FormatAdapter {
  readonly name: string;
  readonly parse: (source: string) => Model.Message;
  /** Reads a catalog file into `{ key: message | group }`, for files that are not JSON. */
  readonly parseFile?: ((text: string) => unknown) | undefined;
}

export const defaultFormats: Readonly<Record<string, FormatAdapter>> = { icu, mf2 };

export interface NamespaceConfig<Format extends string = string> {
  /** Message syntax: `icu`, `mf2` or a key of `formats`. */
  format: Format;
  /** Catalog path relative to the config, with a `{locale}` token. */
  path: string;
}

/** `Formats` are the keys of `formats`, which a namespace's `format` may name. */
export interface ParlaConfig<Formats extends string = string> {
  locales?: Array<string>;
  sourceLocale?: string;
  /** Extra fallback chain per locale; the source locale is always last. */
  fallbacks?: Record<string, Array<string>>;
  /** Where generated files go, relative to the config. Default `src/parla`. */
  outDir?: string;
  /** Namespaces this package owns: other packages import their built objects. */
  // NoInfer: a typo in `format` must not become a format of its own.
  namespaces?: Record<string, NamespaceConfig<'icu' | 'mf2' | NoInfer<Formats>>>;
  /**
   * Message functions beyond the built-in ones, by what their value is. Each needs an
   * implementation in `createParla({ functions })`.
   */
  functions?: Record<string, FunctionKind>;
  /** Markup that calls may leave out: `createParla({ markup })` renders it. */
  markup?: Array<string>;
  /** Message syntaxes beyond `icu` and `mf2`, by the name a namespace's `format` gives. */
  formats?: Record<Formats, FormatAdapter>;
  /**
   * Module the generated types import and augment: the adapter this package depends on.
   * Default: the first of `@parlajs/react`, `solid`, `svelte`, `vue` and `core` in `package.json`.
   */
  runtime?: string;
}

export interface ResolvedNamespace {
  name: string;
  format: string;
  readonly file: (locale: string) => string;
}

export interface ResolvedConfig {
  root: string;
  configFile: string;
  locales: Array<string>;
  sourceLocale: string;
  fallbacks: Record<string, Array<string>>;
  outDir: string;
  namespaces: Array<ResolvedNamespace>;
  /** Module the generated types import and augment. */
  runtime: string;
  functions: Record<string, FunctionKind>;
  markup: Array<string>;
  /** `icu`, `mf2` and the config's own `formats`. */
  formats: Record<string, FormatAdapter>;
  /** Every file whose change should trigger a rebuild. */
  watchFiles: Array<string>;
  /** Folders that hold catalogs, which a config may list from disk. */
  watchFolders: Array<string>;
  /** Whether a change to `file` should trigger a rebuild. */
  readonly watches: (file: string) => boolean;
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

/** Types a `parla.config.ts`: `export default defineConfig({ … })`. */
export function defineConfig<Formats extends string = never>(
  config: ParlaConfig<Formats>,
): ParlaConfig<Formats> {
  return config;
}
