import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { ab, sides } from './sides.ts';
import type { Side } from './sides.ts';

declare module 'vitest' {
  interface TaskMeta {
    /** Read by `scripts/bench-summary.ts`. */
    gzip?: Record<string, number>;
  }
}

/** Bytes are deterministic, so this only leaves room for a deliberate addition. */
const SIZE_DELTA = 0.02;

/** Rewrites a catalog with one more space at its end, or one less, so a build reads it as changed. */
function touch(file: string): void {
  const text = readFileSync(file, 'utf8');
  writeFileSync(file, text.endsWith(' ') ? text.trimEnd() : `${text} `);
}

const catalogsOf = (side: Side): Array<string> =>
  readdirSync(path.join(side.dir, 'locales'), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.json'))
    .map((file) => path.join(side.dir, 'locales', file));

describe('compiler', () => {
  it('build a large catalog', async ({ bench }) => {
    await ab(
      bench,
      (side) => {
        const catalogs = catalogsOf(side);
        return async (): Promise<unknown> => {
          // Every catalog changed, so each is parsed and compiled: a rebuild reuses what did not.
          for (const file of catalogs) {
            touch(file);
          }
          return side.compiler.build({ cwd: side.dir });
        };
      },
      { prime: 3, iterations: 20 },
    );
  });

  it('rebuild after one catalog changes', async ({ bench }) => {
    await ab(
      bench,
      (side) => async (): Promise<unknown> => {
        touch(path.join(side.dir, 'locales/it/filler0.json'));
        return side.compiler.build({ cwd: side.dir });
      },
      { prime: 3, iterations: 20 },
    );
  });

  it('generated chunks, gzipped', ({ task }) => {
    const gzip = Object.fromEntries(sides.map((side) => [side.name, side.gzip]));
    task.meta.gzip = gzip;
    expect(gzip['branch']).toBeLessThanOrEqual((gzip['main'] ?? Infinity) * (1 + SIZE_DELTA));
  });

  it.for(['core', 'react'] as const)('%s runtime, minified and gzipped', (name, { task }) => {
    const gzip = Object.fromEntries(sides.map((side) => [side.name, side.runtime[name]]));
    task.meta.gzip = gzip;
    expect(gzip['branch']).toBeLessThanOrEqual((gzip['main'] ?? Infinity) * (1 + SIZE_DELTA));
  });
});
