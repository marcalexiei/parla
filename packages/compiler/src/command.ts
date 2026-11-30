import { existsSync, watch } from 'node:fs';
import type { FSWatcher } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';

import { build, formatDiagnostics, unreported } from './build.ts';
import type { ResolvedConfig } from './config.ts';

const HELP = `Usage: parla <command> [options]

Commands
  build    Compile catalogs into per-locale chunks and typed namespace objects
  check    Validate catalogs without writing anything

Options
  -c, --config <file>   Config file (default: parla.config.ts)
  -w, --watch           Rebuild on change (build)
      --strict          Treat warnings as errors
      --json            Print diagnostics as JSON (check)
  -h, --help`;

export interface CommandIO {
  readonly cwd: string;
  readonly log: (line: string) => void;
  readonly error: (line: string) => void;
}

export interface CommandRun {
  readonly code: number;
  /** Stops watching; a no-op unless `--watch`. */
  readonly close: () => void;
}

const done = (code: number): CommandRun => ({
  code,
  close: () => {
    // nothing to stop
  },
});

/** What to watch in each folder: the files, or for a folder not there yet, its name in its parent. */
function watchedNames(files: ReadonlyArray<string>): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const file of files) {
    let name = file;
    let dir = dirname(file);
    while (!existsSync(dir)) {
      name = dir;
      dir = dirname(dir);
    }
    out.set(dir, (out.get(dir) ?? new Set()).add(basename(name)));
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
      if (name === null || names.get(dir)?.has(name) || watched?.watches(join(dir, name))) {
        changes.dispatchEvent(new Event('change'));
      }
    });
  return {
    follow(config) {
      // a build may end after `close`
      if (closed) {
        return;
      }
      names = watchedNames(config.watchFiles);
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
    close() {
      closed = true;
      for (const watcher of watchers.values()) {
        watcher.close();
      }
    },
    size: () => watchers.size,
  };
}

/** Runs `parla <args>`: the exit code, and in watch mode the watchers that keep it running. */
export async function runCommand(
  args: ReadonlyArray<string>,
  { cwd, log, error }: CommandIO,
): Promise<CommandRun> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...args],
      allowPositionals: true,
      options: {
        config: { type: 'string', short: 'c' },
        watch: { type: 'boolean', short: 'w' },
        strict: { type: 'boolean' },
        json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error_) {
    error(`parla: ${(error_ as Error).message}`);
    return done(1);
  }
  const { values, positionals } = parsed;
  const [command] = positionals;
  if (values.help || !command || !['build', 'check'].includes(command)) {
    log(HELP);
    return done(values.help ? 0 : 1);
  }

  const write = command === 'build';
  const fresh = unreported();

  const run = async (): Promise<{ failed: boolean; config: ResolvedConfig }> => {
    const started = performance.now();
    const result = await build({ cwd, config: values.config, write });
    const { diagnostics, config } = result;
    const reports = formatDiagnostics(diagnostics);
    const errors = reports.filter((r) => r.level === 'error').length;
    const warnings = reports.length - errors;
    if (values.json) {
      log(JSON.stringify(diagnostics, null, 2));
    } else {
      for (const { line } of formatDiagnostics(fresh(diagnostics), config.root)) {
        log(line);
      }
      const ms = Math.round(performance.now() - started);
      const files = write ? ` · ${result.written.length} files written` : '';
      log(
        `parla ${command}: ${config.namespaces.length} namespaces × ${config.locales.length} locales · ${errors} errors · ${warnings} warnings · ${ms}ms${files}`,
      );
    }
    return {
      failed: errors > 0 || (Boolean(values.strict) && warnings > 0),
      config,
    };
  };

  let first;
  try {
    first = await run();
  } catch (error_) {
    error(`parla: ${(error_ as Error).message}`);
    return done(1);
  }
  const code = first.failed ? 1 : 0;
  if (!values.watch || !write) {
    return done(code);
  }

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
  folders.follow(first.config);
  log(`parla: watching ${folders.size()} folders`);
  return {
    code,
    close: () => {
      clearTimeout(timer);
      folders.close();
    },
  };
}
