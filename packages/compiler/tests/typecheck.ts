import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../..', import.meta.url));

/** Type-checks `include` in `dir` as an app would: tsc's errors, or '' when there are none. */
export function typecheck(
  dir: string,
  {
    include = ['src'],
    skipLibCheck = false,
  }: { include?: Array<string>; skipLibCheck?: boolean } = {},
): string {
  const tsconfig = {
    compilerOptions: {
      strict: true,
      noEmit: true,
      module: 'preserve',
      moduleResolution: 'bundler',
      skipLibCheck,
      allowImportingTsExtensions: true,
      types: [],
      paths: {
        '@parlajs/core': [join(repo, 'packages/core/src/index.ts')],
        '@parlajs/react': [join(repo, 'packages/react/src/index.ts')],
        '@parlajs/solid': [join(repo, 'packages/solid/src/index.ts')],
        '@parlajs/svelte': [join(repo, 'packages/svelte/src/index.ts')],
        '@parlajs/vue': [join(repo, 'packages/vue/src/index.ts')],
        svelte: [join(repo, 'packages/svelte/node_modules/svelte/types/index.d.ts')],
        vue: [join(repo, 'packages/vue/node_modules/vue/dist/vue.d.mts')],
        'solid-js': [join(repo, 'packages/solid/node_modules/solid-js/types/index.d.ts')],
        react: [join(repo, 'packages/react/node_modules/@types/react/index.d.ts')],
      },
    },
    include,
  };
  writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(tsconfig, null, 2));
  // Not `.bin/tsc`, a shell script on Windows.
  const tsc = join(repo, 'node_modules/typescript/bin/tsc');
  return spawnSync(process.execPath, [tsc, '-p', join(dir, 'tsconfig.json')], {
    encoding: 'utf8',
  }).stdout;
}
