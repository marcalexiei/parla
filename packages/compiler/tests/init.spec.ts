import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { build } from '../src/build.ts';
import { runCommand } from '../src/command.ts';
import { AGENT_RULES } from '../src/init/agents.ts';
import { detectManager } from '../src/init/detect.ts';

const tmp = fileURLToPath(new URL('../../../.tmp/init-test', import.meta.url));
const repo = fileURLToPath(new URL('../../..', import.meta.url));

function put(file: string, content: unknown): void {
  const target = path.join(tmp, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
}

const read = (file: string): string => readFileSync(path.join(tmp, file), 'utf8');

async function parla(
  ...args: Array<string>
): Promise<{ code: number; out: Array<string>; err: Array<string> }> {
  const out: Array<string> = [];
  const err: Array<string> = [];
  const { code } = await runCommand(args, {
    cwd: tmp,
    log: (line) => {
      out.push(line);
    },
    error: (line) => {
      err.push(line);
    },
  });
  return { code, out, err };
}

const source = (name: string): string =>
  `'${pathToFileURL(path.join(repo, `packages/${name}/src/index.ts`)).href}'`;

// By path: a fixture under `.tmp/` resolves no workspace package by name.
const bySource = (config: string): string =>
  config
    .replace("'@parlajs/compiler'", source('compiler'))
    .replace(/'@parlajs\/(?<name>format-\w+)'/, (...[, name]: Array<string>) => source(name ?? ''));

describe('parla init', () => {
  beforeEach(() => {
    rmSync(tmp, { recursive: true, force: true });
  });

  it('writes the config, a catalog per locale and the ignore line, then says what is left', async () => {
    put('package.json', {
      type: 'module',
      dependencies: { react: '19' },
      devDependencies: { vite: '8' },
    });
    put('pnpm-lock.yaml', '');
    const { code, out, err } = await parla('init', '--locales', 'en,it');
    expect(err).toStrictEqual([]);
    expect(code).toBe(0);
    expect(out).toStrictEqual([
      'parla init: React · Vite · pnpm · mf2 · en, it',
      '  created  parla.config.ts',
      '  created  locales/en/common.json',
      '  created  locales/it/common.json',
      '  created  .gitignore: src/parla/',
      '  created  AGENTS.md',
      '',
      'Next',
      '  pnpm add @parlajs/react @parlajs/core',
      '  pnpm add -D @parlajs/compiler @parlajs/format-mf2',
      '',
      '  vite.config.ts',
      "    import { parla } from '@parlajs/compiler/vite';",
      '    plugins: [parla(), react()]',
      '',
      "  import { common } from './parla/namespaces/common.js';",
      "  useParla([common]) → t.common.hello({ name: 'Ada' })",
      '  https://parlajs.github.io/parla/adapters/react/',
    ]);
    expect(read('parla.config.ts')).toBe(`import { defineConfig } from '@parlajs/compiler';
import { mf2 } from '@parlajs/format-mf2';

export default defineConfig({
  locales: ['en', 'it'],
  sourceLocale: 'en',
  outDir: 'src/parla',
  formats: { mf2 },
  namespaces: { common: { format: 'mf2', path: 'locales/{locale}/common.json' } },
});
`);
    expect(JSON.parse(read('locales/it/common.json'))).toStrictEqual({ hello: 'Hello, {$name}!' });
    expect(read('.gitignore')).toBe('src/parla/\n');
    expect(read('AGENTS.md')).toBe(`${AGENT_RULES}\n`);
  });

  it.each(['mf2', 'icu'])('sets up a project that builds clean in %s', async (format) => {
    put('package.json', { dependencies: { '@parlajs/react': '0', react: '19' } });
    const { code, out } = await parla('init', '--format', format, '--locales', 'en,de');
    expect(code).toBe(0);
    // No `"type": "module"`: Node would read a `.ts` config as CommonJS.
    expect(out).toContain('  created  parla.config.mts');
    put('parla.config.mts', bySource(read('parla.config.mts')));
    const { diagnostics, config } = await build({ cwd: tmp, write: true });
    expect(diagnostics).toStrictEqual([]);
    expect(config.runtime).toBe('@parlajs/react');
    expect(read('src/parla/namespaces/common.d.ts')).toContain('hello(params: { name: ');
  });

  it('names what no framework, no Vite and npm need, leaving out what is installed', async () => {
    put('package.json', { devDependencies: { '@parlajs/compiler': '0' } });
    put('package-lock.json', '{}');
    const { out } = await parla('init', '--format', 'icu', '--catalogs', 'i18n/');
    expect(out[0]).toBe('parla init: no framework · no Vite · npm · icu · en');
    expect(out.slice(out.indexOf('Next'))).toStrictEqual([
      'Next',
      '  npm install @parlajs/core',
      '  npm install -D @parlajs/format-icu',
      '',
      '  parla build            before the bundler',
      '  parla build --watch    beside its dev server',
      '',
      "  import { common } from './parla/namespaces/common.js';",
      "  await parla.load([common]) → t.common.hello({ name: 'Ada' })",
      '  https://parlajs.github.io/parla/core/loading/',
    ]);
    expect(JSON.parse(read('i18n/en/common.json'))).toStrictEqual({ hello: 'Hello, {name}!' });
  });

  it('puts parla build before a build script that type-checks', async () => {
    put('package.json', {
      scripts: { build: 'tsc -b && vite build' },
      devDependencies: { vite: '8' },
    });
    const { out } = await parla('init');
    expect(out).toContain('  package.json, as tsc reads src/parla/ before Vite writes it');
    expect(out).toContain('    "build": "parla build && tsc -b && vite build"');
  });

  it('gives the scripts and the guide for Next.js', async () => {
    put('package.json', { dependencies: { next: '16', react: '19' } });
    put('package-lock.json', '{}');
    const { out } = await parla('init');
    expect(out[0]).toBe('parla init: React · Next.js · npm · mf2 · en');
    expect(out).toContain('  created  parla.config.mts');
    expect(out).toContain('  npm install -D @parlajs/compiler @parlajs/format-mf2 concurrently');
    expect(out.slice(out.indexOf('  package.json'))).toStrictEqual([
      '  package.json',
      String.raw`    "dev": "parla build && concurrently -k \"parla build --watch\" \"next dev\""`,
      '    "build": "parla build && next build"',
      '',
      "  import { common } from './parla/namespaces/common.js';",
      "  useParla([common]) → t.common.hello({ name: 'Ada' })",
      '  https://parlajs.github.io/parla/adapters/nextjs/',
    ]);
  });

  it('notes Svelte’s async option', async () => {
    put('package.json', { devDependencies: { svelte: '5', vite: '8' } });
    const { out } = await parla('init');
    expect(out).toContain('    plugins: [parla(), svelte()]');
    expect(out).toContain('    compilerOptions: { experimental: { async: true } }');
  });

  it('keeps a catalog that exists, and the ignore line once', async () => {
    put('package.json', {});
    put('locales/en/common.json', '{ "mine": "Mine" }');
    put('.gitignore', 'node_modules');
    const first = await parla('init');
    expect(first.out).toContain('  kept     locales/en/common.json');
    expect(first.out).toContain('  updated  .gitignore: src/parla/');
    expect(read('locales/en/common.json')).toBe('{ "mine": "Mine" }');
    expect(read('.gitignore')).toBe('node_modules\nsrc/parla/\n');

    rmSync(path.join(tmp, 'parla.config.mts'));
    put('.gitignore', '**/src/parla/\n');
    const second = await parla('init');
    expect(second.out.some((line) => line.includes('.gitignore'))).toBe(false);
    expect(read('.gitignore')).toBe('**/src/parla/\n');
  });

  it.each(['parla.config.ts', 'parla.config.mts'])(
    'refuses an existing %s, writing nothing',
    async (config) => {
      put('package.json', {});
      put(config, 'export default {};\n');
      const { code, out, err } = await parla('init');
      expect(code).toBe(1);
      expect(out).toStrictEqual([]);
      expect(err).toStrictEqual([`parla: ${config} exists: edit it instead`]);
      expect(read(config)).toBe('export default {};\n');
      expect(existsSync(path.join(tmp, 'locales'))).toBe(false);
      expect(existsSync(path.join(tmp, '.gitignore'))).toBe(false);
    },
  );

  it.each([
    [['init', '--format', 'po'], '--format is mf2 or icu, not "po"'],
    [['init', '--locales', 'en,pt_BR'], 'pt_BR'],
    [['init', '--locales', 'en,en'], 'listed twice'],
    [['init', '--catalogs', '/etc'], '--catalogs takes a relative folder'],
    [['init', '--catalogs', "it's"], '--catalogs takes a relative folder'],
    [['init', '--format', 'toString'], '--format is mf2 or icu, not "toString"'],
    [['init', '--catalogs', '../outside'], '--catalogs takes a relative folder'],
    [['init', '--catalogs', 'src/parla/locales'], '--catalogs cannot be in src/parla'],
    [['init', '--catalogs', './src/parla'], '--catalogs cannot be in src/parla'],
    [['init', '--watch'], '--watch works only with build'],
    [['init', '--strict'], '--strict does not work with init'],
    [['build', '--locales', 'en'], '--locales works only with init'],
    [['build', '--no-agents'], '--no-agents works only with init'],
    [['init', '--no-strict'], '--no-strict does not work with init'],
  ])('rejects %j', async (args, message) => {
    put('package.json', {});
    const { code, err } = await parla(...args);
    expect(code).toBe(1);
    expect(err.join('\n')).toContain(message);
    expect(existsSync(path.join(tmp, 'parla.config.ts'))).toBe(false);
    expect(existsSync(path.join(tmp, 'parla.config.mts'))).toBe(false);
  });

  it('appends its rules to AGENTS.md, once', async () => {
    put('package.json', { type: 'module' });
    put('AGENTS.md', '# App');
    const { out } = await parla('init');
    expect(out).toContain('  updated  AGENTS.md');
    expect(read('AGENTS.md')).toBe(`# App\n\n${AGENT_RULES}\n`);

    rmSync(path.join(tmp, 'parla.config.ts'));
    const again = await parla('init');
    expect(again.out.filter((line) => line.includes('AGENTS.md'))).toStrictEqual([]);
  });

  it('leaves AGENTS.md alone with --no-agents', async () => {
    put('package.json', {});
    const { out } = await parla('init', '--no-agents');
    expect(out.filter((line) => line.includes('AGENTS.md'))).toStrictEqual([]);
    expect(existsSync(path.join(tmp, 'AGENTS.md'))).toBe(false);
  });

  it('needs a package.json', async () => {
    mkdirSync(tmp, { recursive: true });
    const { code, err } = await parla('init');
    expect(code).toBe(1);
    expect(err[0]).toMatch(/^parla: No package\.json in .*: run parla init in the app's folder$/);
  });
});

describe(detectManager, () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // The root holds no lockfile, unlike any folder of this repo.
  it('takes the running manager without a lockfile, else npm', () => {
    vi.stubEnv('npm_config_user_agent', 'yarn/4.9.0 npm/? node/v24.0.0 darwin arm64');
    expect(detectManager('/')).toBe('yarn');
    vi.stubEnv('npm_config_user_agent', 'deno/2.0.0');
    expect(detectManager('/')).toBe('npm');
  });
});
