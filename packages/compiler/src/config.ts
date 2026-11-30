import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import { icu } from '@parlajs/format-icu';
import { mf2 } from '@parlajs/format-mf2';
import type { Model } from 'messageformat';

import { BUILTIN_FUNCTIONS } from './compile.ts';
import type { FunctionKind } from './compile.ts';

/** Parses one message into the MF2 data model, which the compiler reads. */
export interface FormatAdapter {
  readonly name: string;
  readonly parse: (source: string) => Model.Message;
  /** Reads a catalog file into `{ key: message | group }`, for files that are not JSON. */
  readonly parseFile?: ((text: string) => unknown) | undefined;
}

export const defaultFormats: Readonly<Record<string, FormatAdapter>> = { icu, mf2 };

export interface NamespaceConfig {
  /** Message syntax: `icu`, `mf2` or a key of `formats`. */
  format: string;
  /** Catalog path relative to the config, with a `{locale}` token. */
  path: string;
}

export interface ParlaConfig {
  locales?: Array<string>;
  sourceLocale?: string;
  /** Extra fallback chain per locale; the source locale is always last. */
  fallbacks?: Record<string, Array<string>>;
  /** Where generated files go, relative to the config. Default `src/parla`. */
  outDir?: string;
  /** Namespaces this package owns: other packages import their built objects. */
  namespaces?: Record<string, NamespaceConfig>;
  /**
   * Message functions beyond the built-in ones, by what their value is. Each needs an
   * implementation in `createParla({ functions })`.
   */
  functions?: Record<string, FunctionKind>;
  /** Markup that calls may leave out: `createParla({ markup })` renders it. */
  markup?: Array<string>;
  /** Message syntaxes beyond `icu` and `mf2`, by the name a namespace's `format` gives. */
  formats?: Record<string, FormatAdapter>;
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

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const CONFIG_FILE = 'parla.config.ts';

/** Types a `parla.config.ts`: `export default defineConfig({ … })`. */
export function defineConfig(config: ParlaConfig): ParlaConfig {
  return config;
}

interface Load {
  /** How many times the catalog folders had other files than before. */
  readonly version: number;
  /** The catalogs in each folder. */
  readonly names: ReadonlyMap<string, string>;
  readonly list: (dir: string) => string;
}

/** The last load of each config file, for watchers. */
const loads = new Map<string, Load>();

/** The load to come, before the import: a file added meanwhile counts at the next one. */
function nextLoad(file: string): Load | undefined {
  const last = loads.get(file);
  if (!last) {
    return undefined;
  }
  const names = new Map([...last.names.keys()].map((dir) => [dir, last.list(dir)]));
  const same = [...names].every(([dir, list]) => list === last.names.get(dir));
  const next = { ...last, names, version: last.version + (same ? 0 : 1) };
  loads.set(file, next);
  return next;
}

async function importConfig(file: string, version: number): Promise<ParlaConfig> {
  // Both bust Node's module cache, so a watcher sees an edited config, or one that lists new catalogs.
  const { mtimeNs } = statSync(file, { bigint: true });
  const url = `${pathToFileURL(file).href}?t=${mtimeNs}&v=${version}`;
  let mod: unknown;
  try {
    mod = await import(url);
  } catch (error) {
    const { message, stack = '' } = error as Error;
    // Only the stack tells where, a syntax error's included.
    const [position = ''] = /^(?::\d+)+/.exec(stack.split(url)[1] ?? '') ?? [];
    throw new ConfigError(`Cannot load ${file}${position}: ${message}`);
  }
  const config = (mod as { default?: unknown }).default;
  if (typeof config !== 'object' || config === null) {
    throw new ConfigError(`${file} must \`export default defineConfig({ … })\``);
  }
  return config;
}

function readPackageJson(dir: string): PackageJson | undefined {
  const file = join(dir, 'package.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as PackageJson) : undefined;
}

// The adapters first: an app on one may list core too.
const RUNTIMES = [
  '@parlajs/react',
  '@parlajs/solid',
  '@parlajs/svelte',
  '@parlajs/vue',
  '@parlajs/core',
];

function detectRuntime(dir: string): string {
  const pkg = readPackageJson(dir);
  const deps = { ...pkg?.peerDependencies, ...pkg?.devDependencies, ...pkg?.dependencies };
  return RUNTIMES.find((name) => name in deps) ?? '@parlajs/core';
}

function checkFunctions(functions: Record<string, FunctionKind>): Record<string, FunctionKind> {
  const shadowing = Object.keys(functions).filter((name) => BUILTIN_FUNCTIONS.has(name));
  if (shadowing.length > 0) {
    throw new ConfigError(
      `"functions" cannot redefine the built-in ${shadowing.map((n) => `:${n}`).join(', ')}`,
    );
  }
  return functions;
}

/** Names that become path segments under `outDir`: no separators, no `..`. */
const NAMESPACE_NAME = /^[\w-]+(?:\.[\w-]+)*$/;
/** A tag `Intl` takes, such as `zh-Hant-TW`: any other would throw at the first plural or number. */
function checkLocale(locale: string): void {
  try {
    Intl.getCanonicalLocales(locale);
  } catch {
    const tag = locale.replaceAll('_', '-');
    const hint = tag === locale ? ' such as "en" or "pt-BR"' : `: write "${tag}"`;
    throw new ConfigError(`Locale "${locale}" is not a locale tag${hint}`);
  }
}

function isInside(dir: string, file: string): boolean {
  const path = relative(dir, file);
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

/** Names of files: on macOS and Windows one would overwrite the other. */
function checkCase(what: string, names: ReadonlyArray<string>): void {
  const seen = new Map<string, string>();
  for (const name of names) {
    const other = seen.get(name.toLowerCase()) ?? name;
    if (other !== name) {
      throw new ConfigError(`${what} "${other}" and "${name}" differ only in case: rename one`);
    }
    seen.set(name.toLowerCase(), name);
  }
}

/** A fallback outside `locales` lends no text, only its `Intl` formats. */
function checkFallbacks(
  fallbacks: Record<string, Array<string>>,
  {
    locales,
    hasCatalog,
  }: {
    readonly locales: ReadonlyArray<string>;
    readonly hasCatalog: (locale: string) => boolean;
  },
): void {
  for (const [locale, chain] of Object.entries(fallbacks)) {
    if (!locales.includes(locale)) {
      throw new ConfigError(`"fallbacks" lists "${locale}", which is not in locales`);
    }
    for (const fallback of chain.filter((l) => !locales.includes(l))) {
      if (hasCatalog(fallback)) {
        throw new ConfigError(
          `"${locale}" falls back to "${fallback}", whose catalogs are not read: add it to locales`,
        );
      }
      if (Intl.NumberFormat.supportedLocalesOf(fallback).length === 0) {
        throw new ConfigError(
          `"${locale}" falls back to "${fallback}", neither in locales nor known to Intl`,
        );
      }
    }
  }
}

export async function loadConfig(cwd: string, configFile?: string): Promise<ResolvedConfig> {
  const file = resolve(cwd, configFile ?? CONFIG_FILE);
  if (!configFile && !existsSync(file)) {
    throw new ConfigError(`No ${CONFIG_FILE} in ${cwd}`);
  }
  const load = nextLoad(file);
  const config = await importConfig(file, load?.version ?? 0);
  const root = dirname(file);
  const sourceLocale = config.sourceLocale ?? 'en';
  const locales = config.locales ?? [sourceLocale];
  const fallbacks = config.fallbacks ?? {};
  for (const locale of [
    ...locales,
    ...Object.keys(fallbacks),
    ...Object.values(fallbacks).flat(),
  ]) {
    checkLocale(locale);
  }
  checkCase('Locales', locales);
  const repeated = locales.find((l, i) => locales.indexOf(l) !== i);
  if (repeated !== undefined) {
    throw new ConfigError(`Locale "${repeated}" is listed twice`);
  }
  if (!locales.includes(sourceLocale)) {
    throw new ConfigError(`sourceLocale "${sourceLocale}" is not in locales`);
  }

  checkCase('Namespaces', Object.keys(config.namespaces ?? {}));
  const outDir = resolve(root, config.outDir ?? 'src/parla');
  const namespaces: Array<ResolvedNamespace> = [];
  const catalogs: Array<string> = [];
  for (const [name, ns] of Object.entries(config.namespaces ?? {})) {
    if (!NAMESPACE_NAME.test(name)) {
      throw new ConfigError(
        `Namespace "${name}" must be letters, digits, "_", "-" or inner dots: it names files`,
      );
    }
    if (!ns.path.includes('{locale}')) {
      throw new ConfigError(`Namespace "${name}" path must contain {locale}`);
    }
    const resolved: ResolvedNamespace = {
      name,
      format: ns.format,
      file: (locale) => resolve(root, ns.path.replaceAll('{locale}', locale)),
    };
    const files = locales.map((l) => resolved.file(l));
    if (files.some((f) => isInside(outDir, f))) {
      throw new ConfigError(
        `Namespace "${name}" has its catalogs in outDir, which holds generated files only: move one of them`,
      );
    }
    namespaces.push(resolved);
    catalogs.push(...files);
  }

  checkFallbacks(fallbacks, {
    locales,
    hasCatalog: (locale) => namespaces.some((ns) => existsSync(ns.file(locale))),
  });

  const watchFiles = [file, ...catalogs];
  const extensions = new Set(catalogs.map((f) => extname(f)));
  const folders = new Set(catalogs.map((f) => dirname(f)));
  const isCatalog = (f: string): boolean => extensions.has(extname(f));
  const list = (dir: string): string =>
    existsSync(dir)
      ? readdirSync(dir)
          .filter((f) => isCatalog(f))
          .toSorted()
          .join('/')
      : '';
  loads.set(file, {
    version: load?.version ?? 0,
    names: new Map([...folders].map((dir) => [dir, load?.names.get(dir) ?? list(dir)])),
    list,
  });

  return {
    root,
    configFile: file,
    locales,
    sourceLocale,
    fallbacks,
    outDir,
    runtime: config.runtime ?? detectRuntime(root),
    functions: checkFunctions(config.functions ?? {}),
    markup: config.markup ?? [],
    formats: { ...defaultFormats, ...config.formats },
    namespaces,
    watchFiles,
    watchFolders: [...folders],
    watches: (f) => watchFiles.includes(f) || (folders.has(dirname(f)) && isCatalog(f)),
  };
}

/** The locales listed for `locale`, then its parents: `zh-Hant-TW` → `zh-Hant`, `zh`. */
export function parents(config: ResolvedConfig, locale: string): Array<string> {
  const subtags = locale.split('-');
  const bases = subtags.map((_, i) => subtags.slice(0, -1 - i).join('-'));
  return [
    ...(config.fallbacks[locale] ?? []),
    ...bases.filter((base) => config.locales.includes(base)),
  ];
}

/** Locales to try, in order, when `locale` lacks a key. */
export function fallbackChain(config: ResolvedConfig, locale: string): Array<string> {
  return [...new Set([...parents(config, locale), config.sourceLocale])].filter(
    (l) => l !== locale,
  );
}
