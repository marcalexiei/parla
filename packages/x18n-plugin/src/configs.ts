import { loadConfig } from '@parlajs/compiler';
import type { ResolvedConfig } from '@parlajs/compiler';

import { declare } from './declare.ts';
import { relative } from './paths.ts';
import type { Declared, Host, LocaleFinder } from './types.ts';

/**
 * Each catalog file under the namespace its parla config gives it, so `scopeAudit` may live in
 * `scope_audit.json`; `pre`, so these names win over a `resources` pattern matching the same file.
 */
export function configFinder(
  configs: ReadonlyArray<string> | undefined,
  declared: Declared,
): LocaleFinder {
  let loaded: Promise<Array<ResolvedConfig>> | undefined;
  const load = async (host: Host): Promise<Array<ResolvedConfig>> => {
    loaded ??= (async (): Promise<Array<ResolvedConfig>> => {
      const files =
        configs ??
        (await host.glob(['**/parla.config.{ts,mts}'], {
          ignore: ['**/node_modules/**'],
          gitignore: true,
        }));
      const all = await Promise.all(files.map(async (file) => loadConfig(host.root, file)));
      await declare(declared, {
        configs: all,
        readFile: async (path) => host.readFile(relative(host.root, path)),
      });
      return all;
    })();
    return loaded;
  };
  let resolved: Array<ResolvedConfig> = [];
  return {
    id: 'parla:configs',
    async find({ host }): ReturnType<LocaleFinder['find']> {
      resolved = await load(host);
      return resolved.flatMap((config) =>
        config.namespaces.flatMap((ns) =>
          config.locales.map((locale) => ({
            path: relative(host.root, ns.file(locale)),
            locale,
            namespace: ns.name,
          })),
        ),
      );
    },
    resolveNew({ locale, namespace }, { host }): string | undefined {
      const file = resolved
        .filter((config) => config.locales.includes(locale))
        .flatMap((config) => config.namespaces)
        .find((ns) => ns.name === namespace)
        ?.file(locale);
      return file === undefined ? file : relative(host.root, file);
    },
  };
}
