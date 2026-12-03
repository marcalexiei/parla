import { mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import { build } from '../src/build.ts';
import type { BuildResult } from '../src/build.ts';

import { FORMATS } from './fixture-config.ts';

const dir = fileURLToPath(new URL('../../../.tmp/rebuild-test', import.meta.url));

function put(file: string, content: unknown): void {
  const target = path.join(dir, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content));
}

const chunk = (locale: string, ns: string): string =>
  readFileSync(path.join(dir, 'src/parla/messages', locale, `${ns}.js`), 'utf8');

/** Every message parsed, which the fixture's `counted` format records. */
const parsed = globalThis as { parlaRebuildTest?: Array<string> };

// Outside the config's folder, as a package's format is: importing the config again keeps it.
const format = path.join(dir, '../rebuild-test-format/counted.js');
const COUNTED = `${FORMATS}export const counted = { name: 'counted', parse: (source) => { globalThis.parlaRebuildTest.push(source); return icu.parse(source); } };\n`;

const clock = { age: 0 };
/** A config with `formats` as written; each write is a second newer, so it is imported again. */
function config(formats: string, settings: object = {}): void {
  put(
    'parla.config.ts',
    `import { counted } from '${pathToFileURL(format).href}';
export default { formats: ${formats}, locales: ['en', 'it'], sourceLocale: 'en', namespaces: { a: { format: 'counted', path: '{locale}/a.json' }, b: { format: 'counted', path: '{locale}/b.json' } }, ...${JSON.stringify(settings)} };\n`,
  );
  clock.age += 1;
  const at = new Date(Date.now() + clock.age * 1000);
  utimesSync(path.join(dir, 'parla.config.ts'), at, at);
}

/** A build, and what it parsed. */
async function rebuild(): Promise<{ result: BuildResult; sources: Array<string> }> {
  parsed.parlaRebuildTest = [];
  const result = await build({ cwd: dir });
  return { result, sources: parsed.parlaRebuildTest };
}

/** How many messages a build parses. */
async function parses(): Promise<number> {
  const { sources } = await rebuild();
  return sources.length;
}

const codes = ({ diagnostics }: BuildResult): Array<string> =>
  diagnostics.map((d) => `${d.code} ${d.namespace ?? ''} ${d.locale ?? ''}`);

describe('a rebuild', () => {
  beforeAll(() => {
    rmSync(dir, { recursive: true, force: true });
    rmSync(path.dirname(format), { recursive: true, force: true });
    mkdirSync(path.dirname(format), { recursive: true });
    writeFileSync(format, COUNTED);
    put('package.json', '{ "type": "module" }');
    put('en/a.json', { hello: 'Hello A', bye: 'Bye A' });
    // `bye` is missing: a warning the rebuilds must keep reporting.
    put('it/a.json', { hello: 'Ciao A' });
    put('en/b.json', { hello: 'Hello B' });
    put('it/b.json', { hello: 'Ciao B' });
    config('{ counted }');
  });

  // Each test rebuilds what the one before it left.
  it('compiles nothing when nothing changed, and reports the same', async () => {
    const first = await rebuild();
    expect(first.sources).toHaveLength(5);
    expect(codes(first.result)).toStrictEqual(['missing-translation a it']);
    const { result, sources } = await rebuild();
    expect(sources).toStrictEqual([]);
    expect(codes(result)).toStrictEqual(['missing-translation a it']);
    expect(result.written).toStrictEqual([]);
  });

  it('compiles the namespace whose catalog changed, and no other', async () => {
    put('it/b.json', { hello: 'Salve B' });
    const { result, sources } = await rebuild();
    expect(sources).toStrictEqual(['Hello B', 'Salve B']);
    expect(chunk('it', 'b')).toContain('Salve B');
    expect(chunk('it', 'a')).toContain('Ciao A');
    expect(codes(result)).toStrictEqual(['missing-translation a it']);
    expect(result.written.map((file) => path.relative(dir, file))).toStrictEqual([
      path.join('src/parla/messages/it/b.js'),
    ]);
  });

  it('compiles the namespace whose catalog is removed or back', async () => {
    const text = readFileSync(path.join(dir, 'it/b.json'), 'utf8');
    rmSync(path.join(dir, 'it/b.json'));
    const removed = await rebuild();
    expect(removed.sources).toStrictEqual(['Hello B']);
    expect(codes(removed.result)).toStrictEqual(['missing-translation a it', 'missing-file b it']);
    put('it/b.json', text);
    const back = await rebuild();
    expect(back.sources).toStrictEqual(['Hello B', 'Salve B']);
    expect(codes(back.result)).toStrictEqual(['missing-translation a it']);
  });

  it('reports a catalog that cannot be read, at each rebuild', async () => {
    const text = readFileSync(path.join(dir, 'it/b.json'), 'utf8');
    rmSync(path.join(dir, 'it/b.json'));
    mkdirSync(path.join(dir, 'it/b.json'));
    const unread = ['missing-translation a it', 'invalid-resource b it'];
    const first = await rebuild();
    expect(codes(first.result)).toStrictEqual(unread);
    const second = await rebuild();
    expect(second.sources).toStrictEqual(['Hello B']);
    expect(codes(second.result)).toStrictEqual(unread);
    rmSync(path.join(dir, 'it/b.json'), { recursive: true });
    put('it/b.json', text);
  });

  it('compiles every namespace when the config changes what they read', async () => {
    // `it` now borrows from `en` by design, so the missing `bye` is no warning.
    config('{ counted }', { fallbacks: { it: ['en'] } });
    const { result, sources } = await rebuild();
    expect(sources).toHaveLength(5);
    expect(codes(result)).toStrictEqual([]);
    await expect(parses()).resolves.toBe(0);
  });

  it('compiles every namespace when the config makes its format anew', async () => {
    config('{ counted: { ...counted } }', { fallbacks: { it: ['en'] } });
    await expect(parses()).resolves.toBe(5);
    await expect(parses()).resolves.toBe(0);
    config('{ counted: { ...counted } }', { fallbacks: { it: ['en'] } });
    await expect(parses()).resolves.toBe(5);
  });
});
