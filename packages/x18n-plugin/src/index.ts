import type { Plugin } from '@x18n/core';

import { configFinder } from './configs.ts';
import { placeholders } from './placeholders.ts';
import { accessorScanner } from './scanner.ts';
import type { Declared } from './types.ts';

export interface ParlaOptions {
  /** Hooks that take a list of namespaces and return `{ t }`. Default: both of Parla's. */
  readonly callees?: ReadonlyArray<string>;
  /** Parla configs whose namespaces x18n reads, relative to the root. Default: every `parla.config.ts` or `.mts`. */
  readonly configs?: ReadonlyArray<string>;
}

/** The x18n plugin: Parla's catalogs, `t.ns.key()` usages, and ICU and MF2 params. */
export default function parla(options: ParlaOptions = {}): Plugin {
  const declared: Declared = {
    functions: {},
    formats: new Map(),
    syntaxes: new Map(),
    markup: [],
    branchy: new Set(),
  };
  return {
    name: 'parla',
    enforce: 'pre',
    runtime: 'node',
    localeFinders: [configFinder(options.configs, declared)],
    scanners: [
      accessorScanner(new Set(options.callees ?? ['useParla', 'useParlaLoaded']), declared),
    ],
    placeholders: [placeholders(declared)],
  };
}
