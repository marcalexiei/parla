import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { beforeEach, describe, expect, it } from 'vitest';

import { build } from '../src/build.ts';
import type { BuildResult } from '../src/build.ts';
import { runCommand } from '../src/command.ts';
import { scanUsages } from '../src/usage/scan.ts';
import { isUsed } from '../src/usage/used.ts';

import { FORMATS } from './fixture-config.ts';

const dir = fileURLToPath(new URL('../../../.tmp/usage-test', import.meta.url));
const format = path.join(dir, '../usage-test-format/counted.js');
// Outside the config's folder, so importing the config again keeps the same format object.
const COUNTED = `${FORMATS}export const counted = { name: 'counted', parse: (source) => { globalThis.parlaUsageTest.push(source); return icu.parse(source); } };\n`;
const parsed = globalThis as { parlaUsageTest?: Array<string> };

function put(file: string, content: unknown): void {
  const target = path.join(dir, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content));
}

const read = (file: string): string => readFileSync(path.join(dir, 'src/parla', file), 'utf8');

function config(usage: object): void {
  put(
    'parla.config.ts',
    `import { counted } from '${pathToFileURL(format).href}';
export default { formats: { counted }, locales: ['en', 'it'], namespaces: { a: { format: 'counted', path: '{locale}/a.json' }, b: { format: 'counted', path: '{locale}/b.json' } }, usage: ${JSON.stringify(usage)} };\n`,
  );
}

const APP = `import { a } from './parla/namespaces/a.js';
import { b } from './parla/namespaces/b.js';

export function App({ code }: { code: 'x' | 'y' }) {
  const { t } = useParla([a, b]);
  return t.a.title() + t.a.errors[code]({ n: 1 }) + t.b.hello();
}
`;

const IMPORTS = `import { a } from './parla/namespaces/a.js';
import { b } from './parla/namespaces/b.js';
`;

const escaped = (text: string, callees?: ReadonlySet<string>): Array<string> => [
  ...scanUsages({ path: 'a.tsx', text: `${IMPORTS}${text}` }, callees).escaped,
];

/** The keys a file reads, called or not, and what it escapes. */
function scanned(file: string, text: string): { keys: Array<string>; escaped: Array<string> } {
  const scan = scanUsages({ path: file, text });
  return {
    keys: [...new Set(scan.usages.filter(({ key }) => key).map(({ key }) => key))],
    escaped: [...scan.escaped],
  };
}

const VUE_SCRIPT = `<script setup lang="ts">
import { a } from './parla/namespaces/a.js';
const { t } = useParla([a]);
</script>
`;

/** Each text's escaped namespaces, by text, so a failure names it. */
const escapedEach = (texts: Array<string>): Record<string, Array<string>> =>
  Object.fromEntries(texts.map((text) => [text, escaped(text)]));

const unused = ({ diagnostics }: BuildResult): Array<string> =>
  diagnostics.filter((d) => d.code === 'unused-key').map((d) => `${d.namespace}:${d.key}`);

/** A build, and the messages it compiled. */
async function rebuild(usage = true): Promise<{ result: BuildResult; sources: Array<string> }> {
  parsed.parlaUsageTest = [];
  const result = await build({ cwd: dir, usage });
  return { result, sources: parsed.parlaUsageTest };
}

function fixture(): void {
  rmSync(dir, { recursive: true, force: true });
  rmSync(path.dirname(format), { recursive: true, force: true });
  mkdirSync(path.dirname(format), { recursive: true });
  writeFileSync(format, COUNTED);
  put('package.json', '{ "type": "module" }');
  for (const locale of ['en', 'it']) {
    put(`${locale}/a.json`, {
      title: `Title ${locale}`,
      gone: `Gone {n, number, ::currency/EUR} ${locale}`,
      errors: { x: 'X {n}', y: 'Y {n}' },
      extra: { p: `P ${locale}` },
    });
    put(`${locale}/b.json`, { hello: `Hello ${locale}`, bye: `Bye ${locale}` });
  }
  put('src/App.tsx', APP);
  put('src/skipped/Other.tsx', APP.replace('t.b.hello()', 't.b.bye()'));
}

describe(scanUsages, () => {
  beforeEach(fixture);

  it('finds calls, groups read by a key chosen at run time, and namespaces passed on', () => {
    const { usages } = scanUsages({
      path: 'a.tsx',
      text: `import { a } from './parla/namespaces/a.js';
const { t } = useParla([a]);
t.a.title({ n: 1 });
t.a.errors[code]();
show(t.a);`,
    });
    expect(
      usages.map(({ key, prefix, call }) => [key, prefix, call?.params ?? null]),
    ).toStrictEqual([
      ['title', false, ['n']],
      ['errors', true, null],
      ['', true, null],
    ]);
  });

  it('finds namespaces read where it cannot follow', () => {
    expect(escaped('const { t } = useParla([a]);\nt.a.title();')).toStrictEqual([]);
    expect(escaped('const list = [a];\nuseParla(list);')).toStrictEqual(['a']);
    expect(escaped('const { t } = useParla([a, b]);\nshow(t);')).toStrictEqual(['a', 'b']);
    expect(escaped('const parla = useParla([a]);\nshow(parla.t);')).toStrictEqual(['a']);
    expect(escaped('const parla = useParla([a]);\nparla.t.a.title();')).toStrictEqual([]);
    expect(escaped('const parla = useParla([a]);\nshow(parla, parla.ready);')).toStrictEqual(['a']);
    expect(
      escaped('let later;\n(0, useParla)([a]);\nuseParla();\nconst { t } = useParla([b, , b]);'),
    ).toStrictEqual(['a', 'b']);
    expect(escaped('const { t } = useT([a]);\nt.a.title();')).toStrictEqual(['a']);
    expect(escaped('const { t } = useT([a]);\nt.a.title();', new Set(['useT']))).toStrictEqual([]);
    expect(escaped("import * as all from './parla/namespaces/c.js';")).toStrictEqual(['c']);
    expect(escaped("export { c } from './parla/namespaces/c';")).toStrictEqual(['c']);
    expect(escaped("await import('./parla/namespaces/c.js');")).toStrictEqual(['c']);
    expect(escaped("export * from './parla/namespaces/c.js';")).toStrictEqual(['c']);
  });

  it('finds a load whose result goes where it cannot follow', () => {
    const passedOn = [
      'export const getT = () => parla.load([a]);',
      'export const t = await parla.load([a]);',
      'const t = use(parla.load([a]));',
      'parla.load([a]).then(setT);',
      'useParla([a]).t.a.title();',
      'let t;\nt = await parla.load([a]);',
      'const [t] = await Promise.all([parla.load([a])]);',
      'const { t: { a: m } } = useParla([a]);',
      'const p = parla.load([a]);\nshow(p);',
      'const p = parla.load([a]);\np.then(setT);',
      'const t = await parla.load([a, common]);\nt.a.title();',
      'const t = await parla.load([a, ...more]);\nt.a.title();',
      'function C({ list = [a] }) {\n  const { t } = useParla(list);\n}',
      'function f(t = parla.loaded([a])) {\n  return t.a.title();\n}',
      'const t = parla.loaded([a]);\nfunction C({ m = t }) {\n  return m.a.title();\n}',
    ];
    const followed = [
      'parla.load([a]).then((t) => t.a.title());',
      'const p = parla.load([a]);\np.then((t) => t.a.title());',
      'const p = parla.load([a]);\nconst t = await p;\nt.a.title();',
    ];
    expect(escapedEach(passedOn)).toStrictEqual(
      Object.fromEntries(passedOn.map((text) => [text, ['a']])),
    );
    expect(escapedEach(followed)).toStrictEqual(
      Object.fromEntries(followed.map((text) => [text, []])),
    );
  });

  it('tells apart a `t` per block of one function', () => {
    const { usages } = scanUsages({
      path: 'a.ts',
      text: `${IMPORTS}async function render(k) {
  if (k) {
    const t = await parla.load([a]);
    return t.a.title();
  }
  const t = await parla.load([b]);
  return t.b.hello();
}`,
    });
    expect(usages.map(({ namespace, key }) => `${namespace}:${key}`)).toStrictEqual([
      'a:title',
      'b:hello',
    ]);
  });

  it('reads JSX in a .js file, and every Vue directive', () => {
    expect(
      scanned('App.js', `${IMPORTS}const { t } = useParla([a]);\nconst p = <p>{t.a.inJs()}</p>;`),
    ).toStrictEqual({ keys: ['inJs'], escaped: [] });
    const template = `<template>
  <p v-tooltip="t.a.tip()" :title='t.a.single()' :class="{ 'is-on': t.a.on() }">{{ t.a.title() }}</p>
  <li v-for="s of t.a.steps" :key="s">{{ s }}</li>
</template>`;
    expect(scanned('A.vue', `${VUE_SCRIPT}${template}`)).toStrictEqual({
      keys: ['tip', 'single', 'on', 'title', 'steps'],
      escaped: [],
    });
  });

  it('reads scripts in TSX or with a generic, and object literals in markup', () => {
    const generic = VUE_SCRIPT.replace(
      'lang="ts"',
      'lang="ts" generic="T extends Record<string, number>"',
    );
    expect(scanned('A.vue', `${generic}<template>{{ t.a.title() }}</template>`).keys).toStrictEqual(
      ['title'],
    );
    const tsx = VUE_SCRIPT.replace('lang="ts"', 'lang="tsx"').replace(
      '</script>',
      'const b = <b />;\n</script>',
    );
    expect(scanned('A.vue', `${tsx}<template>{{ t.a.title() }}</template>`).keys).toStrictEqual([
      'title',
    ]);
    const svelte = VUE_SCRIPT.replace(' setup lang="ts"', '');
    expect(
      scanned('A.svelte', `${svelte}<div style={{ a: 1, b: 2 }}>{t.a.title()}</div>{t.a.next()}`),
    ).toStrictEqual({ keys: ['title', 'next'], escaped: [] });
  });

  it('keeps whole what a file names where the parser gave up', () => {
    expect(
      scanned('A.vue', `${VUE_SCRIPT}<template><p @click="n = 1; t.a.go()" /></template>`),
    ).toStrictEqual({ keys: [], escaped: ['a'] });
    expect(
      scanned('A.ts', `${IMPORTS}const { t } = useParla([a]);\nt.a.title(;`).escaped,
    ).toStrictEqual(['a', 'b']);
  });
});

describe(isUsed, () => {
  it('counts a key read through one of its members', () => {
    const used = {
      keys: new Set(['title.bind', 'a.b.call']),
      prefixes: new Set<string>(),
      escaped: false,
    };
    expect(['title', 'a', 'a.b', 'other', 'titl'].map((key) => isUsed(used, key))).toStrictEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });
});

describe('usage', () => {
  beforeEach(fixture);

  it('reports keys no listed source reads, keeping a group read by a key chosen at run time', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'] });
    const { result } = await rebuild();
    expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p', 'b:bye']);
    const gone = result.diagnostics.find((d) => d.code === 'unused-key');
    expect(gone).toMatchObject({ locale: 'en', line: 1, file: path.join(dir, 'en/a.json') });
    expect(read('messages/en/a.js')).toContain('Gone');
  });

  it('leaves them out of a build with prune, and keeps them in the types', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], prune: true });
    const { result } = await rebuild();
    expect(result.diagnostics.find((d) => d.code === 'unused-key')?.message).toBe(
      'no source in usage reads it, so the build leaves it out',
    );
    for (const locale of ['en', 'it']) {
      const chunk = read(`messages/${locale}/a.js`);
      expect(chunk).toContain(`Title ${locale}`);
      expect(chunk).toContain('X ');
      expect(chunk).not.toContain('Gone');
      // Its number format's options, a constant, go with it.
      expect(chunk).not.toContain('EUR');
      expect(chunk).not.toContain('extra');
    }
    expect(read('messages/en/b.js')).not.toContain('Bye');
    expect(read('namespaces/a.d.ts')).toContain('gone');
  });

  it('keeps every key when a watcher builds, or `build()` is not given `usage`', async () => {
    config({ include: ['src/**'], prune: true });
    await rebuild();
    expect(read('messages/en/a.js')).not.toContain('Gone');
    const { result } = await rebuild(false);
    expect(unused(result)).toStrictEqual([]);
    expect(read('messages/en/a.js')).toContain('Gone');

    await rebuild();
    await build({ cwd: dir });
    expect(read('messages/en/a.js')).toContain('Gone');
  });

  it('refuses to prune in a package with an entry point, unless it is private', async () => {
    const refused =
      'usage.prune: this package has an entry point others may import, and call any key: set "private": true if none does';
    config({ include: ['src/**'], prune: true });
    put('package.json', '{ "type": "module", "exports": "./src/parla/catalog.js" }');
    await expect(rebuild()).rejects.toThrow(refused);
    put('package.json', '{ "type": "module", "main": "main.js" }');
    await expect(rebuild()).rejects.toThrow(refused);
    put('package.json', '{ "type": "module", "main": "main.js", "private": true }');
    await expect(rebuild()).resolves.toBeDefined();

    // A config below its package's root.
    put('package.json', '{ "type": "module", "exports": "./index.js" }');
    put('app/parla.config.ts', readFileSync(path.join(dir, 'parla.config.ts'), 'utf8'));
    await expect(build({ cwd: path.join(dir, 'app'), usage: true })).rejects.toThrow(refused);
  });

  it('keeps whole a namespace read where the scan cannot follow', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], prune: true });
    put('src/Hoisted.tsx', `${IMPORTS}const list = [b];\nuseParla(list);\n`);
    put('src/page.mdx', "import { a } from '../parla/namespaces/a.js';\n\n<Title t={a} />\n");
    const { result } = await rebuild();
    expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p', 'b:bye']);
    expect(result.diagnostics.find((d) => d.code === 'unused-key')?.message).toBe(
      'no source in usage reads it',
    );
    expect(read('messages/en/a.js')).toContain('Gone');
    expect(read('messages/en/b.js')).toContain('Bye');
  });

  it('skips a binary file, which names nothing', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], prune: true });
    put('src/logo.png', "\0PNG './parla/namespaces/b.js'");
    await rebuild();
    expect(read('messages/en/b.js')).not.toContain('Bye');
  });

  it('reads the hooks `callees` names, beside Parla’s', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], callees: ['useT'], prune: true });
    put('src/App.tsx', APP.replace('useParla', 'useT'));
    put('src/Bye.tsx', `${IMPORTS}const { t } = useParla([b]);\nt.b.bye();\n`);
    const { result } = await rebuild();
    expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p']);
    expect(read('messages/en/a.js')).not.toContain('Gone');
  });

  it('takes a usage field set to undefined as left out', async () => {
    config({ include: ['src/**'] });
    const file = path.join(dir, 'parla.config.ts');
    const text = readFileSync(file, 'utf8');
    put(
      'parla.config.ts',
      text.replace(
        '"src/**"]',
        '"src/**"], exclude: undefined, callees: undefined, prune: undefined',
      ),
    );
    const { result } = await rebuild();
    expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p']);
  });

  it('marks a pruned chunk, so a dev build beside it writes it whole again', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], prune: true });
    const { result } = await rebuild();
    const chunk = path.join(dir, 'src/parla/messages/en/a.js');
    expect(result.config.watches(chunk)).toBe(true);
    const dev = await rebuild(false);
    expect(dev.result.config.watches(chunk)).toBe(false);
    expect(read('messages/en/a.js')).toContain('Gone');
  });

  it('recompiles on a source edit only the namespaces whose kept keys it changes', async () => {
    config({ include: ['src/**'], exclude: ['src/skipped/**'], prune: true });
    const first = await rebuild();
    expect(first.sources).toHaveLength(14);
    put('src/App.tsx', APP.replace('t.b.hello()', 't.b.hello() + t.b.bye()'));
    const { result, sources } = await rebuild();
    expect(sources).toStrictEqual(['Hello en', 'Bye en', 'Hello it', 'Bye it']);
    expect(unused(result)).toStrictEqual(['a:gone', 'a:extra.p']);
    expect(read('messages/en/b.js')).toContain('Bye');
    put('src/App.tsx', APP.replace('t.b.hello()', 't.b.hello() + t.b.bye() + t.a.title()'));
    const last = await rebuild();
    expect(last.sources).toStrictEqual([]);
  });

  it('fails `parla check --strict` on an unused key', async () => {
    config({ include: ['src/**'] });
    const lines: Array<string> = [];
    const run = await runCommand(['check', '--strict'], {
      cwd: dir,
      log: (line) => {
        lines.push(line);
      },
      error: (line) => {
        lines.push(line);
      },
    });
    expect(run.code).toBe(1);
    expect(lines).toContain(
      'warning [unused-key] a › en › gone, extra.p: no source in usage reads it (en/a.json:1:21)',
    );
  });
});
