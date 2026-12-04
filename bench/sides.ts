import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

import { expect } from 'vitest';
import type { Bench, BenchFn, BenchRunOptions } from 'vitest';

import type { build, formatDiagnostic } from '../packages/compiler/src/index.ts';
import type { Catalog, createParla, Namespace } from '../packages/core/src/index.ts';
import type { Loader, MessageModule } from '../packages/core/src/namespace.ts';

import { writeFixture } from './fixture.ts';
import { runtimeSizes } from './size.ts';

interface Core {
  readonly createParla: typeof createParla;
}

interface Compiler {
  readonly build: typeof build;
  readonly formatDiagnostic: typeof formatDiagnostic;
}

/** One checkout's packages, and the fixture its compiler built. */
export interface Side {
  readonly name: 'main' | 'branch';
  readonly core: Core;
  readonly compiler: Compiler;
  readonly dir: string;
  readonly catalog: Catalog;
  /**
   * What `load` takes for a namespace: its name on `main`, its object on the branch. Every chunk is
   * imported up front, so a load times Parla rather than the module loader.
   */
  readonly ns: (name: string) => Namespace;
  /** Gzipped bytes of every generated chunk. */
  readonly gzip: number;
  /** Gzipped bytes of the runtime an app ships, core alone and with React. */
  readonly runtime: Awaited<ReturnType<typeof runtimeSizes>>;
}

/** How much slower than `main` the branch's median may be before it fails. */
const DELTA = 0.25;

const repo = fileURLToPath(new URL('..', import.meta.url));

const importFrom = async <T>(file: string): Promise<T> =>
  (await import(pathToFileURL(file).href)) as T;

async function prepare(name: Side['name'], root: string): Promise<Side> {
  // The two cores are separate on purpose; without this the second warns about the first.
  Reflect.deleteProperty(globalThis, Symbol.for('parlajs.core'));
  const core = await importFrom<Core>(path.join(root, 'packages/core/src/index.ts'));
  const compiler = await importFrom<Compiler>(path.join(root, 'packages/compiler/src/index.ts'));

  const dir = path.join(repo, '.tmp/bench', name);
  writeFixture(dir, root);
  const { diagnostics } = await compiler.build({ cwd: dir });
  if (diagnostics.length > 0) {
    throw new Error(diagnostics.map((d) => compiler.formatDiagnostic(d)).join('\n'));
  }

  const out = path.join(dir, 'src/parla');
  // `main`'s catalog lists the loaders; the branch writes one object per namespace.
  const built = await importFrom<{
    catalog: Catalog & { namespaces?: Record<string, Record<string, Loader>> };
  }>(path.join(out, 'catalog.js'));
  const loaders = built.catalog.namespaces ?? {};
  if (!built.catalog.namespaces) {
    for (const file of readdirSync(path.join(out, 'namespaces')).filter((f) => f.endsWith('.js'))) {
      const mod = await importFrom<Record<string, Namespace>>(path.join(out, 'namespaces', file));
      for (const { name: key, load } of Object.values(mod)) {
        loaders[key] = load;
      }
    }
  }
  const namespaces: Record<string, Record<string, Loader>> = {};
  for (const [ns, perLocale] of Object.entries(loaders)) {
    const preloaded: Record<string, Loader> = {};
    for (const [locale, loader] of Object.entries(perLocale)) {
      const mod = await loader();
      preloaded[locale] = async (): Promise<MessageModule> => Promise.resolve(mod);
    }
    namespaces[ns] = preloaded;
  }
  const objects = new Map(
    Object.entries(namespaces).map(([key, load]) => [key, { name: key, load }]),
  );
  const ns = (key: string): Namespace =>
    built.catalog.namespaces ? (key as never) : (objects.get(key) as Namespace);

  let gzip = 0;
  for (const file of readdirSync(path.join(out, 'messages'), {
    recursive: true,
    encoding: 'utf8',
  })) {
    if (file.endsWith('.js')) {
      gzip += gzipSync(readFileSync(path.join(out, 'messages', file))).length;
    }
  }

  return {
    name,
    core,
    compiler,
    dir,
    catalog: { ...built.catalog, namespaces } as Catalog,
    ns,
    gzip,
    runtime: await runtimeSizes(root, dir),
  };
}

/** The branch, then `main` from the checkout `PARLA_BASE` points at, when it is set and builds. */
async function loadSides(): Promise<Array<Side>> {
  const branch = await prepare('branch', repo);
  const base = process.env['PARLA_BASE'];
  if (!base) {
    return [branch];
  }
  try {
    return [await prepare('main', path.resolve(base)), branch];
  } catch (error) {
    // An API change on the branch can leave `main` unable to run these benches.
    console.warn(`main skipped: ${(error as Error).message}`);
    return [branch];
  }
}

export const sides: Array<Side> = await loadSides();

/**
 * Benches `make(side)` for each side, and fails if the branch is more than `DELTA` slower than
 * `main`. Both sides share the call sites in `make`, so each is primed with the other's feedback.
 */
export async function ab(
  bench: Bench,
  make: (side: Side) => BenchFn | Promise<BenchFn>,
  options: BenchRunOptions & { prime?: number } = {},
): Promise<void> {
  const { prime = 100, ...run } = options;
  const fns: Array<[Side['name'], BenchFn]> = [];
  for (const side of sides) {
    try {
      fns.push([side.name, await make(side)]);
    } catch (error) {
      if (side.name === 'branch') {
        throw error;
      }
      console.warn(`main skipped: ${(error as Error).message}`);
    }
  }
  for (let i = 0; i < prime; i += 1) {
    for (const [, fn] of fns) {
      await fn();
    }
  }
  const [first, second] = fns.map(([name, fn]) => bench(name, fn));
  if (!first || !second) {
    await first?.run(run);
    return;
  }
  const result = await bench.compare(first, second, run);
  // The median, as a GC pause landing in one side moves the mean.
  const [main, branch] = [result.get('main').latency.p50, result.get('branch').latency.p50];
  expect(
    branch,
    `branch ${((branch / main - 1) * 100).toFixed(1)}% slower than main`,
  ).toBeLessThanOrEqual(main * (1 + DELTA));
}
