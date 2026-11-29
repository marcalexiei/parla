import { defineProject } from 'vitest/config';

export default defineProject({
  test: {
    environment: 'happy-dom',
    include: ['./tests/*.spec.{ts,tsx}'],
  },
  // Keep the condition in sync with `tsconfig.base.json#customConditions`.
  resolve: {
    conditions: ['@parlajs/source'],
    // Templates compile at runtime in the specs.
    alias: [{ find: /^vue$/, replacement: 'vue/dist/vue.esm-bundler.js' }],
  },
  ssr: {
    resolve: {
      conditions: ['@parlajs/source'],
    },
  },
});
