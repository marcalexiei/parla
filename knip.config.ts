import type { KnipConfig } from 'knip';

export default {
  // knip has no CSS compiler (https://github.com/webpro-nl/knip/issues/945);
  // Starlight's `customCss` imports fonts this way
  compilers: {
    css: (text: string): string =>
      [...text.replaceAll(/\/\*[\s\S]*?\*\//g, '').matchAll(/@import\s+['"](?<id>[^'"]+)['"]/g)]
        .map(([, id]) => `import '${id}';`)
        .join('\n'),
  },
  vitest: {
    entry: ['tests/**/*.spec.{ts,tsx}'],
  },
  workspaces: {
    '.': {
      entry: ['scripts/*.ts', 'bench/*.bench.ts'],
    },
    'packages/*': {},
    site: {
      entry: ['parla.config.ts', 'src/content/docs/**/*.mdx'],
    },
    'packages/format-icu': {
      // the types of `@messageformat/parser` import `moo`; `skipLibCheck: false` needs them
      ignoreDependencies: ['@types/moo'],
    },
  },
} satisfies KnipConfig;
