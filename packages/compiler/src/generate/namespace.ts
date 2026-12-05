import path from 'node:path';

import type { MessageInfo } from '../compile/info.ts';
import type { FormatAdapter, ResolvedConfig, ResolvedNamespace } from '../config/config.ts';
import type { Diagnostic } from '../diagnostics.ts';

import { inherits } from './checks.ts';
import { compileLocale } from './locale.ts';
import { namespaceDeclaration, namespaceModule } from './modules.ts';
import { readCatalog } from './read.ts';
import type { CatalogText, Entry } from './read.ts';

/** What a build collects: its diagnostics, and the files to write by path under `outDir`. */
export interface Output {
  readonly diagnostics: Array<Diagnostic>;
  readonly files: Map<string, string>;
}

interface Read {
  readonly catalogs: Map<string, Map<string, Entry>>;
  /** A locale, or `locale\0key`, already reported: what it lacks is the same problem. */
  readonly reported: Set<string>;
}

function readCatalogs(
  ns: ResolvedNamespace,
  {
    config,
    adapter,
    texts,
    diagnostics,
  }: {
    config: ResolvedConfig;
    adapter: FormatAdapter;
    texts: ReadonlyArray<CatalogText>;
  } & Pick<Output, 'diagnostics'>,
): Read {
  const catalogs = new Map<string, Map<string, Entry>>();
  const reported = new Set<string>();
  for (const [index, locale] of config.locales.entries()) {
    const read = readCatalog(ns, {
      locale,
      adapter,
      text: texts[index],
      report: (d) => {
        reported.add(d.key ? `${locale}\0${d.key}` : locale);
        diagnostics.push({ ...d, namespace: ns.name, locale });
      },
    });
    if (!read.exists && (locale === config.sourceLocale || !inherits(config, locale))) {
      reported.add(locale);
      diagnostics.push({
        level: locale === config.sourceLocale ? 'error' : 'warning',
        code: 'missing-file',
        namespace: ns.name,
        locale,
        file: read.file,
        message: 'no such file: create it',
      });
    }
    catalogs.set(locale, read.entries);
  }
  return { catalogs, reported };
}

/** A namespace's chunk per locale, its object and its types, from its catalogs' `texts` per locale. */
export function buildNamespace(
  ns: ResolvedNamespace,
  {
    config,
    names: { iface, exported },
    texts,
    out,
    keep,
  }: {
    config: ResolvedConfig;
    names: { readonly iface: string; readonly exported: string };
    texts: ReadonlyArray<CatalogText>;
    out: Output;
    keep: (key: string) => boolean;
  },
): ReadonlyArray<string> {
  const { diagnostics, files } = out;
  if (exported !== ns.name) {
    // two names for one namespace is what tools like codemods and x18n trip over
    diagnostics.push({
      level: 'warning',
      code: 'namespace-name',
      namespace: ns.name,
      message: `exports as ${exported} while t keeps "${ns.name}": name it as an identifier and map the file in path`,
    });
  }
  const adapter = config.formats[ns.format];
  if (!adapter) {
    diagnostics.push({
      level: 'error',
      code: 'unknown-format',
      namespace: ns.name,
      message: `format "${ns.format}" is not in formats (${Object.keys(config.formats).join(', ') || 'empty'})`,
    });
    return [];
  }
  const read = readCatalogs(ns, { config, adapter, texts, diagnostics });
  for (const key of read.catalogs.get(config.sourceLocale)?.keys() ?? []) {
    if (key === 'then' || key.endsWith('.then')) {
      diagnostics.push({
        level: 'warning',
        code: 'then-key',
        namespace: ns.name,
        locale: config.sourceLocale,
        key,
        file: ns.file(config.sourceLocale),
        message:
          'makes its group a thenable, which `await` or an async return never settles: rename it',
      });
    }
  }
  const sourceInfo = new Map<string, { info: MessageInfo; source: string }>();
  // The source locale first, so every translation has its source message to compare against.
  const locales = [config.sourceLocale, ...config.locales.filter((l) => l !== config.sourceLocale)];
  for (const locale of locales) {
    files.set(
      path.join('messages', locale, `${ns.name}.js`),
      compileLocale(locale, { ...read, config, ns, sourceInfo, diagnostics, keep }),
    );
  }
  files.set(
    path.join('namespaces', `${ns.name}.js`),
    namespaceModule(ns.name, { exported, locales: config.locales }),
  );
  files.set(
    path.join('namespaces', `${ns.name}.d.ts`),
    namespaceDeclaration(config, { namespace: ns.name, iface, exported, messages: sourceInfo }),
  );
  return [...(read.catalogs.get(config.sourceLocale)?.keys() ?? [])];
}
