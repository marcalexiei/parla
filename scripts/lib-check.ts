#!/usr/bin/env node
/**
 * @file Type-checks a throwaway app per adapter against the built packages with `skipLibCheck: false`,
 * under `bundler` and `nodenext` resolution. Run `pnpm run build:packages` first.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type { build as Build } from '../packages/compiler/src/index.ts';

const repo = path.join(import.meta.dirname, '..');
const root = path.join(repo, '.tmp', 'lib-check');

interface Adapter {
  /** The peers its types name, and the package to resolve them from. */
  readonly peers: ReadonlyArray<string>;
  /** Its rich text type, and the module that declares it. */
  readonly node: string;
  readonly from: string;
  /** What only this adapter exports. */
  readonly usage: string;
}

const ADAPTERS: Readonly<Record<string, Adapter>> = {
  react: {
    peers: ['react', '@types/react'],
    node: 'ReactNode',
    from: 'react',
    usage: `import { ParlaProvider, useLocale, useParla, useParlaLoaded } from '@parlajs/react';
export const Provider = ParlaProvider;
export function App(): Array<ReactNode> {
  const { t } = useParla([app]);
  const { locale, locales, switchLocale } = useLocale();
  void switchLocale(locales[0] ?? locale);
  return use(t);
}
export const Lazy = (): string | undefined => useParlaLoaded([app]).t?.app.hi({ name: 'ada' });
`,
  },
  solid: {
    peers: ['solid-js'],
    node: 'Element',
    from: 'solid-js',
    usage: `import { ParlaProvider, useLocale, useParla } from '@parlajs/solid';
export const Provider = ParlaProvider;
export function App(): Array<Element> {
  const { t } = useParla([app]);
  const { locale, locales, switchLocale } = useLocale();
  void switchLocale(locales()[0] ?? locale());
  return use(t());
}
`,
  },
  svelte: {
    peers: ['svelte'],
    node: 'Rich',
    from: '@parlajs/svelte',
    usage: `import { Rich as RichText, setParla, useLocale, useParla, useParlaLoaded } from '@parlajs/svelte';
import type { Component } from 'svelte';
export const rich: Component<{ readonly value: Rich }> = RichText;
export const provide = (): void => setParla(parla);
export async function App(): Promise<Array<Rich>> {
  const { locale, locales, switchLocale } = useLocale();
  void switchLocale(locales[0] ?? locale);
  return use(await useParla([app]).t);
}
export const Lazy = (): string | undefined => useParlaLoaded([app]).t?.app.hi({ name: 'ada' });
`,
  },
  vue: {
    peers: ['vue'],
    node: 'VNodeChild',
    from: 'vue',
    usage: `import { ParlaProvider, useLocale, useParla, useParlaLoaded } from '@parlajs/vue';
export const Provider = ParlaProvider;
export async function App(): Promise<Array<VNodeChild>> {
  const { locale, locales, switchLocale } = useLocale();
  void switchLocale(locales.value[0] ?? locale.value);
  return use((await useParla([app])).t.value);
}
export const Lazy = (): string | undefined => useParlaLoaded([app]).t.value?.app.hi({ name: 'ada' });
`,
  },
};
const SHARED = ['core', 'compiler', 'format-icu', 'format-mf2'];

const missing = [...SHARED, ...Object.keys(ADAPTERS)].filter(
  (p) => !existsSync(path.join(repo, 'packages', p, 'build', 'index.d.ts')),
);
if (missing.length > 0) {
  console.error(
    `lib-check: no build for ${missing.join(', ')}; run \`pnpm run build:packages\` first`,
  );
  process.exit(1);
}

function write(file: string, content: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(
    file,
    typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`,
  );
}

function link(file: string, target: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  symlinkSync(target, file, 'junction');
}

function linkPeer(app: string, peer: string, from: string): void {
  link(
    path.join(app, 'node_modules', peer),
    path.join(repo, 'packages', from, 'node_modules', peer),
  );
}

const messages = {
  hi: 'Hi {name, capitalize}',
  bold: 'A <strong>bold</strong> move',
  link: 'Read the <link>terms</link>',
  items: '{count, plural, one {# item} other {# items}}',
  when: 'On {d, date, short}',
  pick: '{g, select, a {A} other {B}}',
};

/** What an app installs: parla, the adapter, and the peers their types name. */
function writeApp(app: string, name: string): void {
  const { peers, node, from, usage } = ADAPTERS[name] as Adapter;
  for (const p of [...SHARED, name]) {
    link(path.join(app, 'node_modules/@parlajs', p), path.join(repo, 'packages', p));
  }
  for (const peer of peers) {
    linkPeer(app, peer, name);
  }
  linkPeer(app, 'vite', 'compiler');

  write(path.join(app, 'package.json'), {
    name: `lib-check-${name}`,
    private: true,
    type: 'module',
    dependencies: { [`@parlajs/${name}`]: '*' },
  });
  write(
    path.join(app, 'parla.config.ts'),
    `import { icu } from '@parlajs/format-icu';
export default { formats: { icu }, ...${JSON.stringify({
      locales: ['en', 'it'],
      functions: { capitalize: 'string' },
      markup: ['strong'],
      namespaces: { app: { format: 'icu', path: 'locales/{locale}/app.json' } },
    })} };\n`,
  );
  write(path.join(app, 'locales/en/app.json'), messages);
  write(path.join(app, 'locales/it/app.json'), messages);
  write(
    path.join(app, 'src/tools.ts'),
    `import { build, compileMessage } from '@parlajs/compiler';
import { parla as parlaPlugin } from '@parlajs/compiler/vite';
import { icu } from '@parlajs/format-icu';
import { mf2 } from '@parlajs/format-mf2';
import type { Plugin } from 'vite';

export const plugin: Plugin = parlaPlugin();
export const tools = [build, compileMessage, icu, mf2];
`,
  );
  write(
    path.join(app, 'src/usage.ts'),
    `import { createParla } from '@parlajs/${name}';
import type { FunctionName, Locale, MarkupName, MessageFunction, Namespace, Translations } from '@parlajs/${name}';
import type { ${node} } from '${from}';

import { catalog } from './parla/catalog.js';
import { app } from './parla/namespaces/app.js';

const functions: Record<FunctionName, MessageFunction> = { capitalize: (value) => String(value) };
const markup: Record<MarkupName, (children: ${node}) => ${node}> = { strong: (children) => children };
export const parla = createParla({ catalog, functions, markup });
export const locale: Locale = 'it';
export const namespace: Namespace = app;
function use(t: Translations<typeof app>): Array<${node}> {
  return [
    t.app.hi({ name: 'ada' }),
    t.app.bold(),
    t.app.link({ link: (children) => children }),
    t.app.items({ count: 2 }),
    t.app.when({ d: new Date() }),
    t.app.pick({ g: 'a' }),
  ];
}
${usage}`,
  );
}

rmSync(root, { recursive: true, force: true });

// The built compiler, as an app runs it
const { build } = (await import(
  pathToFileURL(path.join(repo, 'packages/compiler/build/index.js')).href
)) as { build: typeof Build };

/**
 * The repo's TypeScript, and the oldest an app may use, as Getting started states it. The tooling's
 * types reach `@types/node`, whose current release needs TypeScript 5.6, so 5.4 checks the app's.
 */
const COMPILERS = [
  { name: 'TypeScript 7', command: [path.join(repo, 'node_modules/.bin/tsc')], exclude: [] },
  {
    name: 'TypeScript 5.4',
    command: [process.execPath, path.join(repo, 'node_modules/typescript-5.4/bin/tsc')],
    exclude: ['src/tools.ts'],
  },
] as const;
let failed = false;
for (const name of Object.keys(ADAPTERS)) {
  const app = path.join(root, name);
  writeApp(app, name);
  // oxlint-disable-next-line no-await-in-loop -- one app's output at a time
  const built = await build({ cwd: app });
  if (built.diagnostics.length > 0) {
    console.error('lib-check: the fixture catalog has diagnostics', built.diagnostics);
    process.exit(1);
  }
  for (const [module, moduleResolution] of [
    ['preserve', 'bundler'],
    ['nodenext', 'nodenext'],
  ] as const) {
    for (const { name: version, command, exclude } of COMPILERS) {
      write(path.join(app, 'tsconfig.json'), {
        compilerOptions: {
          strict: true,
          skipLibCheck: false,
          noEmit: true,
          target: 'es2022',
          lib: ['es2023', 'dom'],
          module,
          moduleResolution,
          exactOptionalPropertyTypes: true,
          noUncheckedIndexedAccess: true,
          noPropertyAccessFromIndexSignature: true,
          noImplicitOverride: true,
          verbatimModuleSyntax: true,
          types: [],
        },
        include: ['src'],
        exclude,
      });
      const [bin = '', ...args] = command;
      const { status, stdout } = spawnSync(bin, [...args, '-p', path.join(app, 'tsconfig.json')], {
        encoding: 'utf8',
      });
      const result = status === 0 ? 'ok' : 'FAILED';
      console.log(`lib-check ${name}, ${moduleResolution}, ${version}: ${result}`);
      if (status !== 0) {
        console.error(stdout);
        failed = true;
      }
    }
  }
}
process.exit(failed ? 1 : 0);
