import { scanUsages, USAGE_EXTENSIONS } from '@parlajs/compiler/usage';
import type { Scanner } from '@x18n/core';

import type { Declared, Usage } from './types.ts';

/** Parla's `t.cart.items()` chains, which x18n's JS scanner does not read, as x18n's usages. */
export function accessorScanner(callees: ReadonlySet<string>, declared: Declared): Scanner {
  return {
    id: 'parla:accessor',
    extensions: [...USAGE_EXTENSIONS],
    scan(file): { usages: Array<Usage> } {
      const usages = scanUsages(file, callees).usages.map(
        ({ namespace, key, prefix, range, call }): Usage =>
          prefix
            ? {
                kind: 'accessor',
                namespace,
                // A `keyPrefix`, as x18n would write `raw` over the range on a rename, dot included; the
                // dot keeps `status` from reaching `statusText`.
                raw: '',
                keyPrefix: key ? `${key}.` : undefined,
                range,
                dynamic: 'prefix',
              }
            : {
                kind: 'accessor',
                namespace,
                raw: key,
                range,
                ...(call && {
                  expression: call.range,
                  // TypeScript checks such a select's params per key; x18n compares one flat list.
                  params: declared.branchy.has(`${namespace}:${key}`) ? undefined : call.params,
                }),
                dynamic: false,
              },
      );
      return { usages };
    },
  };
}
