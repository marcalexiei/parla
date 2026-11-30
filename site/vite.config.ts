import { parla } from '@parlajs/compiler/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { vocs } from 'vocs/vite';

import { feed } from './src/blog/feed.ts';

export default defineConfig({ plugins: [parla(), react(), vocs(), feed()] });
