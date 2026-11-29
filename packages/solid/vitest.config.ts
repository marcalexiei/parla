import solid from '@solidjs/vite-plugin';
import { defineProject } from 'vitest/config';

export default defineProject({
  plugins: [solid()],
  test: {
    environment: 'happy-dom',
    include: ['./tests/*.spec.{ts,tsx}'],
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
