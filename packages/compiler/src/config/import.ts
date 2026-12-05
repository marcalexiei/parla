import { existsSync, readdirSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import type { ResolveHookSync } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { ConfigError } from './config.ts';
import type { ParlaConfig, ResolvedConfig } from './config.ts';

export interface Load {
  /** How many times the catalog folders had other files than before. */
  readonly version: number;
  /** The catalogs in each folder. */
  readonly names: ReadonlyMap<string, string>;
  readonly list: (dir: string) => string;
  /** The modules the config imported from its own folder. */
  readonly imports: ReadonlyArray<string>;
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

interface Importing {
  readonly root: string;
  readonly imports: Set<string>;
}

/** Each config import under way or done, by its URL's query. */
const importing = new Map<string, Importing>();
/** A number per config file, so two configs never share a query. */
const ids = new Map<string, number>();
let hooked = false;

const isInside = (dir: string, file: string): boolean =>
  file.startsWith(dir + path.sep) && !file.includes(`${path.sep}node_modules${path.sep}`);

/** A resolve hook that carries a config's query to what it imports from its own folder. */
export function carrying(configs: ReadonlyMap<string, Importing>): ResolveHookSync {
  return (specifier, context, nextResolve) => {
    const result = nextResolve(specifier, context);
    const from = context.parentURL ?? '';
    const query = from.slice(from.indexOf('?'));
    const config = from.includes('?') ? configs.get(query) : undefined;
    if (!config || !result.url.startsWith('file:') || result.url.includes('?')) {
      return result;
    }
    const file = fileURLToPath(result.url);
    if (!isInside(config.root, file)) {
      return result;
    }
    config.imports.add(file);
    return { ...result, url: result.url + query };
  };
}

/** Node would keep what a config imports cached, however its own URL changes. */
function reloadImports(): void {
  if (!hooked) {
    hooked = true;
    registerHooks({ resolve: carrying(importing) });
  }
}

const mtimeOf = (file: string): bigint =>
  statSync(file, { bigint: true, throwIfNoEntry: false })?.mtimeNs ?? 0n;

export async function importConfig(
  file: string,
  load: Load | undefined,
): Promise<{ config: ParlaConfig; imports: Array<string> }> {
  reloadImports();
  // All bust Node's module cache, so a watcher sees an edited config, an edited module it imports,
  // or a config that lists new catalogs.
  let stamp = statSync(file, { bigint: true }).mtimeNs;
  for (const dependency of load?.imports ?? []) {
    const edited = mtimeOf(dependency);
    stamp = edited > stamp ? edited : stamp;
  }
  const id = ids.get(file) ?? ids.size;
  ids.set(file, id);
  const query = `?t=${stamp}&v=${load?.version ?? 0}&c=${id}`;
  const url = pathToFileURL(file).href + query;
  // The same query is the same module, cached: it resolves nothing again.
  const entry = importing.get(query) ?? { root: path.dirname(file), imports: new Set<string>() };
  importing.set(query, entry);
  let mod: unknown;
  try {
    mod = await import(url);
  } catch (error) {
    const { message, stack = '' } = error as Error;
    // Only the stack tells where, a syntax error's included.
    const [position = ''] = /^(?::\d+)+/.exec(stack.split(url)[1] ?? '') ?? [];
    // A format package `parla init` named but nobody installed yet.
    const missing = /^Cannot find package '(?<name>[^']+)'/.exec(message)?.groups?.['name'];
    const hint = missing ? `: install ${missing} as a devDependency` : '';
    throw new ConfigError(`Cannot load ${file}${position}: ${message}${hint}`);
  }
  const config = (mod as { default?: unknown }).default;
  if (typeof config !== 'object' || config === null) {
    throw new ConfigError(`${file} must \`export default defineConfig({ … })\``);
  }
  return { config, imports: [...entry.imports] };
}

/** What a watcher of this load follows, kept to tell the next load whether its folders changed. */
export function watching(
  file: string,
  {
    load,
    catalogs,
    imports,
  }: { load: Load | undefined; catalogs: ReadonlyArray<string>; imports: ReadonlyArray<string> },
): Pick<ResolvedConfig, 'watchFiles' | 'watchFolders' | 'watches'> {
  const watchFiles = [file, ...imports, ...catalogs];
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
    imports,
  });
  return {
    watchFiles,
    watchFolders: [...folders],
    watches: (f) => watchFiles.includes(f) || (folders.has(path.dirname(f)) && isCatalog(f)),
  };
}
