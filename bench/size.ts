import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { build, defaultClientConditions } from 'vite';
import type { Rolldown } from 'vite';

/** What an app imports from each package, as the docs' size figure counts it. */
const ENTRIES = {
  core: ['core', 'createParla'],
  react: ['react', 'createParla, ParlaProvider, useParla'],
} as const;

/** Gzipped bytes of each entry, bundled and minified from `root`'s sources, without React. */
export async function runtimeSizes(
  root: string,
  dir: string,
): Promise<Record<keyof typeof ENTRIES, number>> {
  const sizes = { core: 0, react: 0 };
  for (const [name, [pkg, names]] of Object.entries(ENTRIES) as Array<
    [keyof typeof ENTRIES, (typeof ENTRIES)[keyof typeof ENTRIES]]
  >) {
    const entry = path.join(dir, `size-${name}.js`);
    const source = path.join(root, 'packages', pkg, 'src/index.ts');
    writeFileSync(entry, `export { ${names} } from ${JSON.stringify(source)};\n`);
    const result = (await build({
      configFile: false,
      logLevel: 'silent',
      root,
      resolve: { conditions: ['@parlajs/source', ...defaultClientConditions] },
      build: {
        write: false,
        minify: true,
        // Not `lib`: it leaves an ES build's whitespace and names unminified.
        rolldownOptions: {
          input: entry,
          preserveEntrySignatures: 'strict',
          external: [/^react(?:\/|$)/],
        },
      },
    })) as Rolldown.RolldownOutput | Array<Rolldown.RolldownOutput>;
    sizes[name] = [result]
      .flat()
      .flatMap(({ output }) => output)
      .reduce((sum, file) => sum + (file.type === 'chunk' ? gzipSync(file.code).length : 0), 0);
  }
  return sizes;
}
