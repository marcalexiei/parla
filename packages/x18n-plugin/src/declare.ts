import { compileMessage } from '@parlajs/compiler';
import type { CustomFunctions, FormatAdapter, ResolvedConfig } from '@parlajs/compiler';

import type { Declared, ReadFile } from './types.ts';

type Catalog = Readonly<Record<string, unknown>>;

/** `[path, message]` for every leaf of a catalog; the compiler reports what is no message. */
function* leaves(catalog: unknown, prefix = ''): Generator<[string, string]> {
  if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) {
    return;
  }
  for (const [key, value] of Object.entries(catalog)) {
    if (typeof value === 'string') {
      yield [`${prefix}${key}`, value];
    } else {
      yield* leaves(value, `${prefix}${key}.`);
    }
  }
}

/** A catalog's messages, read as its format reads them; an unreadable one counts as empty. */
async function readCatalog(
  readFile: ReadFile,
  { path, adapter }: { path: string; adapter: FormatAdapter | undefined },
): Promise<Catalog> {
  try {
    const text = await readFile(path);
    if (text === undefined) {
      return {};
    }
    return (adapter?.parseFile ? adapter.parseFile(text) : JSON.parse(text)) as Catalog;
  } catch {
    return {};
  }
}

/** Whether a message selects on keys that need different params. */
function hasBranches(
  value: string,
  { adapter, functions }: { adapter: FormatAdapter | undefined; functions: CustomFunctions },
): boolean {
  try {
    return Boolean(
      adapter && compileMessage(adapter.parse(value), { custom: functions }).info.branches,
    );
  } catch {
    // Reported by `validate`.
    return false;
  }
}

/** Fills `declared` from the configs and their source catalogs. */
export async function declare(
  declared: Declared,
  { configs, readFile }: { configs: ReadonlyArray<ResolvedConfig>; readFile: ReadFile },
): Promise<void> {
  for (const config of configs) {
    Object.assign(declared.functions, config.functions);
    for (const [name, adapter] of Object.entries(config.formats)) {
      if (!declared.formats.has(name)) {
        declared.formats.set(name, adapter);
      }
    }
    declared.markup.push(...config.markup.filter((tag) => !declared.markup.includes(tag)));
  }
  // `placeholders` tells ICU from MF2 by name, so they read only the source locale.
  const sources = configs.flatMap((config) =>
    config.namespaces.flatMap((ns) => {
      const adapter = config.formats[ns.format];
      const own = ns.format !== 'icu' && ns.format !== 'mf2';
      const locales = own ? config.locales : [config.sourceLocale];
      return locales.map((locale) => ({ config, ns, adapter, own, locale }));
    }),
  );
  const catalogs = await Promise.all(
    sources.map(async ({ ns, adapter, locale }) =>
      readCatalog(readFile, { path: ns.file(locale), adapter }),
    ),
  );
  for (const [index, { config, ns, adapter, own, locale }] of sources.entries()) {
    for (const [key, value] of leaves(catalogs[index] ?? {})) {
      if (own && adapter) {
        declared.syntaxes.set(value, adapter);
      }
      if (
        locale === config.sourceLocale &&
        hasBranches(value, { adapter, functions: config.functions })
      ) {
        declared.branchy.add(`${ns.name}:${key}`);
      }
    }
  }
}
