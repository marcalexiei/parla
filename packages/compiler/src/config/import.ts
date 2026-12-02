import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { ConfigError } from './config.ts';
import type { ParlaConfig, ResolvedConfig } from './config.ts';

export interface Load {
  /** How many times the catalog folders had other files than before. */
  readonly version: number;
  /** The catalogs in each folder. */
  readonly names: ReadonlyMap<string, string>;
  readonly list: (dir: string) => string;
}

/** The last load of each config file, for watchers. */
const loads = new Map<string, Load>();

/** The load to come, before the import: a file added meanwhile counts at the next one. */
export function nextLoad(file: string): Load | undefined {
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

export async function importConfig(file: string, version: number): Promise<ParlaConfig> {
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

/** What a watcher of this load follows, kept to tell the next load whether its folders changed. */
export function watching(
  file: string,
  { load, catalogs }: { load: Load | undefined; catalogs: ReadonlyArray<string> },
): Pick<ResolvedConfig, 'watchFiles' | 'watchFolders' | 'watches'> {
  const watchFiles = [file, ...catalogs];
  const extensions = new Set(catalogs.map((f) => path.extname(f)));
  const folders = new Set(catalogs.map((f) => path.dirname(f)));
  const isCatalog = (f: string): boolean => extensions.has(path.extname(f));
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
    watchFiles,
    watchFolders: [...folders],
    watches: (f) => watchFiles.includes(f) || (folders.has(path.dirname(f)) && isCatalog(f)),
  };
}
