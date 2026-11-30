import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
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
   * Default: the first of `@parlajs/react`, `@parlajs/core` listed in `package.json`.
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

async function importConfig(file: string): Promise<ParlaConfig> {
  // The mtime busts Node's module cache, so a watcher sees an edited config.
  const url = `${pathToFileURL(file).href}?t=${statSync(file, { bigint: true }).mtimeNs}`;
  let mod: unknown;
  try {
    mod = await import(url);
  } catch (error) {
    throw new ConfigError(`Cannot load ${file}: ${(error as Error).message}`);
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

const RUNTIMES = ['@parlajs/react', '@parlajs/core'];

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

export async function loadConfig(cwd: string, configFile?: string): Promise<ResolvedConfig> {
  const file = resolve(cwd, configFile ?? CONFIG_FILE);
  if (!configFile && !existsSync(file)) {
    throw new ConfigError(`No ${CONFIG_FILE} in ${cwd}`);
  }
  const config = await importConfig(file);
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
  if (!locales.includes(sourceLocale)) {
    throw new ConfigError(`sourceLocale "${sourceLocale}" is not in locales`);
  }

  checkCase('Namespaces', Object.keys(config.namespaces ?? {}));
  const outDir = resolve(root, config.outDir ?? 'src/parla');
  const namespaces: Array<ResolvedNamespace> = [];
  const watchFiles = [file];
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
    watchFiles.push(...files);
  }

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
  };
}

/** Locales to try, in order, when `locale` lacks a key. */
export function fallbackChain(config: ResolvedConfig, locale: string): Array<string> {
  const chain = [...(config.fallbacks[locale] ?? [])];
  const [base = locale] = locale.split('-');
  if (base !== locale && config.locales.includes(base) && !chain.includes(base)) {
    chain.push(base);
  }
  if (locale !== config.sourceLocale && !chain.includes(config.sourceLocale)) {
    chain.push(config.sourceLocale);
  }
  return chain.filter((l) => l !== locale);
}
