import type { Model } from 'messageformat';

import type { FunctionKind } from '../compile/info.ts';

/** Where a key is written: 1-based, as editors count. */
export interface Position {
  readonly line: number;
  readonly column: number;
}

/** Parses one message into the MF2 data model, which the compiler reads. */
export interface FormatAdapter {
  readonly name: string;
  readonly parse: (source: string) => Model.Message;
  /** Reads a catalog file into `{ key: message | group }`, for files that are not JSON. */
  readonly parseFile?: ((text: string) => unknown) | undefined;
  /** Each dotted key's position in a file `parseFile` reads, so diagnostics name the line. */
  readonly locate?: ((text: string) => ReadonlyMap<string, Position>) | undefined;
}

export interface NamespaceConfig<Format extends string = string> {
  /** Message syntax: a key of `formats`. */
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
  namespaces?: Record<string, NamespaceConfig<NoInfer<Formats>>>;
  /**
   * Message functions beyond the built-in ones, by what their value is. Each needs an
   * implementation in `createParla({ functions })`.
   */
  functions?: Record<string, FunctionKind>;
  /** Markup that calls may leave out: `createParla({ markup })` renders it. */
  markup?: Array<string>;
  /** Message syntaxes by the name a namespace's `format` gives: `{ icu }` from `@parlajs/format-icu`. */
  formats?: Record<Formats, FormatAdapter>;
  /**
   * Module the generated types import and augment: the adapter this package depends on.
   * Default: the first of `@parlajs/react`, `solid`, `svelte`, `vue` and `core` in `package.json`.
   */
  runtime?: string;
  /** Sources whose `t.ns.key` reads `parla check` and `parla build` compare with the catalogs. */
  usage?: UsageConfig;
}

export interface UsageConfig {
  /** Globs relative to the config. */
  include: Array<string>;
  exclude?: Array<string>;
  /** Your own hooks that take a list of namespaces and return `{ t }`, beside Parla's. */
  callees?: Array<string>;
  /** A build leaves out the messages no source reads; the dev server and `--watch` keep them. */
  prune?: boolean;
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
  formats: Record<string, FormatAdapter>;
  usage: Required<UsageConfig> | undefined;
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
