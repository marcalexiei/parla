import { existsSync, watch } from 'node:fs';
import type { FSWatcher } from 'node:fs';
import path from 'node:path';

import type { ResolvedConfig } from './config/config.ts';

/** What to watch in each folder: the files, or for a folder not there yet, its name in its parent. */
function watchedNames(files: ReadonlyArray<string>): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const file of files) {
    let name = file;
    let dir = path.dirname(file);
    while (!existsSync(dir)) {
      name = dir;
      dir = path.dirname(dir);
    }
    out.set(dir, (out.get(dir) ?? new Set()).add(path.basename(name)));
  }
  return out;
}

interface Folders {
  /** Watches this config's files from now on; called after each build, as it may name new ones. */
  readonly follow: (config: ResolvedConfig) => void;
  readonly close: () => void;
  readonly size: () => number;
}

function watchFolders(changes: EventTarget): Folders {
  const watchers = new Map<string, FSWatcher>();
  let names = new Map<string, Set<string>>();
  let watched: ResolvedConfig | undefined;
  let closed = false;
  const start = (dir: string): FSWatcher =>
    watch(dir, (_, name) => {
      // a folder holds more than catalogs; `name` is null where the platform does not tell
      if (name === null || names.get(dir)?.has(name) || watched?.watches(path.join(dir, name))) {
        changes.dispatchEvent(new Event('change'));
      }
    });
  return {
    follow(config): void {
      // a build may end after `close`
      if (closed) {
        return;
      }
      names = watchedNames(config.watchFiles);
      // where a pruned build beside this one writes, so `watches` can tell
      for (const locale of config.locales) {
        const dir = path.join(config.outDir, 'messages', locale);
        if (existsSync(dir)) {
          names.set(dir, new Set());
        }
      }
      watched = config;
      for (const [dir, watcher] of watchers) {
        if (!names.has(dir)) {
          watcher.close();
          watchers.delete(dir);
        }
      }
      for (const dir of names.keys()) {
        if (!watchers.has(dir)) {
          watchers.set(dir, start(dir));
        }
      }
    },
    close(): void {
      closed = true;
      for (const watcher of watchers.values()) {
        watcher.close();
      }
    },
    // the catalogs' folders, not the chunks'
    size: () => [...names.values()].filter((set) => set.size > 0).length,
  };
}

/** Rebuilds after each change to what the last build's config watches, until `close`. */
export function rebuildOnChange(
  first: ResolvedConfig,
  {
    run,
    error,
  }: {
    run: () => Promise<{ readonly config: ResolvedConfig }>;
    error: (line: string) => void;
  },
): { readonly folders: number; readonly close: () => void } {
  const changes = new EventTarget();
  const folders = watchFolders(changes);
  let timer: NodeJS.Timeout | undefined;
  // a save that leaves the config as broken as before repeats nothing
  let failure: string | undefined;
  const rebuild = async (): Promise<void> => {
    try {
      const { config } = await run();
      folders.follow(config);
      failure = undefined;
    } catch (error_) {
      const line = `parla: ${(error_ as Error).message}`;
      if (line !== failure) {
        error(line);
      }
      failure = line;
    }
  };
  const schedule = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      void rebuild();
    }, 50);
  };
  changes.addEventListener('change', schedule);
  folders.follow(first);
  return {
    folders: folders.size(),
    close: (): void => {
      clearTimeout(timer);
      folders.close();
    },
  };
}
