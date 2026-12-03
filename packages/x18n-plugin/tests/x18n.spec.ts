import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import type {
  FinderContext,
  LocaleFinder,
  PlaceholderSyntax,
  ScanContext,
  Scanner,
} from '@x18n/core';
import { beforeAll, describe, expect, it } from 'vitest';

import parla from '../src/index.ts';
import type { ParlaOptions } from '../src/index.ts';

const root = fileURLToPath(new URL('../../../.tmp/x18n-test', import.meta.url));

function only<T>(items: ReadonlyArray<T> | undefined): T {
  const [item] = items ?? [];
  if (item === undefined || items?.length !== 1) {
    throw new Error('expected exactly one');
  }
  return item;
}

// By path: a fixture under `.tmp/` resolves no workspace package by name.
const format = (name: string): string =>
  pathToFileURL(fileURLToPath(new URL(`../../format-${name}/src/index.ts`, import.meta.url))).href;

/** A `parla.config.ts` exporting `config`, with the formats it names. */
const configModule = (config: object, formats: ReadonlyArray<string>): string =>
  `${formats.map((name) => `import { ${name} } from '${format(name)}';\n`).join('')}export default { formats: { ${formats.join(', ')} }, ...${JSON.stringify(config)} };\n`;

const scanner = (options?: ParlaOptions): Scanner => only(parla(options).scanners);
// Both formats, as an app with ICU and MF2 namespaces has.
const both = parla({ configs: ['both/parla.config.ts'] });
const { find: placeholders, validate }: PlaceholderSyntax = only(both.placeholders);
const names = (value: string): Array<string> =>
  placeholders(value)
    .map((placeholder) => placeholder.name)
    .toSorted();

const finder = (options?: ParlaOptions): LocaleFinder => only(parla(options).localeFinders);
// Every source catalog exists, so a read never fails.
const read = async (file: string): Promise<string> => readFile(path.join(root, file), 'utf8');
const finderContext = (globbed: Array<string>): FinderContext =>
  ({
    host: { root, glob: async () => Promise.resolve(globbed), readFile: read },
  }) as unknown as FinderContext;

/** Writes `dir/parla.config.ts` and loads it into `plugin`. */
async function loaded(
  plugin: ReturnType<typeof parla>,
  { dir, formats }: { dir: string; formats: ReadonlyArray<string> },
): Promise<void> {
  mkdirSync(path.join(root, dir), { recursive: true });
  writeFileSync(path.join(root, dir, 'parla.config.ts'), configModule({}, formats));
  await only(plugin.localeFinders).find(finderContext([]));
}

const loadBoth = async (): Promise<void> => loaded(both, { dir: 'both', formats: ['icu', 'mf2'] });

// The scanner reads only the file; x18n's context carries config it does not need.
const context = {} as ScanContext;

interface Found {
  readonly raw: string;
  readonly namespace: string | undefined;
  readonly params: ReadonlyArray<string> | undefined;
}

async function usages(text: string, options?: ParlaOptions | Scanner): Promise<Array<Found>> {
  const scan = options && 'scan' in options ? options : scanner(options);
  const result = await scan.scan({ path: 'app.tsx', text } as never, context);
  return result.usages.map(({ raw, namespace, params }) => ({ raw, namespace, params }));
}

const header = `import { checkout } from './parla/namespaces/checkout.js';
import { common as shared } from '@acme/ui/namespaces/common.js';
`;

describe('scanner', () => {
  it('reads t.ns.key() calls on a t from useParla, keyed by namespace', async () => {
    await expect(
      usages(`${header}
function Cart() {
  const { t } = useParla([checkout, shared]);
  t.checkout.cart.items({ count: 3, ...rest });
  t.common.title();
  t.checkout.total({ amount });
  t.checkout.reply<string>({ who });
}`),
    ).resolves.toStrictEqual([
      { raw: 'cart.items', namespace: 'checkout', params: undefined },
      { raw: 'title', namespace: 'common', params: [] },
      { raw: 'total', namespace: 'checkout', params: ['amount'] },
      { raw: 'reply', namespace: 'checkout', params: ['who'] },
    ]);
  });

  it('reads a t from useParlaLoaded, narrowed or chained', async () => {
    await expect(
      usages(`${header}
function Badge() {
  const { t } = useParlaLoaded([checkout, shared]);
  const label = t?.common.title();
  if (!t) return null;
  return t.checkout.cart.items({ count: 3 });
}`),
    ).resolves.toStrictEqual([
      { raw: 'title', namespace: 'common', params: [] },
      { raw: 'cart.items', namespace: 'checkout', params: ['count'] },
    ]);
  });

  it('reads a t from an awaited load, or from loaded', async () => {
    await expect(
      usages(`${header}
async function mail(parla) {
  const t = await parla.load([checkout, shared]);
  t.checkout.total({ amount });
  t.common[key]();
}
function now({ parla }) {
  const t = parla.loaded([checkout]);
  t?.checkout.title();
  const sure = instance.parla?.loaded([shared])!;
  sure.common.title();
}`),
    ).resolves.toStrictEqual([
      { raw: 'total', namespace: 'checkout', params: ['amount'] },
      { raw: '', namespace: 'common', params: undefined },
      { raw: 'title', namespace: 'checkout', params: [] },
      { raw: 'title', namespace: 'common', params: [] },
    ]);
  });

  it('reads namespaces taken out of a load', async () => {
    await expect(
      usages(`${header}
async function mail(parla) {
  const { checkout: texts, common, other } = await parla.load([checkout, shared]);
  texts.cart.items({ count });
  common.title();
  common[key]();
  other.title();
}`),
    ).resolves.toStrictEqual([
      { raw: 'cart.items', namespace: 'checkout', params: ['count'] },
      { raw: 'title', namespace: 'common', params: [] },
      { raw: '', namespace: 'common', params: undefined },
    ]);
  });

  it('counts every key of a namespace taken out of a load and passed on', async () => {
    const text = `${header}
async function mail(parla) {
  const { checkout: page, common: texts } = await parla.load([checkout, shared]);
  pick(texts);
  const all = { page, texts: texts as Texts, [texts]: 1 };
  texts.title();
  return cond ? [texts!] : other.texts;
}
function other(parla) {
  const { common: texts } = parla.loaded([shared]);
  type T = typeof texts;
  const skipped = [(texts) => 1, function (texts) {}];
  function params(texts) {}
  const t = parla.loaded([checkout]);
  pick(t);
  try {} catch (texts) {}
  class A { texts = 1; texts() {} }
  return texts.title();
}
pick(texts);`;
    const { usages: found } = await scanner().scan({ path: 'app.ts', text } as never, context);
    expect(
      found.map(({ raw, namespace, dynamic, range }) => [
        raw,
        namespace,
        dynamic,
        text.slice(range.start, range.end),
        text.slice(0, range.start).split('\n').length,
      ]),
    ).toStrictEqual([
      ['title', 'common', false, 'title', 8],
      ['title', 'common', false, 'title', 20],
      ['', 'common', 'prefix', 'texts', 6],
      ['', 'checkout', 'prefix', 'page', 7],
      ['', 'common', 'prefix', 'texts', 7],
      ['', 'common', 'prefix', 'texts', 7],
      ['', 'common', 'prefix', 'texts', 9],
    ]);
  });

  it('skips a promise of t, another method, and a list with anything else', async () => {
    await expect(
      usages(`${header}
async function mail(parla) {
  const promise = parla.load([checkout]);
  promise.checkout.title();
  const a = await parla.fetch([checkout]);
  a.checkout.title();
  const b = await parla.load([checkout, ns]);
  b.checkout.title();
  const c = await load([checkout]);
  c.checkout.title();
}`),
    ).resolves.toStrictEqual([]);
  });

  it('reads a t from a promise of one, awaited later or in then', async () => {
    await expect(
      usages(`${header}
async function mail(parla) {
  const promise = parla.load([checkout]);
  const t = await promise;
  t.checkout.total({ amount });
  promise.then((later) => later.checkout.title());
  parla.load([checkout, shared]).then(({ common }) => common.title());
}`),
    ).resolves.toStrictEqual([
      { raw: 'total', namespace: 'checkout', params: ['amount'] },
      { raw: 'title', namespace: 'checkout', params: [] },
      { raw: 'title', namespace: 'common', params: [] },
    ]);
  });

  it("reads Solid's t(), Vue's t.value and a hook's result kept whole", async () => {
    await expect(
      usages(`${header}
function Cart(props) {
  const { t } = useParla([checkout]);
  return <h1>{t().checkout.items({ count: props.count })}</h1>;
}
async function setup() {
  const { t } = await useParla([checkout]);
  const terms = () => t.value.checkout.terms({ link });
  const messages = useParlaLoaded([checkout]);
  messages.t?.checkout.title();
}`),
    ).resolves.toStrictEqual([
      { raw: 'items', namespace: 'checkout', params: ['count'] },
      { raw: 'terms', namespace: 'checkout', params: ['link'] },
      { raw: 'title', namespace: 'checkout', params: [] },
    ]);
  });

  it('reads an import without its extension', async () => {
    await expect(
      usages(`import { mails } from './parla/namespaces/app.mails';
const t = await parla.load([mails]);
t['app.mails'].title();`),
    ).resolves.toStrictEqual([{ raw: 'title', namespace: 'app.mails', params: [] }]);
  });

  it('skips calls outside the hook, on namespaces it did not load, or on another t', async () => {
    await expect(
      usages(`${header}
t.checkout.title();
function A() {
  const { t } = useParla([checkout]);
  t.common.title();
  t.common[key]();
  other.checkout.title();
}
function B() {
  t.checkout.title();
  const { t: alias } = useLoader([checkout]);
  alias.checkout.title();
}`),
    ).resolves.toStrictEqual([]);
  });

  it('follows an alias and a custom hook, and the innermost binding', async () => {
    await expect(
      usages(
        `${header}
function A() {
  const { t: tr } = useLoader([checkout]);
  function B() {
    const { t: tr } = useLoader([shared]);
    tr.common.title();
    tr.checkout.title();
  }
  tr.checkout.title();
}`,
        { callees: ['useLoader'] },
      ),
    ).resolves.toStrictEqual([
      { raw: 'title', namespace: 'common', params: [] },
      { raw: 'title', namespace: 'checkout', params: [] },
    ]);
  });

  it('follows a t typed Translations<typeof ns> in a function parameter', async () => {
    await expect(
      usages(`${header}
function Row({ t }: { t: Translations<typeof checkout | typeof shared> }) {
  t.checkout.title();
  t.common.total({ amount });
}
const Cell = ({ u, t: tr }: { u: string; t: Translations<typeof checkout> }) => tr.checkout.cell();
function Skipped(props: Props, { t }: { t: string }, { u }: { u: Translations<typeof checkout> }) {
  t.checkout.title();
}
function Unknown({ t }: { t: Translations<typeof other> }, { t: a }: { t: Props<typeof checkout> }) {
  t.checkout.title();
  a.checkout.title();
}
function Elsewhere({ t }: Props) {
  t.checkout.title();
}`),
    ).resolves.toStrictEqual([
      { raw: 'title', namespace: 'checkout', params: [] },
      { raw: 'total', namespace: 'common', params: ['amount'] },
      { raw: 'cell', namespace: 'checkout', params: [] },
    ]);
  });

  it('follows a parameter typed Translations<typeof ns>', async () => {
    await expect(
      usages(`${header}
function setup(t: Translations<typeof checkout | typeof shared>) {
  t.checkout.form.min();
}
createTitle({ message: (tr: Translations<typeof shared>) => tr.common.title() });
function skipped(t: Translations<typeof other>, message: (t: Translations<typeof checkout>) => string) {
  t.checkout.title();
}`),
    ).resolves.toStrictEqual([
      { raw: 'form.min', namespace: 'checkout', params: [] },
      { raw: 'title', namespace: 'common', params: [] },
    ]);
  });

  it('counts every key a key chosen at run time may reach', async () => {
    const text = `${header}
function A({ code }) {
  const { t } = useParla([checkout]);
  t.checkout.status[code]();
  t.checkout.form[code].label();
  t.checkout['cart-items']();
  byKey(t.checkout.sort, code);
  t.checkout[code]();
  render(t.checkout.title);
}`;
    const { usages: found } = await scanner().scan({ path: 'app.tsx', text } as never, context);
    expect(
      found.map(({ raw, keyPrefix, dynamic, range }) => [
        keyPrefix ?? raw,
        dynamic,
        text.slice(range.start, range.end),
      ]),
    ).toStrictEqual([
      ['status.', 'prefix', 't.checkout.status[code]'],
      ['form.', 'prefix', 't.checkout.form[code].label'],
      ['cart-items', false, 'cart-items'],
      ['sort', false, 'sort'],
      ['sort.', 'prefix', 't.checkout.sort'],
      ['', 'prefix', 't.checkout[code]'],
      ['title', false, 'title'],
      ['title.', 'prefix', 't.checkout.title'],
    ]);
  });

  it('needs every listed namespace to be an imported namespace object', async () => {
    await expect(
      usages(`${header}
function A() {
  const { t } = useParla([checkout, 'common']);
  t.checkout.title();
}`),
    ).resolves.toStrictEqual([]);
  });
});

/** Each usage's key, and the file's text at its range, which must be the key itself. */
async function inFile(file: string, text: string): Promise<Array<[string, string]>> {
  const result = await scanner().scan({ path: file, text } as never, context);
  return result.usages.map(({ raw, range }) => [raw, text.slice(range.start, range.end)]);
}

const keys = (...raw: Array<string>): Array<[string, string]> => raw.map((key) => [key, key]);

describe('templates', () => {
  it('reads a Vue file: its scripts, mustaches and directives', async () => {
    await expect(
      inFile(
        'Cart.vue',
        `<script setup lang="ts">
import { checkout } from './parla/namespaces/checkout.js';
const { t } = useParla([checkout]);
const total = t.checkout.total({ amount: 1 });
</script>

<template>
  <!-- {{ t.checkout.commented() }} -->
  <h1 :title="t.checkout.title()">{{ t.checkout.heading() }}</h1>
  <p v-if="t.checkout.shown()">🛒 {{ t.checkout.cart.items({ count }) }}</p>
  <li v-for="item in items">{{ item }}</li>
  <button @click="go(t.checkout.go())">x</button>
</template>

<style>
.title { color: red; }
</style>
`,
      ),
    ).resolves.toStrictEqual(keys('total', 'title', 'heading', 'shown', 'cart.items', 'go'));
  });

  it('reads a Svelte file: its script, markup and block expressions', async () => {
    await expect(
      inFile(
        'Cart.svelte',
        `<script lang="ts">
  import { checkout } from './parla/namespaces/checkout.js';
  const { t } = useParla([checkout]);
  function f() { // don't run twice
  }
</script>

<h1 title={t.checkout.title()}>{t.checkout.heading()}</h1>
{#if t.checkout.shown()}
  <p>{@html t.checkout.terms({ link })}</p>
{:else}
  <p>{t.checkout.empty()}</p>
{/if}
<p>{t.checkout.quoted({ text: 'a } \\' b' })}</p>
<p>{t.checkout.noted(/* it's } here */)} {t.checkout.lined() // it's
}</p>
{#each items as item}{item}{/each}
{#await load() then value}{value}{/await}

<style>
  h1 { color: red; }
</style>
`,
      ),
    ).resolves.toStrictEqual(
      keys('title', 'heading', 'shown', 'terms', 'empty', 'quoted', 'noted', 'lined'),
    );
  });

  it("reads the docs' Svelte and Vue components", async () => {
    await expect(
      inFile(
        'Cart.svelte',
        `<script lang="ts">
  import { useParla } from '@parlajs/svelte';
  import { checkout } from './parla/namespaces/checkout.js';

  const messages = useParla([checkout]);
  const t = $derived(await messages.t); // waits in <svelte:boundary>
</script>

<h1>{t.checkout.title()}</h1>
`,
      ),
    ).resolves.toStrictEqual(keys('title'));
    await expect(
      inFile(
        'Cart.vue',
        `<script setup lang="ts">
import { useParla } from '@parlajs/vue';
import { checkout } from './parla/namespaces/checkout.js';

const { t } = await useParla([checkout]); // waits in <Suspense>
</script>

<template>
  <h1>{{ t.checkout.title() }}</h1>
</template>
`,
      ),
    ).resolves.toStrictEqual(keys('title'));
  });

  it('reads an Astro file: its frontmatter and JSX markup', async () => {
    await expect(
      inFile(
        'Cart.astro',
        `---
import { checkout } from './parla/namespaces/checkout.js';
const { t } = useParla([checkout]);
---
<h1 title={t.checkout.title()}>{t.checkout.heading()}</h1>
<ul>{items.map((item) => <li>{t.checkout.item({ item })}</li>)}</ul>
`,
      ),
    ).resolves.toStrictEqual(keys('title', 'heading', 'item'));
  });
});

/** Each placeholder's name, with the character before it. */
const ranges = (value: string): Array<string> =>
  placeholders(value).map(({ range }) => value.slice(range.start - 1, range.end));

describe('placeholders', () => {
  beforeAll(async () => {
    rmSync(root, { recursive: true, force: true });
    await loadBoth();
  });

  it('names the params and tags of ICU and MF2 messages', () => {
    expect(names('{name} has {count, plural, one {# item} other {# items}}')).toStrictEqual([
      'count',
      'name',
    ]);
    expect(names('Accept the <link>terms</link>')).toStrictEqual(['link']);
    expect(names('Hello {$name}, see {#link}terms{/link}')).toStrictEqual(['link', 'name']);
    expect(names('{broken')).toStrictEqual([]);
  });

  it('places each name where it opens a placeholder, not in the text before it', () => {
    expect(ranges('Rename {name}')).toStrictEqual(['{name']);
    expect(ranges('Rename { $name }')).toStrictEqual(['$name']);
    expect(ranges('link to <link>here</link>')).toStrictEqual(['<link']);
  });

  it('reports invalid syntax, and accepts what either format parses', () => {
    expect(validate?.('{name}')).toStrictEqual([]);
    expect(validate?.('.input {$n :number}\n.match $n\n* {{n}}')).toStrictEqual([]);
    expect(validate?.('{$name')).toHaveLength(1);
  });

  it("reads a message only with the configs' formats", async () => {
    const mf2Only = parla({ configs: ['mf2/parla.config.ts'] });
    await loaded(mf2Only, { dir: 'mf2', formats: ['mf2'] });
    // MF2 reads `{name}` as a literal, where ICU reads a param.
    expect(only(mf2Only.placeholders).find('Hi {name}')).toStrictEqual([]);
    const none = only(parla({ configs: [] }).placeholders);
    expect(none.validate?.('{$name')).toStrictEqual([]);
  });
});

describe('catalogs', () => {
  beforeAll(() => {
    rmSync(root, { recursive: true, force: true });
    const config = {
      locales: ['en', 'it'],
      functions: { relative: 'number' },
      markup: ['code'],
      namespaces: {
        common: { format: 'icu', path: 'locales/{locale}/common.json' },
        scopeAudit: { format: 'mf2', path: 'locales/{locale}/scope_audit.json' },
      },
    };
    const file = path.join(root, 'app/parla.config.ts');
    mkdirSync(path.join(root, 'app/locales/en'), { recursive: true });
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, configModule(config, ['icu', 'mf2']));
    const ref = '{kind, select, part {Part {part}} other {{title}}}';
    writeFileSync(
      path.join(root, 'app/locales/en/common.json'),
      JSON.stringify({ order: { ref }, plain: '{name}', broken: '{name', nil: null, list: [1] }),
    );
    writeFileSync(path.join(root, 'app/locales/en/scope_audit.json'), '{ not json');
    for (const [locale, hi] of [
      ['en', 'Hi %name%'],
      ['it', 'Ciao %nome%'],
    ] as const) {
      mkdirSync(path.join(root, `pct/locales/${locale}`), { recursive: true });
      writeFileSync(path.join(root, `pct/locales/${locale}/pct.properties`), `hi = ${hi}\n`);
    }
  });

  it('names each catalog file by the namespace its config gives it', async () => {
    const { find } = finder();
    const found = await find(finderContext(['app/parla.config.ts']));
    expect(found.map((c) => `${c.locale} ${c.namespace} ${c.path}`).toSorted()).toStrictEqual([
      'en common app/locales/en/common.json',
      'en scopeAudit app/locales/en/scope_audit.json',
      'it common app/locales/it/common.json',
      'it scopeAudit app/locales/it/scope_audit.json',
    ]);
  });

  it('reads the configs it is given instead of globbing, and places a new catalog', async () => {
    const { find, resolveNew } = finder({ configs: ['app/parla.config.ts'] });
    const host = finderContext([]);
    await expect(find(host)).resolves.toHaveLength(4);
    const place = (locale: string, namespace: string): string | undefined =>
      resolveNew?.({ locale, namespace, model: undefined }, host);
    expect(place('it', 'scopeAudit')).toBe('app/locales/it/scope_audit.json');
    expect(place('de', 'common')).toBeUndefined();
    expect(place('en', 'nope')).toBeUndefined();
  });

  it('takes functions, markup and branchy selects from the configs', async () => {
    const plugin = parla({ configs: ['app/parla.config.ts'] });
    const syntax = only(plugin.placeholders);
    await loadBoth();
    expect(validate?.('{$when :relative}')).toHaveLength(1);
    await only(plugin.localeFinders).find(finderContext([]));
    expect(syntax.implicit).toStrictEqual(['code']);
    expect(syntax.validate?.('{$when :relative}')).toStrictEqual([]);
    await expect(
      usages(
        `import { common } from './parla/namespaces/common.js';
function A() {
  const { t } = useParla([common]);
  t.common.order.ref({ kind: 'part', part: 1 });
  t.common.plain({ name });
}`,
        only(plugin.scanners),
      ),
    ).resolves.toStrictEqual([
      { raw: 'order.ref', namespace: 'common', params: undefined },
      { raw: 'plain', namespace: 'common', params: ['name'] },
    ]);
  });

  it("reads and parses the catalogs of a config's own format with it", async () => {
    // `%name%` is a param; ICU reads the same text as plain.
    writeFileSync(
      path.join(root, 'pct/parla.config.ts'),
      `const parse = (source: string) => ({
  type: 'message',
  declarations: [],
  pattern: source
    .split(/%(\\w+)%/)
    .map((part, i) => (i % 2 ? { type: 'expression', arg: { type: 'variable', name: part } } : part)),
});
const parseFile = (text: string) => Object.fromEntries([text.trim().split(' = ')]);
export default {
  locales: ['en', 'it'],
  formats: { pct: { name: 'pct', parse, parseFile } },
  namespaces: { pct: { format: 'pct', path: 'locales/{locale}/pct.properties' } },
};
`,
    );
    const plugin = parla({ configs: ['pct/parla.config.ts'] });
    const { find } = only(plugin.placeholders);
    expect(names('Hi %name%')).toStrictEqual([]);
    await only(plugin.localeFinders).find(finderContext([]));
    expect(find('Hi %name%').map((p) => p.name)).toStrictEqual(['name']);
    expect(find('Ciao %nome%').map((p) => p.name)).toStrictEqual(['nome']);
  });
});
