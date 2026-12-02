import path from 'node:path';

import { BUILTIN_FUNCTIONS } from '../compile/info.ts';
import type { FunctionKind } from '../compile/info.ts';

import { ConfigError } from './config.ts';
import type { NamespaceConfig, ResolvedNamespace } from './config.ts';

export function checkFunctions(
  functions: Record<string, FunctionKind>,
): Record<string, FunctionKind> {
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
  let canonical: string | undefined;
  try {
    [canonical] = Intl.getCanonicalLocales(locale);
  } catch {
    const tag = locale.replaceAll('_', '-');
    const hint = tag === locale ? ' such as "en" or "pt-BR"' : `: write "${tag}"`;
    throw new ConfigError(`Locale "${locale}" is not a locale tag${hint}`);
  }
  // Fallbacks match tags by their spelling: `zh-hant-tw` would never inherit from `zh-Hant`.
  if (canonical !== locale) {
    throw new ConfigError(`Locale "${locale}" is not canonical: write "${canonical}"`);
  }
}

function isInside(dir: string, file: string): boolean {
  const rel = path.relative(dir, file);
  return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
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
export function checkFallbacks(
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

/** Every tag `Intl` takes, each locale once, and the source locale among them. */
export function checkLocales({
  locales,
  sourceLocale,
  fallbacks,
}: {
  locales: ReadonlyArray<string>;
  sourceLocale: string;
  fallbacks: Record<string, Array<string>>;
}): void {
  for (const locale of [
    ...locales,
    ...Object.keys(fallbacks),
    ...Object.values(fallbacks).flat(),
  ]) {
    checkLocale(locale);
  }
  const repeated = locales.find((l, i) => locales.indexOf(l) !== i);
  if (repeated !== undefined) {
    throw new ConfigError(`Locale "${repeated}" is listed twice`);
  }
  if (!locales.includes(sourceLocale)) {
    throw new ConfigError(`sourceLocale "${sourceLocale}" is not in locales`);
  }
}

/** The config's namespaces, each with its catalogs' paths, none of them in `outDir`. */
export function resolveNamespaces(
  namespaces: Record<string, NamespaceConfig>,
  { root, outDir, locales }: { root: string; outDir: string; locales: ReadonlyArray<string> },
): Array<ResolvedNamespace> {
  checkCase('Namespaces', Object.keys(namespaces));
  return Object.entries(namespaces).map(([name, ns]) => {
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
      file: (locale) => path.resolve(root, ns.path.replaceAll('{locale}', locale)),
    };
    if (locales.some((l) => isInside(outDir, resolved.file(l)))) {
      throw new ConfigError(
        `Namespace "${name}" has its catalogs in outDir, which holds generated files only: move one of them`,
      );
    }
    return resolved;
  });
}
