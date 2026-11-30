import { parla } from '@parlajs/compiler/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import { vocs } from 'vocs/vite';

import { feed } from './src/blog/feed.ts';

/** Settles what Vocs's own Vite config warns about. */
const vocsWarnings: Plugin = {
  name: 'parla-site:vocs-warnings',
  enforce: 'post',
  // Vocs's OpenAPI playground, 3.3 MB, which no page here loads
  config: () => ({ build: { chunkSizeWarningLimit: 3500 } }),
  configResolved({ environments }) {
    const output = environments['rsc']?.build.rolldownOptions.output;
    const splitting = Array.isArray(output) ? undefined : output?.codeSplitting;
    for (const group of typeof splitting === 'object' ? (splitting.groups ?? []) : []) {
      group.debugName ??= 'vocs.config';
    }
  },
};

export default defineConfig({ plugins: [parla(), react(), vocs(), feed(), vocsWarnings] });
