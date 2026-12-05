import path from 'node:path';

import type { ErrorPayload, Logger, Plugin, ViteDevServer } from 'vite';

import { build } from './build.ts';
import type { BuildOptions, BuildResult } from './build.ts';
import { formatDiagnostics, unreported } from './diagnostics.ts';

export interface ParlaViteOptions extends Pick<BuildOptions, 'config'> {
  /** Folder holding the config. Defaults to Vite's root. */
  root?: string;
}

const overlay = (message: string, loc?: ErrorPayload['err']['loc']): ErrorPayload => ({
  type: 'error',
  err: { message, stack: '', plugin: 'parla', ...(loc && { id: loc.file, loc }) },
});

/** The catalog errors, as Vite's overlay shows them, the first one a link; undefined without any. */
function catalogErrors({ diagnostics, config }: BuildResult): ErrorPayload | undefined {
  const lines = formatDiagnostics(diagnostics, config.root)
    .filter(({ level }) => level === 'error')
    .map(({ line }) => line);
  const { file, line, column } = diagnostics.find((d) => d.level === 'error' && d.line) ?? {};
  const loc = file && line && column ? { file, line, column } : undefined;
  return lines.length > 0 ? overlay(lines.join('\n'), loc) : undefined;
}

/** Runs `parla build` on start and on every catalog change. */
export function parla(options: ParlaViteOptions = {}): Plugin {
  let root = process.cwd();
  let config: BuildResult['config'] | undefined;
  let isBuild = false;
  // `vite build --watch` keeps every message: a dev server beside it would write them back, and on.
  let prunes = false;
  let logger: Logger | undefined;
  // One plugin serves every environment and rebuild: each would repeat the same warnings.
  const fresh = unreported();
  // From a change until the build it starts has ended, in dev.
  let pending: PromiseWithResolvers<void> | undefined;
  // What the overlay shows in dev: the build leaves a broken message out, so the page would fail.
  let shown: ErrorPayload | undefined;

  const run = async (): Promise<BuildResult> => {
    const result = await build({ cwd: root, config: options.config, usage: prunes });
    ({ config } = result);
    for (const { level, line } of formatDiagnostics(
      fresh(result.diagnostics),
      result.config.root,
    )) {
      logger?.[level === 'error' ? 'error' : 'warn'](`[parla] ${line}`);
    }
    shown = catalogErrors(result);
    return result;
  };

  const settle = (): void => {
    pending?.resolve();
    pending = undefined;
  };

  const watched = (): Array<string> =>
    config ? [...config.watchFiles, ...config.watchFolders] : [];
  // where a pruned build beside the dev server writes, which may be outside Vite's root
  const served = (): Array<string> => {
    const outDir = isBuild ? undefined : config?.outDir;
    const locales = outDir === undefined ? [] : (config?.locales ?? []);
    return [...watched(), ...locales.map((l) => path.join(outDir ?? '', 'messages', l))];
  };

  return {
    name: 'parla',
    enforce: 'pre',
    configResolved(vite): void {
      root = options.root ? path.resolve(vite.root, options.root) : vite.root;
      isBuild = vite.command === 'build';
      prunes = isBuild && !vite.build.watch;
      ({ logger } = vite);
    },
    async buildStart(): Promise<void> {
      const result = await run();
      for (const f of served()) {
        this.addWatchFile(f);
      }
      if (isBuild && result.diagnostics.some((d) => d.level === 'error')) {
        this.error('parla: catalog errors, see above');
      }
    },
    resolveId: {
      filter: { id: /\b(?:namespaces\/|catalog\b)/ },
      // On a branch switch, a page may import a namespace the build is about to generate.
      async handler(): Promise<void> {
        await pending?.promise;
      },
    },
    configureServer(server: ViteDevServer): void {
      // a save that leaves the config as broken as before repeats nothing
      let failure: string | undefined;
      const rebuild = async (): Promise<void> => {
        const wasShown = shown !== undefined;
        try {
          const result = await run();
          failure = undefined;
          server.watcher.add(served());
          if (shown) {
            server.ws.send(shown);
          } else if (wasShown || result.written.length > 0) {
            server.ws.send({ type: 'full-reload' });
          }
        } catch (error) {
          const line = `parla: ${(error as Error).message}`;
          if (line !== failure) {
            server.config.logger.error(line);
          }
          failure = line;
          shown = overlay(line);
          server.ws.send(shown);
        }
      };
      // One build for files that change together, as on a branch switch.
      let timer: NodeJS.Timeout | undefined;
      let changes = 0;
      const rebuildAt = async (change: number): Promise<void> => {
        await rebuild();
        if (change === changes) {
          settle();
        }
      };
      const onChange = (file: string): void => {
        if (config?.watches(path.resolve(file))) {
          pending ??= Promise.withResolvers();
          changes += 1;
          clearTimeout(timer);
          timer = setTimeout(() => {
            void rebuildAt(changes);
          }, 50);
        }
      };
      server.httpServer?.on('close', () => {
        clearTimeout(timer);
        settle();
      });
      // A page that loads, or reloads as Vite sees the new chunk, has missed it.
      server.ws.on('connection', () => {
        if (shown) {
          server.ws.send(shown);
        }
      });
      for (const event of ['change', 'add', 'unlink'] as const) {
        server.watcher.on(event, onChange);
      }
    },
  };
}
