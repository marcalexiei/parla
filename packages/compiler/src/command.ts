import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { ParseArgsConfig } from 'node:util';

import { build } from './build.ts';
import type { BuildResult } from './build.ts';
import { ConfigError } from './config/config.ts';
import type { ResolvedConfig } from './config/config.ts';
import { formatDiagnostics, unreported } from './diagnostics.ts';
import type { Diagnostic } from './diagnostics.ts';
import { init } from './init/init.ts';
import { rebuildOnChange } from './watch.ts';

const HELP = `Usage: parla <command> [options]

Commands
  build    Compile catalogs into per-locale chunks and typed namespace objects
  check    Validate catalogs without writing anything
  init     Write parla.config.ts, a catalog per locale, the .gitignore line and AGENTS.md

Options
  -c, --config <file>   Config file (default: parla.config.ts, then .mts)
  -w, --watch           Rebuild on change (build)
      --strict          Treat warnings as errors
      --json            Print diagnostics as JSON (check)
      --format <name>   mf2 or icu (init; default mf2)
      --locales <list>  Comma-separated, source first (init; default en)
      --catalogs <dir>  Catalog folder (init; default locales)
      --no-agents       Leave AGENTS.md alone (init)
  -v, --version
  -h, --help`;

/** `n word`, with an `s` unless n is 1. */
const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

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
  close: (): void => {
    // nothing to stop
  },
});

const ARGS = {
  allowPositionals: true,
  allowNegative: true,
  options: {
    config: { type: 'string', short: 'c' },
    watch: { type: 'boolean', short: 'w' },
    strict: { type: 'boolean' },
    json: { type: 'boolean' },
    format: { type: 'string' },
    locales: { type: 'string' },
    catalogs: { type: 'string' },
    agents: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
    version: { type: 'boolean', short: 'v' },
  },
} as const satisfies ParseArgsConfig;

type Parsed = ReturnType<typeof parseArgs<typeof ARGS>>;

/** The options of `parla`, or why they are wrong. */
function parse(args: ReadonlyArray<string>): Parsed | string {
  try {
    return parseArgs({ ...ARGS, args: [...args] });
  } catch (error) {
    return (error as Error).message;
  }
}

const INIT_ONLY = ['format', 'locales', 'catalogs', 'agents'] as const;
const NOT_INIT = ['config', 'strict', 'json'] as const;

/** Why a known command cannot run as given, or nothing. */
function misuse(
  command: string,
  { extra, values }: { extra: string | undefined; values: Parsed['values'] },
): string {
  if (extra !== undefined) {
    return `unexpected argument "${extra}"`;
  }
  if (values.watch && command !== 'build') {
    return '--watch works only with build';
  }
  // As typed: `false` comes only from `--no-…`.
  const flag = (name: keyof Parsed['values']): string =>
    `--${values[name] === false ? 'no-' : ''}${name}`;
  if (command === 'init') {
    const option = NOT_INIT.find((name) => values[name] !== undefined);
    return option ? `${flag(option)} does not work with init` : '';
  }
  const option = INIT_ONLY.find((name) => values[name] !== undefined);
  return option ? `${flag(option)} works only with init` : '';
}

function runInit({ cwd, log, error }: CommandIO, values: Parsed['values']): CommandRun {
  try {
    for (const line of init(cwd, values)) {
      log(line);
    }
    return done(0);
  } catch (error_) {
    error(`parla: ${(error_ as Error).message}`);
    return done(1);
  }
}

function reportFailure(
  thrown: unknown,
  { json, io }: { json: boolean | undefined; io: CommandIO },
): void {
  const { message } = thrown as Error;
  if (json && thrown instanceof ConfigError) {
    // A consumer parsing stdout gets a document either way.
    const diagnostic: Diagnostic = { level: 'error', code: 'invalid-config', message };
    io.log(JSON.stringify([diagnostic], null, 2));
  } else {
    io.error(`parla: ${message}`);
  }
}

function filesOf({ written, removed }: BuildResult): string {
  const gone = removed.length > 0 ? ` · ${removed.length} removed` : '';
  return ` · ${count(written.length, 'file')} written${gone}`;
}

const COMMANDS = new Set(['build', 'check', 'init']);

/** `--version`, `--help`, or the help after naming a command that is not one. */
function runInfo(
  command: string | undefined,
  { values, log, error }: { values: Parsed['values'] } & Omit<CommandIO, 'cwd'>,
): CommandRun {
  if (values.version) {
    // `../` from `src/` and from `build/` alike
    const { version } = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { version: string };
    log(version);
    return done(0);
  }
  if (command && !values.help) {
    error(`parla: unknown command "${command}"`);
  }
  log(HELP);
  return done(values.help ? 0 : 1);
}

/** Runs `parla <args>`: the exit code, and in watch mode the watchers that keep it running. */
export async function runCommand(
  args: ReadonlyArray<string>,
  { cwd, log, error }: CommandIO,
): Promise<CommandRun> {
  const parsed = parse(args);
  if (typeof parsed === 'string') {
    error(`parla: ${parsed}`);
    return done(1);
  }
  const { values, positionals } = parsed;
  const [command, extra] = positionals;
  if (values.version || values.help || !command || !COMMANDS.has(command)) {
    return runInfo(command, { values, log, error });
  }
  const problem = misuse(command, { extra, values });
  if (problem) {
    error(`parla: ${problem}`);
    return done(1);
  }
  if (command === 'init') {
    return runInit({ cwd, log, error }, values);
  }

  const write = command === 'build';
  const fresh = unreported();

  const run = async (): Promise<{ failed: boolean; config: ResolvedConfig }> => {
    const started = performance.now();
    const result = await build({ cwd, config: values.config, write, usage: !values.watch });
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
      const files = write ? filesOf(result) : '';
      log(
        `parla ${command}: ${count(config.namespaces.length, 'namespace')} × ${count(config.locales.length, 'locale')} · ${count(errors, 'error')} · ${count(warnings, 'warning')} · ${ms}ms${files}`,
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
    reportFailure(error_, { json: values.json, io: { cwd, log, error } });
    return done(1);
  }
  const code = first.failed ? 1 : 0;
  if (!values.watch) {
    return done(code);
  }

  const watcher = rebuildOnChange(first.config, { run, error });
  log(`parla: watching ${watcher.folders} folders`);
  return { code, close: watcher.close };
}
