import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { ConfigError, defineConfig } from '../src/config/config.ts';
import type { ResolvedConfig } from '../src/config/config.ts';
import { fallbackChain } from '../src/config/fallbacks.ts';
import { carrying, importConfig } from '../src/config/import.ts';
import { loadConfig } from '../src/config/load.ts';

import { typecheck } from './typecheck.ts';

const dir = fileURLToPath(new URL('../../../.tmp/config-test', import.meta.url));

async function configWith(config: object): Promise<ResolvedConfig> {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'parla.config.ts'), `export default ${JSON.stringify(config)};`);
  return loadConfig(dir);
}

const ns = (name: string): object => ({ [name]: { format: 'icu', path: 'l/{locale}.json' } });

describe(loadConfig, () => {
  it('accepts the names it writes files for', async () => {
    await expect(
      configWith({ locales: ['en', 'pt-BR', 'zh-Hant-TW'], namespaces: ns('admin_user.v2-beta') }),
    ).resolves.toBeDefined();
  });

  it.each(['../evil', 'a/b', String.raw`a\b`, '..', '.hidden', ''])(
    'rejects the namespace name %j, which would write outside outDir',
    async (name) => {
      await expect(configWith({ namespaces: ns(name) })).rejects.toThrow(ConfigError);
    },
  );

  it('rejects namespaces that differ only in case, one file on some disks', async () => {
    await expect(configWith({ namespaces: { ...ns('app'), ...ns('App') } })).rejects.toThrow(
      'Namespaces "app" and "App" differ only in case',
    );
  });

  it.each([
    ['EN-us', 'en-US'],
    ['zh-hant-tw', 'zh-Hant-TW'],
  ])('rejects the locale %j, not canonical', async (locale, canonical) => {
    await expect(configWith({ locales: ['en', locale] })).rejects.toThrow(
      `Locale "${locale}" is not canonical: write "${canonical}"`,
    );
    await expect(configWith({ locales: ['en'], fallbacks: { en: [locale] } })).rejects.toThrow(
      'is not canonical',
    );
  });

  it.each(['../en', 'en/x', '', 'en us'])('rejects the locale %j, not a tag', async (locale) => {
    await expect(configWith({ locales: [locale], sourceLocale: locale })).rejects.toThrow(
      /is not a locale tag/,
    );
  });

  it.each([
    { locales: ['en', 'pt_BR'] },
    { locales: ['en', 'pt-BR'], fallbacks: { pt_BR: ['en'] } },
    { locales: ['en'], fallbacks: { en: ['pt_BR'] } },
  ])('rejects the locale "pt_BR" in %j, as Intl does', async (config) => {
    await expect(configWith(config)).rejects.toThrow(
      'Locale "pt_BR" is not a locale tag: write "pt-BR"',
    );
  });

  it('rejects a locale listed twice', async () => {
    await expect(configWith({ locales: ['en', 'it', 'en'] })).rejects.toThrow(
      'Locale "en" is listed twice',
    );
  });

  it.each([
    ['not in locales', { pl: ['en'] }, '"fallbacks" lists "pl", which is not in locales'],
    ['unknown', { it: ['qaa'] }, '"it" falls back to "qaa", neither in locales nor known to Intl'],
  ])('rejects a fallback %s', async (_, fallbacks, message) => {
    await expect(configWith({ locales: ['en', 'it'], fallbacks })).rejects.toThrow(message);
  });

  it('rejects a fallback whose catalogs are not read', async () => {
    const at = path.join(dir, '..', 'config-test-catalogs');
    const config = {
      locales: ['en', 'it'],
      namespaces: { app: { format: 'icu', path: '../config-test-catalogs/{locale}.json' } },
    };
    rmSync(at, { recursive: true, force: true });
    mkdirSync(at, { recursive: true });
    writeFileSync(path.join(at, 'fr.json'), '{}');
    await expect(configWith({ ...config, fallbacks: { it: ['fr'] } })).rejects.toThrow(
      '"it" falls back to "fr", whose catalogs are not read: add it to locales',
    );
    await expect(configWith({ ...config, fallbacks: { it: ['de'] } })).resolves.toBeDefined();
  });

  it('falls back to every parent of a locale', async () => {
    const locales = ['en', 'zh', 'zh-Hant', 'zh-Hant-TW', 'zh-Hant-HK'];
    const fallbacks = { 'zh-Hant-HK': ['zh-Hant-TW'] };
    const config = await configWith({ locales, fallbacks });
    expect(locales.map((l) => fallbackChain(config, l))).toStrictEqual([
      [],
      ['en'],
      ['zh', 'en'],
      ['zh-Hant', 'zh', 'en'],
      ['zh-Hant-TW', 'zh-Hant', 'zh', 'en'],
    ]);
  });

  it.each([
    ['src', 'src/messages/{locale}/app.json'],
    ['.', '..locales/{locale}/app.json'],
    ['src/parla', '{locale}/../src/parla/{locale}.json'],
  ])('rejects the outDir %j over the catalogs %j', async (outDir, catalogs) => {
    await expect(
      configWith({ outDir, namespaces: { app: { format: 'icu', path: catalogs } } }),
    ).rejects.toThrow('Namespace "app" has its catalogs in outDir');
  });

  it.each(['src/parla-locales/{locale}.json', '../{locale}.json'])(
    'accepts the catalogs %j beside outDir',
    async (catalogs) => {
      await expect(
        configWith({ namespaces: { app: { format: 'icu', path: catalogs } } }),
      ).resolves.toBeDefined();
    },
  );

  it('reads TypeScript, and an edit on the next load', async () => {
    await configWith({ locales: ['en'] });
    writeFileSync(
      path.join(dir, 'parla.config.ts'),
      "const locales: Array<string> = ['en', 'it'];\nexport default { locales };\n",
    );
    const config = await loadConfig(dir);
    expect(config.locales).toStrictEqual(['en', 'it']);
  });

  // In a process of its own: here Vite, not Node, resolves what the config imports.
  it('reloads and watches a module the config imports, and what that one imports', async () => {
    await configWith({});
    const put = (file: string, code: string): void => {
      writeFileSync(path.join(dir, file), code);
    };
    put('parla.config.ts', "import { locales } from './shared.ts';\nexport default { locales };\n");
    put('shared.ts', "export { locales } from './deep.ts';\n");
    put('deep.ts', "export const locales = ['en'];\n");
    put(
      'run.ts',
      `import { writeFileSync } from 'node:fs';
import { loadConfig } from ${JSON.stringify(new URL('../src/config/load.ts', import.meta.url).href)};
const first = await loadConfig(import.meta.dirname);
writeFileSync(import.meta.dirname + '/deep.ts', "export const locales = ['en', 'it'];\\n");
const second = await loadConfig(import.meta.dirname);
console.log(JSON.stringify([first.locales, second.locales, first.watchFiles]));
`,
    );
    const out = execFileSync(process.execPath, [path.join(dir, 'run.ts')], { encoding: 'utf8' });
    expect(JSON.parse(out)).toStrictEqual([
      ['en'],
      ['en', 'it'],
      ['parla.config.ts', 'shared.ts', 'deep.ts'].map((file) => path.join(dir, file)),
    ]);
  });

  it('carries the query only to files in the config’s folder, outside node_modules', () => {
    const root = path.join(dir, 'app');
    const imports = new Set<string>();
    const resolve = carrying(new Map([['?t=1&v=0&c=0', { root, imports }]]));
    const from = (parent: string, target: string): string =>
      resolve(target, { parentURL: parent, conditions: [], importAttributes: {} }, (url) => ({
        url,
      })).url;
    const url = (file: string): string => pathToFileURL(path.join(root, file)).href;
    const config = `${url('parla.config.ts')}?t=1&v=0&c=0`;
    expect(from(config, url('shared.ts'))).toBe(`${url('shared.ts')}?t=1&v=0&c=0`);
    expect(from(config, url('node_modules/pkg/index.js'))).toBe(url('node_modules/pkg/index.js'));
    expect(from(config, url('../other/shared.ts'))).toBe(url('../other/shared.ts'));
    expect(from(config, 'node:fs')).toBe('node:fs');
    expect(from(config, `${url('raw.ts')}?raw`)).toBe(`${url('raw.ts')}?raw`);
    // Another module's import, and another config's.
    expect(from(url('main.ts'), url('shared.ts'))).toBe(url('shared.ts'));
    expect(from(`${url('main.ts')}?t=2&v=0&c=1`, url('shared.ts'))).toBe(url('shared.ts'));
    expect(from(undefined as never, url('shared.ts'))).toBe(url('shared.ts'));
    expect([...imports]).toStrictEqual([path.join(root, 'shared.ts')]);
  });

  it('loads the config anew when a module it imported has a newer mtime, even one now gone', async () => {
    await configWith({ locales: ['en'] });
    const file = path.join(dir, 'parla.config.ts');
    const shared = path.join(dir, 'shared.ts');
    writeFileSync(shared, '');
    const load = { version: 0, names: new Map<string, string>(), list: (): string => '' };
    const before = await importConfig(file, { ...load, imports: [] });
    writeFileSync(file, "export default { locales: ['en', 'it'] };");
    // The config's own mtime, pinned: only the import's can tell.
    const { atime, mtime } = statSync(file);
    utimesSync(file, atime, new Date(mtime.getTime() - 60_000));
    utimesSync(shared, atime, new Date(mtime.getTime() - 60_000));
    const pinned = { ...load, imports: [shared, path.join(dir, 'gone.ts')] };
    const stale = await importConfig(file, pinned);
    utimesSync(shared, atime, mtime);
    const fresh = await importConfig(file, pinned);
    expect([before, stale, fresh].map(({ config }) => config.locales)).toStrictEqual([
      ['en'],
      ['en', 'it'],
      ['en', 'it'],
    ]);
    expect(fresh.config).not.toBe(stale.config);
  });

  it.each([
    [{ locales: ['it'] }, 'sourceLocale "en" is not in locales'],
    [{ namespaces: { app: { format: 'icu', path: 'app.json' } } }, 'path must contain {locale}'],
  ])('rejects %j', async (config, message) => {
    await expect(configWith(config)).rejects.toThrow(message);
  });

  it('types a config without changing it', () => {
    const config = { locales: ['en'] };
    expect(defineConfig(config)).toBe(config);
  });

  it('types a format as a key of formats', () => {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const from = (file: string): string =>
      path.relative(dir, fileURLToPath(new URL(file, import.meta.url))).replaceAll(path.sep, '/');
    writeFileSync(
      path.join(dir, 'configs.ts'),
      `import { defineConfig } from '${from('../src/config/config.ts')}';
import { icu } from '${from('../../format-icu/src/index.ts')}';
import { mf2 } from '${from('../../format-mf2/src/index.ts')}';
const path = 'l/{locale}.json';
const shout = { name: 'shout', parse: mf2.parse };
defineConfig({ locales: ['en'] });
defineConfig({ formats: { icu, mf2 }, namespaces: { a: { format: 'icu', path }, b: { format: 'mf2', path } } });
defineConfig({ formats: { icu, shout }, namespaces: { a: { format: 'shout', path }, b: { format: 'icu', path } } });
defineConfig({ formats: { icu: { ...icu, parseFile: JSON.parse } }, namespaces: { a: { format: 'icu', path } } });
// @ts-expect-error a typo
defineConfig({ formats: { icu }, namespaces: { a: { format: 'icuu', path } } });
// @ts-expect-error a format the config does not list
defineConfig({ formats: { icu }, namespaces: { a: { format: 'mf2', path } } });
// @ts-expect-error no formats
defineConfig({ namespaces: { a: { format: 'icu', path } } });
`,
    );
    expect(typecheck(dir, { include: ['configs.ts'] })).toBe('');
  });

  it.each([
    [{ sourceLocal: 'en' }, '"sourceLocal" is no option: did you mean "sourceLocale"?'],
    [{ outdir: 'out' }, '"outdir" is no option: did you mean "outDir"?'],
    [{ fallback: {} }, '"fallback" is no option: did you mean "fallbacks"?'],
    [{ translations: {} }, '"translations" is no option: known: locales, sourceLocale,'],
    [{ locales: 'en' }, '"locales" must be an array of locale tags'],
    [
      { functions: { up: 'text' } },
      `"functions" must be an object of 'string', 'number', 'date', 'list'`,
    ],
    [
      { namespaces: { app: { format: 'icu', paths: 'l/{locale}.json' } } },
      'Namespace "app": "paths" is no option: did you mean "path"?',
    ],
    [{ namespaces: { app: { format: 'icu' } } }, 'Namespace "app": "path" is missing'],
    [{ namespaces: { app: 'l/{locale}.json' } }, 'Namespace "app": must be { format, path }'],
  ])('checks keys and shapes: %j', async (config, message) => {
    const failed = configWith(config);
    await expect(failed).rejects.toThrow(message);
    await expect(failed).rejects.toBeInstanceOf(ConfigError);
  });

  it('explains a config file that is not there', async () => {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const failed = loadConfig(dir, 'missing.ts');
    await expect(failed).rejects.toThrow(`No missing.ts in ${dir}`);
    await expect(failed).rejects.toBeInstanceOf(ConfigError);
  });

  it('explains a folder without a config', async () => {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    await expect(loadConfig(dir)).rejects.toThrow(`No parla.config.ts in ${dir}`);
  });

  it('explains a config without a default export', async () => {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'parla.config.ts'), 'export const locales = ["en"];\n');
    await expect(loadConfig(dir)).rejects.toThrow(/must `export default defineConfig/);
  });

  it('names a config that throws, as a ConfigError', async () => {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'parla.config.ts');
    writeFileSync(file, 'throw new Error("boom");\n');
    const failed = loadConfig(dir);
    await expect(failed).rejects.toThrow(`Cannot load ${file}: boom`);
    await expect(failed).rejects.toBeInstanceOf(ConfigError);
  });
});
