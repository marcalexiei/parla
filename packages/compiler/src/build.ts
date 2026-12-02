import type { ResolvedConfig } from './config/config.ts';
import { loadConfig } from './config/load.ts';
import type { Diagnostic } from './diagnostics.ts';
import { writeOutput } from './generate/files.ts';
import { buildNamespace } from './generate/namespace.ts';
import type { Output } from './generate/namespace.ts';
import { exportNames, interfaceNames } from './types/names.ts';

export interface BuildOptions {
  cwd?: string;
  /** Path to the config file, relative to `cwd`. */
  config?: string | undefined;
  /** `false` writes nothing: a check. */
  write?: boolean | undefined;
}

export interface BuildResult {
  config: ResolvedConfig;
  diagnostics: Array<Diagnostic>;
  written: Array<string>;
  /** Files an earlier build generated that this one no longer does. */
  removed: Array<string>;
}

export async function build(options: BuildOptions = {}): Promise<BuildResult> {
  const config = await loadConfig(options.cwd ?? process.cwd(), options.config);
  const out: Output = { diagnostics: [], files: new Map() };
  const ifaces = interfaceNames(config.namespaces.map((ns) => ns.name));
  const exports = exportNames(ifaces);
  for (const ns of config.namespaces) {
    const names = { iface: ifaces.get(ns.name) ?? '', exported: exports.get(ns.name) ?? '' };
    buildNamespace(ns, { config, names, out });
  }
  const { written, removed } =
    (options.write ?? true) ? writeOutput(config, out.files) : { written: [], removed: [] };
  return { config, diagnostics: out.diagnostics, written, removed };
}
