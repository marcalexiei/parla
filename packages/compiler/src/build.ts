import type { ResolvedConfig } from './config/config.ts';
import { loadConfig } from './config/load.ts';
import type { Diagnostic } from './diagnostics.ts';
import { writeOutput } from './generate/files.ts';
import type { Output } from './generate/namespace.ts';
import { buildNamespaces } from './generate/namespaces.ts';
import { usedKeys } from './usage/used.ts';

export interface BuildOptions {
  cwd?: string;
  /** Path to the config file, relative to `cwd`. */
  config?: string | undefined;
  /** `false` writes nothing: a check. */
  write?: boolean | undefined;
  /** Scan the sources `usage` lists, and prune if it says so; a watcher keeps every key. */
  usage?: boolean | undefined;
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
  const used =
    options.usage === true && config.usage ? await usedKeys(config.usage, config.root) : undefined;
  buildNamespaces(config, { out, used });
  const { written, removed } =
    (options.write ?? true) ? writeOutput(config, out.files) : { written: [], removed: [] };
  return { config, diagnostics: out.diagnostics, written, removed };
}
