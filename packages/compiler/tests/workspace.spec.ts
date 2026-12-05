import { mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createParla } from '@parlajs/core';
import type { Parla } from '@parlajs/core';
import { build as viteBuild } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';

import { build } from '../src/build.ts';

import { configModule } from './fixture-config.ts';
import { typecheck } from './typecheck.ts';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const root = path.join(repo, '.tmp/workspace-test');

function put(file: string, content: unknown): void {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
}

/** Links `dir` as `name` in `nodeModules`, as pnpm does for a workspace package. */
function link(nodeModules: string, name: string, dir: string): void {
  const target = path.join(root, nodeModules, name);
  mkdirSync(path.dirname(target), { recursive: true });
  symlinkSync(path.join(root, dir), target, 'dir');
}

const NAMESPACES = ['common', 'checkout', 'profile', 'admin'];
const catalog = { locales: ['en', 'it'], sourceLocale: 'en', format: 1 };

/** `@utils/i18n` owns every namespace and builds them once, in its own folder. */
async function owner(dir: string, version: string): Promise<void> {
  put(`${dir}/package.json`, {
    name: '@utils/i18n',
    version,
    type: 'module',
    exports: {
      './catalog.js': './src/parla/catalog.js',
      './namespaces/*': './src/parla/namespaces/*',
    },
  });
  put(
    `${dir}/parla.config.ts`,
    configModule({
      locales: catalog.locales,
      runtime: '@parlajs/core',
      functions: { shout: 'string' },
      markup: ['strong'],
      namespaces: Object.fromEntries(
        NAMESPACES.map((ns) => [ns, { format: 'icu', path: `locales/{locale}/${ns}.json` }]),
      ),
    }),
  );
  for (const ns of NAMESPACES) {
    put(`${dir}/locales/en/${ns}.json`, { title: `${ns}:en:${version}` });
    put(`${dir}/locales/it/${ns}.json`, { title: `${ns}:it:${version}` });
  }
  const built = await build({ cwd: path.join(root, dir) });
  expect(built.diagnostics).toStrictEqual([]);
}

/** A feature package imports the namespaces it reads, each from its own module, and builds nothing. */
function feature(name: string, namespaces: Array<string>): void {
  put(`node_modules/@feature/${name}/package.json`, {
    name: `@feature/${name}`,
    type: 'module',
    exports: { '.': './index.js' },
  });
  const imports = namespaces
    .map((ns) => `import { ${ns} } from '@utils/i18n/namespaces/${ns}.js';\n`)
    .join('');
  const list = namespaces.join(', ');
  put(
    `node_modules/@feature/${name}/index.js`,
    `${imports}export async function ${name}(parla) {\n  const t = await parla.load([${list}]);\n  return [${namespaces.map((ns) => `t.${ns}.title()`).join(', ')}];\n}\n`,
  );
}

interface Bundle {
  /** Output files holding a message chunk, by the message they hold. */
  chunks: Map<string, Array<string>>;
  run: (parla: Parla) => Promise<Record<string, () => Promise<Array<string>>>>;
}

async function bundle(entry: string, out: string): Promise<Bundle> {
  await viteBuild({
    root,
    logLevel: 'silent',
    build: {
      outDir: out,
      emptyOutDir: true,
      minify: false,
      lib: { entry, formats: ['es'], fileName: 'main' },
    },
  });
  const chunks = new Map<string, Array<string>>();
  for (const file of readdirSync(path.join(root, out), { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.js')) {
      continue;
    }
    for (const { groups } of readFileSync(path.join(root, out, file), 'utf8').matchAll(
      /"title": \(p\) => "(?<title>[^"]+)"/g,
    )) {
      const title = groups?.['title'] ?? '';
      chunks.set(title, [...(chunks.get(title) ?? []), file]);
    }
  }
  return {
    chunks,
    run: async (parla): ReturnType<Bundle['run']> => {
      const mod = (await import(pathToFileURL(path.join(root, out, 'main.js')).href)) as Record<
        string,
        (p: Parla) => Promise<Array<string>>
      >;
      return Object.fromEntries(
        Object.entries(mod).map(([k, fn]) => [k, async (): Promise<Array<string>> => fn(parla)]),
      );
    },
  };
}

describe('a workspace whose owner package builds the namespace objects', () => {
  beforeAll(async () => {
    rmSync(root, { recursive: true, force: true });
    await owner('packages/i18n', '1');
    link('node_modules', '@utils/i18n', 'packages/i18n');
    feature('cart', ['checkout', 'common']);
    feature('account', ['profile', 'common']);
    put(
      'app.js',
      "export { cart } from '@feature/cart';\nexport { account } from '@feature/account';\n",
    );
  });

  it('bundles the chunks of the imported namespaces only, a shared one once', async () => {
    const { chunks, run } = await bundle('app.js', 'dist');
    expect([...chunks.keys()].toSorted()).toStrictEqual([
      'checkout:en:1',
      'checkout:it:1',
      'common:en:1',
      'common:it:1',
      'profile:en:1',
      'profile:it:1',
    ]);
    expect([...chunks.values()].every((files) => files.length === 1)).toBe(true);

    const parla = createParla({ catalog });
    const app = await run(parla);
    await expect(app['cart']?.()).resolves.toStrictEqual(['checkout:en:1', 'common:en:1']);
    await expect(app['account']?.()).resolves.toStrictEqual(['profile:en:1', 'common:en:1']);
    await parla.switchLocale('it');
    await expect(app['cart']?.()).resolves.toStrictEqual(['checkout:it:1', 'common:it:1']);
  });

  it('types an app that builds nothing from the owner’s catalog', () => {
    put(
      'src/app.ts',
      `import { createParla } from '@parlajs/core';
import { catalog } from '@utils/i18n/catalog.js';
import { checkout } from '@utils/i18n/namespaces/checkout.js';

const parla = createParla({
  catalog,
  functions: { shout: ({ value }) => String(value).toUpperCase() },
  markup: { strong: (children) => children },
});
const t = await parla.load([checkout]);
export const title: string = t.checkout.title();

// @ts-expect-error the owner's functions and markup need implementations
createParla({ catalog });
// @ts-expect-error the owner was built for en and it only
void parla.switchLocale('fr');
`,
    );
    expect(typecheck(root)).toBe('');
  });

  it('types an app through a wrapper’s emitted declarations', () => {
    const wrapper = 'packages/wrapper';
    put(`${wrapper}/package.json`, {
      name: '@utils/wrapper',
      type: 'module',
      exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } },
    });
    put(
      `${wrapper}/src/index.ts`,
      `import { createParla } from '@parlajs/core';
import { catalog } from '@utils/i18n/catalog.js';

export type { Locale } from '@utils/i18n/catalog.js';
export const parla = createParla({
  catalog,
  functions: { shout: ({ value }) => String(value).toUpperCase() },
  markup: { strong: (children) => children },
});
`,
    );
    const dir = path.join(root, wrapper);
    expect(typecheck(dir, { declarationsTo: 'emitted' })).toBe('');
    const emitted = readFileSync(
      path.join(dir, 'emitted', path.relative(repo, dir), 'src/index.d.ts'),
      'utf8',
    );
    expect(emitted).toContain("from '@utils/i18n/catalog.js'");
    put(`${wrapper}/dist/index.d.ts`, emitted);
    link('node_modules', '@utils/wrapper', wrapper);
    put(
      'consumer/app.ts',
      `import { checkout } from '@utils/i18n/namespaces/checkout.js';
import { parla } from '@utils/wrapper';

const t = await parla.load([checkout]);
export const title: string = t.checkout.title();
// @ts-expect-error the owner was built for en and it only
void parla.switchLocale('fr');
`,
    );
    expect(typecheck(root, { include: ['consumer'] })).toBe('');
  });

  it('types an app that owns namespaces with fewer locales beside the owner’s', async () => {
    const app = 'apps/web';
    put(
      `${app}/parla.config.ts`,
      configModule({
        locales: ['en'],
        runtime: '@parlajs/core',
        functions: { shout: 'string' },
        markup: ['strong'],
        namespaces: { home: { format: 'icu', path: 'locales/{locale}/home.json' } },
      }),
    );
    put(`${app}/locales/en/home.json`, { title: 'home' });
    const built = await build({ cwd: path.join(root, app) });
    expect(built.diagnostics).toStrictEqual([]);
    put(
      `${app}/src/main.ts`,
      `import { createParla } from '@parlajs/core';
import { checkout } from '@utils/i18n/namespaces/checkout.js';

import { catalog } from './parla/catalog.js';
import { home } from './parla/namespaces/home.js';

const parla = createParla({
  catalog,
  functions: { shout: ({ value }) => String(value).toUpperCase() },
  markup: { strong: (children) => children },
});
const t = await parla.load([home, checkout]);
export const title: string = t.home.title() + t.checkout.title();
// @ts-expect-error the app was built for en only
void parla.switchLocale('it');
`,
    );
    expect(typecheck(path.join(root, app))).toBe('');
  });

  it('bundles a second copy of the owner twice, and each feature reads its own', async () => {
    await owner('packages/i18n-v2', '2');
    link('node_modules/@feature/legacy/node_modules', '@utils/i18n', 'packages/i18n-v2');
    feature('legacy', ['common']);
    put(
      'legacy-app.js',
      "export { cart } from '@feature/cart';\nexport { legacy } from '@feature/legacy';\n",
    );
    const { chunks, run } = await bundle('legacy-app.js', 'dist-legacy');
    expect([...chunks.keys()].filter((t) => t.startsWith('common:en')).toSorted()).toStrictEqual([
      'common:en:1',
      'common:en:2',
    ]);

    const app = await run(createParla({ catalog }));
    await expect(app['cart']?.()).resolves.toStrictEqual(['checkout:en:1', 'common:en:1']);
    // its own copy's messages, as its types say, though `cart` loaded `common` first
    await expect(app['legacy']?.()).resolves.toStrictEqual(['common:en:2']);
  });
});
