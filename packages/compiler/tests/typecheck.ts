import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../..', import.meta.url));

/**
 * Type-checks `include` in `dir` as an app would, or emits its declarations to `declarationsTo`, at
 * their paths from the repo: tsc's errors, or '' when there are none.
 */
export function typecheck(
  dir: string,
  {
    include = ['src'],
    skipLibCheck = false,
    declarationsTo,
  }: { include?: Array<string>; skipLibCheck?: boolean; declarationsTo?: string } = {},
): string {
  const tsconfig = {
    compilerOptions: {
      strict: true,
      ...(declarationsTo === undefined
        ? { noEmit: true }
        : {
            declaration: true,
            emitDeclarationOnly: true,
            outDir: declarationsTo,
            // `paths` reaches into the repo's sources
            rootDir: repo,
          }),
      module: 'preserve',
      moduleResolution: 'bundler',
      skipLibCheck,
      allowImportingTsExtensions: true,
      types: [],
      paths: {
        '@parlajs/core': [path.join(repo, 'packages/core/src/index.ts')],
        '@parlajs/react': [path.join(repo, 'packages/react/src/index.ts')],
        '@parlajs/solid': [path.join(repo, 'packages/solid/src/index.ts')],
        '@parlajs/svelte': [path.join(repo, 'packages/svelte/src/index.ts')],
        '@parlajs/vue': [path.join(repo, 'packages/vue/src/index.ts')],
        '@parlajs/format-icu': [path.join(repo, 'packages/format-icu/src/index.ts')],
        '@parlajs/format-mf2': [path.join(repo, 'packages/format-mf2/src/index.ts')],
        svelte: [path.join(repo, 'packages/svelte/node_modules/svelte/types/index.d.ts')],
        vue: [path.join(repo, 'packages/vue/node_modules/vue/dist/vue.d.mts')],
        'solid-js': [path.join(repo, 'packages/solid/node_modules/solid-js/types/index.d.ts')],
        react: [path.join(repo, 'packages/react/node_modules/@types/react/index.d.ts')],
      },
    },
    include,
  };
  writeFileSync(path.join(dir, 'tsconfig.json'), JSON.stringify(tsconfig, null, 2));
  // Not `.bin/tsc`, a shell script on Windows.
  const tsc = path.join(repo, 'node_modules/typescript/bin/tsc');
  return spawnSync(process.execPath, [tsc, '-p', path.join(dir, 'tsconfig.json')], {
    encoding: 'utf8',
  }).stdout;
}
