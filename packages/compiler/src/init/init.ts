import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { checkLocales } from '../config/checks.ts';
import { ConfigError } from '../config/config.ts';
import { CONFIG_FILES } from '../config/load.ts';

import { writeAgentRules } from './agents.ts';
import { detectProject } from './detect.ts';
import type { Project } from './detect.ts';

interface InitOptions {
  /** `mf2` or `icu`. */
  readonly format?: string | undefined;
  /** Comma-separated, the source locale first. */
  readonly locales?: string | undefined;
  /** The folder of the catalogs, relative to the config. */
  readonly catalogs?: string | undefined;
  /** `false` leaves `AGENTS.md` alone. */
  readonly agents?: boolean | undefined;
}

const FORMATS: Record<string, { readonly package: string; readonly hello: string }> = {
  mf2: { package: '@parlajs/format-mf2', hello: 'Hello, {$name}!' },
  icu: { package: '@parlajs/format-icu', hello: 'Hello, {name}!' },
};

const OUT_DIR = 'src/parla';
const IGNORED = /^(?:\*\*\/|\/)?src\/parla\/?$/;

interface Choices {
  /** The config's file name. */
  readonly config: string;
  readonly format: string;
  readonly locales: ReadonlyArray<string>;
  readonly catalogs: string;
  readonly agents: boolean;
}

/** The options, checked before anything is written. */
function choose(
  { format = 'mf2', locales = 'en', catalogs = 'locales', agents = true }: InitOptions,
  config: string,
): Choices {
  if (!Object.hasOwn(FORMATS, format)) {
    throw new ConfigError(`--format is mf2 or icu, not "${format}"`);
  }
  const list = locales.split(',').map((l) => l.trim());
  checkLocales({ locales: list, sourceLocale: list[0] ?? '', fallbacks: {} });
  const dir = catalogs.replace(/\/+$/, '');
  // The path lands in a string literal of the config.
  if (!/^[\w.-][\w./-]*$/.test(dir) || dir.split('/').includes('..')) {
    throw new ConfigError(`--catalogs takes a relative folder of letters, digits, ".", "_" or "-"`);
  }
  const inside = path.posix.relative(OUT_DIR, path.posix.normalize(dir));
  if (inside !== '..' && !inside.startsWith('../')) {
    throw new ConfigError(`--catalogs cannot be in ${OUT_DIR}, which holds generated files only`);
  }
  return { config, format, locales: list, catalogs: dir, agents };
}

const configModule = ({ format, locales, catalogs }: Choices): string =>
  `import { defineConfig } from '@parlajs/compiler';
import { ${format} } from '${FORMATS[format]?.package}';

export default defineConfig({
  locales: [${locales.map((l) => `'${l}'`).join(', ')}],
  sourceLocale: '${locales[0]}',
  outDir: '${OUT_DIR}',
  formats: { ${format} },
  namespaces: { common: { format: '${format}', path: '${catalogs}/{locale}/common.json' } },
});
`;

/** Adds `src/parla/` to `.gitignore`, unless it is there. */
function ignore(cwd: string): string {
  const file = path.join(cwd, '.gitignore');
  const text = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
  if (text?.split(/\r?\n/).some((line) => IGNORED.test(line.trim()))) {
    return '';
  }
  const before = text === undefined || text === '' || text.endsWith('\n') ? '' : '\n';
  writeFileSync(file, `${text ?? ''}${before}${OUT_DIR}/\n`);
  return `  ${text === undefined ? 'created' : 'updated'}  .gitignore: ${OUT_DIR}/`;
}

/** Writes the config, a catalog per locale, the ignore line and the agent rules; never a catalog that exists. */
function write(cwd: string, choices: Choices): Array<string> {
  writeFileSync(path.join(cwd, choices.config), configModule(choices));
  const lines = [`  created  ${choices.config}`];
  const hello = `${JSON.stringify({ hello: FORMATS[choices.format]?.hello }, null, 2)}\n`;
  for (const locale of choices.locales) {
    const file = `${choices.catalogs}/${locale}/common.json`;
    const target = path.join(cwd, file);
    if (existsSync(target)) {
      lines.push(`  kept     ${file}`);
    } else {
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, hello);
      lines.push(`  created  ${file}`);
    }
  }
  return [...lines, ignore(cwd), choices.agents ? writeAgentRules(cwd) : ''].filter(Boolean);
}

/** How the catalogs get built: by the Vite plugin, beside Next.js, or beside another bundler. */
function buildSteps(project: Project): Array<string> {
  const { framework, build } = project;
  if (project.vite) {
    const plugins = framework.plugin ? `parla(), ${framework.plugin}` : 'parla()';
    return [
      '  vite.config.ts',
      "    import { parla } from '@parlajs/compiler/vite';",
      `    plugins: [${plugins}]`,
      ...(build?.includes('tsc') && !build.includes('parla build')
        ? [
            '  package.json, as tsc reads src/parla/ before Vite writes it',
            `    "build": "parla build && ${build}"`,
          ]
        : []),
    ];
  }
  if (project.next) {
    return [
      '  package.json',
      // `&` runs nothing in the background on Windows, and leaves the watcher behind on Ctrl+C
      String.raw`    "dev": "parla build && concurrently -k \"parla build --watch\" \"next dev\""`,
      '    "build": "parla build && next build"',
    ];
  }
  return [
    '  parla build            before the bundler',
    '  parla build --watch    beside its dev server',
  ];
}

/** What is left to the user: installing, the Vite plugin, the first call. */
function next(project: Project, { format }: Choices): Array<string> {
  const { framework, add, dependencies } = project;
  const missing = (list: Array<string>): string =>
    list.filter((name) => !dependencies.has(name)).join(' ');
  const runtime = missing([...new Set([framework.adapter, '@parlajs/core'])]);
  const dev = missing([
    '@parlajs/compiler',
    FORMATS[format]?.package ?? '',
    ...(project.next ? ['concurrently'] : []),
  ]);
  return [
    '',
    'Next',
    ...(runtime ? [`  ${add.add} ${runtime}`] : []),
    ...(dev ? [`  ${add.dev} ${dev}`] : []),
    '',
    ...buildSteps(project),
    ...(framework.name === 'Svelte'
      ? [
          '  svelte.config.js, for useParla',
          '    compilerOptions: { experimental: { async: true } }',
        ]
      : []),
    '',
    "  import { common } from './parla/namespaces/common.js';",
    `  ${framework.load} → t.common.hello({ name: 'Ada' })`,
    `  ${framework.docs}`,
  ];
}

/** Runs `parla init` in `cwd`: what it wrote and what is left to do. */
export function init(cwd: string, options: InitOptions): Array<string> {
  const project = detectProject(cwd);
  if (!project) {
    throw new ConfigError(`No package.json in ${cwd}: run parla init in the app's folder`);
  }
  // Node reads a `.ts` as CommonJS unless the package says `"type": "module"`.
  const choices = choose(options, CONFIG_FILES[project.esm ? 0 : 1]);
  const existing = CONFIG_FILES.find((name) => existsSync(path.join(cwd, name)));
  if (existing) {
    throw new ConfigError(`${existing} exists: edit it instead`);
  }
  const { framework, vite, manager } = project;
  const bundler = (vite && 'Vite') || (project.next && 'Next.js') || 'no Vite';
  const header = [framework.name, bundler, manager, choices.format];
  return [
    `parla init: ${[...header, choices.locales.join(', ')].join(' · ')}`,
    ...write(cwd, choices),
    ...next(project, choices),
  ];
}
