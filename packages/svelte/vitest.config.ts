import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineProject } from 'vitest/config';

export default defineProject({
  plugins: [svelte({ configFile: false, compilerOptions: { experimental: { async: true } } })],
  test: {
    environment: 'happy-dom',
    include: ['./tests/*.spec.ts'],
  },
  // Keep the condition in sync with `tsconfig.base.json#customConditions`.
  resolve: {
    conditions: ['@parlajs/source', 'browser', 'development'],
  },
  ssr: {
    resolve: {
      conditions: ['@parlajs/source', 'browser', 'development'],
    },
  },
});
