import { defineConfig, mergeConfig } from 'vitest/config';

import root from './vitest.config.ts';

export default mergeConfig(
  root,
  defineConfig({
    test: {
      coverage: {
        enabled: true,
        // every source file, so one no test imports counts as uncovered rather than unseen
        include: ['packages/*/src/**/*.{ts,tsx}'],
        // runs only as a process
        exclude: ['packages/compiler/src/cli.ts'],
        // floors just under what each package reaches, so a drop fails CI
        thresholds: {
          'packages/core/src/**': { lines: 100, statements: 100, functions: 100, branches: 98 },
          'packages/react/src/**': { lines: 100, statements: 100, functions: 100, branches: 100 },
          'packages/svelte/src/**': { lines: 100, statements: 100, functions: 100, branches: 100 },
          'packages/vue/src/**': { lines: 100, statements: 100, functions: 100, branches: 100 },
          'packages/solid/src/**': { lines: 100, statements: 100, functions: 100, branches: 100 },
          'packages/compiler/src/**': { lines: 99, statements: 99, functions: 100, branches: 95 },
          'packages/format-icu/src/**': { lines: 98, statements: 98, functions: 100, branches: 96 },
          'packages/x18n-plugin/src/**': {
            lines: 98,
            statements: 98,
            functions: 100,
            branches: 92,
          },
          'packages/format-mf2/src/**': {
            lines: 100,
            statements: 100,
            functions: 100,
            branches: 100,
          },
        },
      },
    },
  }),
);
