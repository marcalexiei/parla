import type { FormatAdapter, ResolvedConfig } from '../config/config.ts';
import type { Diagnostic } from '../diagnostics.ts';
import { exportNames, interfaceNames } from '../types/names.ts';

import { buildNamespace } from './namespace.ts';
import type { Output } from './namespace.ts';
import { placeDiagnostics } from './positions.ts';
import { readText } from './read.ts';
import type { CatalogText } from './read.ts';

/** A namespace's output, and all it was built from. */
interface Kept {
  readonly settings: string;
  readonly adapter: FormatAdapter | undefined;
  readonly texts: ReadonlyArray<CatalogText>;
  readonly diagnostics: ReadonlyArray<Diagnostic>;
  readonly files: ReadonlyMap<string, string>;
}

// Per config file, its last build: a watcher's rebuild compiles only the namespaces that changed.
const builds = new Map<string, Map<string, Kept>>();

/** Every namespace's output, the last build's where nothing the namespace reads has changed. */
export function buildNamespaces(config: ResolvedConfig, out: Output): void {
  const ifaces = interfaceNames(config.namespaces.map((ns) => ns.name));
  const exports = exportNames(ifaces);
  // Whatever else the config holds, so an option added later is not forgotten here.
  const shared = JSON.stringify({
    ...config,
    formats: Object.keys(config.formats),
    namespaces: 0,
    watchFiles: 0,
    watchFolders: 0,
  });
  const last = builds.get(config.configFile);
  const kept = new Map<string, Kept>();
  for (const ns of config.namespaces) {
    const names = { iface: ifaces.get(ns.name) ?? '', exported: exports.get(ns.name) ?? '' };
    const files = config.locales.map((locale) => ns.file(locale));
    const settings = JSON.stringify([shared, ns.format, names, files]);
    const adapter = config.formats[ns.format];
    const texts = files.map((file) => readText(file));
    let built = last?.get(ns.name);
    if (
      built?.settings !== settings ||
      built.adapter !== adapter ||
      texts.some((text, i) => text !== built?.texts[i])
    ) {
      const fresh: Output = { diagnostics: [], files: new Map() };
      buildNamespace(ns, { config, names, texts, out: fresh });
      placeDiagnostics(fresh.diagnostics, { files, texts, adapter });
      built = { settings, adapter, texts, ...fresh };
    }
    kept.set(ns.name, built);
    out.diagnostics.push(...built.diagnostics);
    for (const [file, content] of built.files) {
      out.files.set(file, content);
    }
  }
  builds.set(config.configFile, kept);
}
