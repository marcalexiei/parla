import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { build as viteBuild, createBuilder, createLogger, createServer } from 'vite';
import type { Logger, Rolldown, ViteDevServer } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { build } from '../src/build.ts';
import { parla } from '../src/vite.ts';

import { configModule, FORMATS } from './fixture-config.ts';

const tmp = fileURLToPath(new URL('../../../.tmp/vite-test', import.meta.url));
const app = path.join(tmp, 'app');

function put(file: string, content: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content, null, 2));
}

/** Writes the config in `dir`: `app` in `locales/`, plus `extra` in a folder of its own. */
function catalog(dir: string, withExtra: boolean): void {
  const namespaces: Record<string, string> = withExtra
    ? { app: 'locales', extra: 'more/locales' }
    : { app: 'locales' };
  put(
    path.join(dir, 'parla.config.ts'),
    configModule({
      locales: ['en'],
      namespaces: Object.fromEntries(
        Object.entries(namespaces).map(([ns, folder]) => [
          ns,
          { format: 'icu', path: `${folder}/{locale}/${ns}.json` },
        ]),
      ),
    }),
  );
}

/** The generated chunk of `ns`, or '' before it exists. */
function chunk(dir: string, ns: string, locale = 'en'): string {
  const file = path.join(dir, 'src/parla/messages', locale, `${ns}.js`);
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
}

/** Retries `assertion` while the watcher catches up. */
async function eventually(assertion: () => void): Promise<void> {
  await vi.waitFor(assertion, { timeout: 5000, interval: 50 });
}

/** Rewrites `file` until `assertion` passes: a write before the watcher is ready goes unseen. */
async function writeUntil(file: string, content: unknown, assertion: () => void): Promise<void> {
  await vi.waitFor(
    () => {
      put(file, content);
      assertion();
    },
    { timeout: 5000, interval: 100 },
  );
}

/** What the config of 'rebuilds once' counts. */
const builds = (): number => (globalThis as unknown as { parlaBuilds: number }).parlaBuilds;

/** A logger that keeps warnings in `lines` and parla's errors in `errors`. */
function capture(): { logger: Logger; lines: Array<string>; errors: Array<string> } {
  const lines: Array<string> = [];
  const errors: Array<string> = [];
  const logger = createLogger('silent');
  logger.warn = (msg): void => {
    lines.push(msg);
  };
  logger.error = (msg): void => {
    if (msg.includes('parla')) {
      errors.push(msg);
    }
  };
  return { logger, lines, errors };
}

/** Edits a message, then adds a namespace in a folder that did not exist at start. */
async function editAndAdd(dir: string): Promise<void> {
  await writeUntil(path.join(dir, 'locales/en/app.json'), { title: 'Two' }, () => {
    expect(chunk(dir, 'app')).toContain('Two');
  });
  catalog(dir, true);
  const extra = path.join(dir, 'more/locales/en/extra.json');
  await writeUntil(extra, { hello: 'Added' }, () => {
    expect(chunk(dir, 'extra')).toContain('Added');
  });
  await writeUntil(extra, { hello: 'Changed' }, () => {
    expect(chunk(dir, 'extra')).toContain('Changed');
  });
}

/** A config that makes a namespace of each file in `locales/en`. */
const FROM_DISK = `import { readdirSync } from 'node:fs';
${FORMATS}export default {
  locales: ['en'],
  formats: { icu },
  namespaces: Object.fromEntries(
    readdirSync(new URL('locales/en', import.meta.url)).map((f) => [
      f.slice(0, -5),
      { format: 'icu', path: 'locales/{locale}/' + f },
    ]),
  ),
};
`;

/** Long enough that no rebuild of an earlier write is left to come. */
const settle = async (): Promise<void> => {
  await new Promise((resolve) => {
    setTimeout(resolve, 500);
  });
};

/** Adds a catalog to a config that lists them from disk, edits it, then takes it away. */
async function addFromDisk(dir: string): Promise<void> {
  const extra = path.join(dir, 'locales/en/extra.json');
  await writeUntil(path.join(dir, 'locales/en/app.json'), { title: 'Two' }, () => {
    expect(chunk(dir, 'app')).toContain('Two');
  });
  await settle();
  put(extra, { hello: 'Added' });
  await eventually(() => {
    expect(chunk(dir, 'extra')).toContain('Added');
  });
  await writeUntil(extra, { hello: 'Changed' }, () => {
    expect(chunk(dir, 'extra')).toContain('Changed');
  });
  await settle();
  rmSync(extra);
  await eventually(() => {
    expect(chunk(dir, 'extra')).toBe('');
  });
}

// Three waits of up to 5 s each, so a missed rebuild fails its own wait, not the test timeout
describe('the Vite plugin, so `parla build --watch` is not needed', { timeout: 20_000 }, () => {
  let server: ViteDevServer | undefined;
  let watcher: Rolldown.RolldownWatcher | undefined;

  afterEach(async () => {
    await server?.close();
    await watcher?.close();
    server = undefined;
    watcher = undefined;
  });

  it.each([
    ['in the Vite root', app],
    ['in a folder outside it', path.join(tmp, 'i18n')],
  ])('rebuilds in the dev server, catalog %s', async (_, dir) => {
    rmSync(tmp, { recursive: true, force: true });
    catalog(dir, false);
    put(path.join(dir, 'locales/en/app.json'), { title: 'One' });
    put(path.join(app, 'index.html'), '<script type="module" src="/main.js"></script>');
    put(path.join(app, 'main.js'), '');

    server = await createServer({
      root: app,
      logLevel: 'silent',
      server: { port: 0, ws: false },
      plugins: [parla(dir === app ? {} : { root: dir })],
    });
    await server.listen();
    expect(chunk(dir, 'app')).toContain('One');
    await editAndAdd(dir);
  });

  it.each([
    ['in the Vite root', app],
    ['in a folder outside it', path.join(tmp, 'i18n')],
  ])('follows a config that lists catalogs from disk, %s', async (_, dir) => {
    rmSync(tmp, { recursive: true, force: true });
    put(path.join(dir, 'parla.config.ts'), FROM_DISK);
    put(path.join(dir, 'locales/en/app.json'), { title: 'One' });
    put(path.join(app, 'index.html'), '');
    server = await createServer({
      root: app,
      logLevel: 'silent',
      server: { port: 0, ws: false },
      plugins: [parla(dir === app ? {} : { root: dir })],
    });
    await server.listen();
    expect(chunk(dir, 'app')).toContain('One');
    await addFromDisk(dir);
  });

  it('rebuilds once for files that change together', async () => {
    rmSync(tmp, { recursive: true, force: true });
    // `parseFile` runs once per build and locale
    put(
      path.join(app, 'parla.config.ts'),
      `globalThis.parlaBuilds = 0;
export default {
  locales: ['en'],
  formats: { counted: {
    parseFile: (text) => { globalThis.parlaBuilds += 1; return JSON.parse(text); },
    parse: (text) => ({ type: 'message', declarations: [], pattern: [text] }),
  } },
  namespaces: { app: { format: 'counted', path: 'locales/{locale}/app.json' } },
};
`,
    );
    const file = path.join(app, 'locales/en/app.json');
    put(file, { title: 'One' });
    put(path.join(app, 'index.html'), '');
    server = await createServer({
      root: app,
      logLevel: 'silent',
      // Only the events below
      server: { port: 0, ws: false, watch: null },
      plugins: [parla()],
    });
    await server.listen();
    const before = builds();
    put(file, { title: 'Two' });
    for (let i = 0; i < 10; i += 1) {
      server.watcher.emit('change', file);
    }
    await eventually(() => {
      expect(chunk(app, 'app')).toContain('Two');
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
    expect(builds()).toBe(before + 1);
  });

  it('resolves a namespace after the build a change is about to start', async () => {
    rmSync(tmp, { recursive: true, force: true });
    put(
      path.join(app, 'parla.config.ts'),
      `${FROM_DISK}await new Promise((resolve) => setTimeout(resolve, 200));\n`,
    );
    put(path.join(app, 'locales/en/app.json'), { title: 'One' });
    put(path.join(app, 'index.html'), '');
    put(path.join(app, 'main.js'), '');
    const { logger, errors } = capture();
    server = await createServer({
      root: app,
      customLogger: logger,
      // Only the events below
      server: { port: 0, ws: false, watch: null },
      plugins: [parla()],
    });
    await server.listen();
    const address = server.httpServer?.address() as AddressInfo | null;
    const get = async (file: string): Promise<{ status: number; text: string }> => {
      const response = await fetch(`http://localhost:${address?.port}/${file}`);
      return { status: response.status, text: await response.text() };
    };
    // As on a branch switch: a page imports a namespace not generated yet.
    const add = async (ns: string): Promise<{ status: number; text: string }> => {
      const file = path.join(app, `locales/en/${ns}.json`);
      put(file, { hello: 'Added' });
      put(
        path.join(app, `${ns}.js`),
        `import { ${ns} } from './src/parla/namespaces/${ns}.js';\n${ns};`,
      );
      server?.watcher.emit('add', file);
      return get(`${ns}.js`);
    };
    const first = add('first');
    // While the first build runs: the second answers after the next one.
    await new Promise((resolve) => {
      setTimeout(resolve, 150);
    });
    expect(chunk(app, 'first')).toBe('');
    const second = await add('second');
    expect(second.status).toBe(200);
    expect(second.text).toContain('/src/parla/namespaces/second.js');
    await expect(first).resolves.toHaveProperty('status', 200);
    // A build that fails answers too.
    put(path.join(app, 'parla.config.ts'), 'throw new Error("boom");');
    put(path.join(app, 'other.js'), "import { catalog } from './src/parla/catalog.js';\ncatalog;");
    server.watcher.emit('change', path.join(app, 'parla.config.ts'));
    await expect(get('other.js')).resolves.toHaveProperty('status', 200);
    expect(errors).toStrictEqual([expect.stringMatching(/boom$/)]);
    // A server that closes leaves no request waiting, which would keep it open.
    const unanswered = Promise.allSettled([add('third')]);
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    await server.close();
    server = undefined;
    await expect(unanswered).resolves.toHaveLength(1);
  });

  it('rebuilds in `vite build --watch`', async () => {
    rmSync(tmp, { recursive: true, force: true });
    catalog(app, false);
    put(path.join(app, 'locales/en/app.json'), { title: 'One' });
    put(path.join(app, 'main.js'), "export { catalog } from './src/parla/catalog.js';");

    watcher = (await viteBuild({
      root: app,
      logLevel: 'silent',
      plugins: [parla()],
      build: { watch: {}, lib: { entry: 'main.js', formats: ['es'], fileName: 'main' } },
    })) as Rolldown.RolldownWatcher;
    await eventually(() => {
      expect(chunk(app, 'app')).toContain('One');
    });
    await editAndAdd(app);
  });

  it('prunes in `vite build`, and not in `vite build --watch`', async () => {
    rmSync(tmp, { recursive: true, force: true });
    put(
      path.join(app, 'parla.config.ts'),
      configModule({
        locales: ['en'],
        namespaces: { app: { format: 'icu', path: 'locales/{locale}/app.json' } },
        usage: { include: ['main.js'], prune: true },
      }),
    );
    put(path.join(app, 'locales/en/app.json'), { title: 'One', gone: 'Gone' });
    put(
      path.join(app, 'main.js'),
      "import { app } from './src/parla/namespaces/app.js';\nexport const title = (parla) => parla.load([app]).then((t) => t.app.title());\n",
    );
    const options = {
      root: app,
      logLevel: 'silent' as const,
      plugins: [parla()],
      build: { lib: { entry: 'main.js', formats: ['es' as const], fileName: 'main' } },
    };
    await viteBuild(options);
    expect(chunk(app, 'app')).toContain('One');
    expect(chunk(app, 'app')).not.toContain('Gone');

    watcher = (await viteBuild({
      ...options,
      build: { ...options.build, watch: {} },
    })) as Rolldown.RolldownWatcher;
    await eventually(() => {
      expect(chunk(app, 'app')).toContain('Gone');
    });
  });

  it('writes whole again a chunk a pruned build beside it leaves out, outside its root', async () => {
    rmSync(tmp, { recursive: true, force: true });
    const owner = path.join(tmp, 'i18n');
    put(
      path.join(owner, 'parla.config.ts'),
      configModule({
        locales: ['en'],
        namespaces: { app: { format: 'icu', path: 'locales/{locale}/app.json' } },
        usage: { include: ['main.js'], prune: true },
      }),
    );
    put(path.join(owner, 'locales/en/app.json'), { title: 'One', gone: 'Gone' });
    put(
      path.join(owner, 'main.js'),
      "import { app } from './src/parla/namespaces/app.js';\nexport const title = (parla) => parla.load([app]).then((t) => t.app.title());\n",
    );
    put(path.join(app, 'index.html'), '');
    server = await createServer({
      root: app,
      logLevel: 'silent',
      server: { port: 0, ws: false },
      plugins: [parla({ root: '../i18n' })],
    });
    await server.listen();
    expect(chunk(owner, 'app')).toContain('Gone');
    await settle();
    await build({ cwd: owner, usage: true });
    await eventually(() => {
      expect(chunk(owner, 'app')).toContain('Gone');
    });
  });

  it('follows a config that lists catalogs from disk in `vite build --watch`', async () => {
    rmSync(tmp, { recursive: true, force: true });
    put(path.join(app, 'parla.config.ts'), FROM_DISK);
    put(path.join(app, 'locales/en/app.json'), { title: 'One' });
    put(path.join(app, 'main.js'), "export { catalog } from './src/parla/catalog.js';");
    watcher = (await viteBuild({
      root: app,
      logLevel: 'silent',
      plugins: [parla()],
      build: { watch: {}, lib: { entry: 'main.js', formats: ['es'], fileName: 'main' } },
    })) as Rolldown.RolldownWatcher;
    await eventually(() => {
      expect(chunk(app, 'app')).toContain('One');
    });
    await addFromDisk(app);
  });
});

/** `app` in en and it, where it leaves out `missing`. */
function partly(missing: Array<string>, title = 'Uno'): void {
  put(
    path.join(app, 'parla.config.ts'),
    configModule({
      locales: ['en', 'it'],
      namespaces: { app: { format: 'icu', path: 'locales/{locale}/app.json' } },
    }),
  );
  put(path.join(app, 'locales/en/app.json'), { title: 'One', a: 'A', b: 'B' });
  put(
    path.join(app, 'locales/it/app.json'),
    Object.fromEntries(
      Object.entries({ title, a: 'A', b: 'B' }).filter(([k]) => !missing.includes(k)),
    ),
  );
}

describe('the Vite plugin warns once', { timeout: 20_000 }, () => {
  let server: ViteDevServer | undefined;

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  it('per problem across dev rebuilds', async () => {
    rmSync(tmp, { recursive: true, force: true });
    partly(['a']);
    put(path.join(app, 'index.html'), '<script type="module" src="/main.js"></script>');
    put(path.join(app, 'main.js'), '');
    const { logger, lines } = capture();
    server = await createServer({
      root: app,
      logLevel: 'silent',
      customLogger: logger,
      server: { port: 0, ws: false },
      plugins: [parla()],
    });
    await server.listen();
    const warning =
      '[parla] warning [missing-translation] app › it › a: untranslated, using "en" (locales/it/app.json)';
    expect(lines).toStrictEqual([warning]);
    await writeUntil(path.join(app, 'locales/it/app.json'), { title: 'Due', b: 'B' }, () => {
      expect(chunk(app, 'app', 'it')).toContain('Due');
    });
    expect(lines).toStrictEqual([warning]);
    await writeUntil(path.join(app, 'locales/it/app.json'), { title: 'Tre' }, () => {
      expect(chunk(app, 'app', 'it')).toContain('Tre');
    });
    expect(lines).toStrictEqual([warning, warning.replace('› a:', '› b:')]);
  });

  it('per problem across build environments', async () => {
    rmSync(tmp, { recursive: true, force: true });
    partly(['a', 'b']);
    put(path.join(app, 'client.js'), 'export const client = 1;');
    put(path.join(app, 'server.js'), 'export const server = 1;');
    const { logger, lines } = capture();
    const builder = await createBuilder({
      root: app,
      logLevel: 'silent',
      customLogger: logger,
      plugins: [parla()],
      builder: {},
      environments: {
        client: { build: { outDir: 'dist/client', rolldownOptions: { input: 'client.js' } } },
        ssr: { build: { outDir: 'dist/ssr', ssr: 'server.js' } },
      },
    });
    await builder.buildApp();
    expect(lines).toStrictEqual([
      '[parla] warning [missing-translation] app › it › a, b: untranslated, using "en" (locales/it/app.json)',
    ]);
  });

  it('reports errors as errors in dev, and a config that breaks', async () => {
    rmSync(tmp, { recursive: true, force: true });
    partly([]);
    put(path.join(app, 'index.html'), '<script type="module" src="/main.js"></script>');
    put(path.join(app, 'main.js'), '');
    const { logger, lines, errors } = capture();
    server = await createServer({
      root: app,
      logLevel: 'silent',
      customLogger: logger,
      server: { port: 0, ws: false },
      plugins: [parla()],
    });
    await server.listen();
    await writeUntil(
      path.join(app, 'locales/it/app.json'),
      { title: '{oops', a: 'A', b: 'B' },
      () => {
        expect(errors).toHaveLength(1);
      },
    );
    expect(errors[0]).toMatch(/^\[parla\] error {3}\[invalid-syntax\] app › it › title:/);
    await writeUntil(path.join(app, 'parla.config.ts'), 'throw new Error("boom");\n', () => {
      expect(errors).toHaveLength(2);
    });
    expect(errors[1]).toMatch(/^parla: Cannot load .*parla\.config\.ts: boom$/);
    // another save, as broken: nothing more
    put(path.join(app, 'parla.config.ts'), 'throw new Error("boom"); // still\n');
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
    expect(errors).toHaveLength(2);
    expect(lines).toStrictEqual([]);
  });

  it('shows catalog errors in the overlay, also after a reload, until they are fixed', async () => {
    rmSync(tmp, { recursive: true, force: true });
    partly([]);
    put(path.join(app, 'index.html'), '<script type="module" src="/main.js"></script>');
    put(path.join(app, 'main.js'), '');
    const { logger } = capture();
    server = await createServer({
      root: app,
      customLogger: logger,
      server: { port: 0 },
      legacy: { skipWebSocketTokenCheck: true },
      plugins: [parla()],
    });
    await server.listen();
    const address = server.httpServer?.address() as AddressInfo | undefined;
    const sockets: Array<WebSocket> = [];
    const links: Array<unknown> = [];
    /** A page: what the dev server sends it. */
    const open = (): Array<string> => {
      const received: Array<string> = [];
      const socket = new WebSocket(`ws://localhost:${address?.port}`, 'vite-hmr');
      socket.addEventListener('message', ({ data }) => {
        const payload = JSON.parse(String(data)) as {
          type: string;
          err?: { message: string; loc?: unknown };
        };
        received.push(payload.err?.message ?? payload.type);
        links.push(payload.err?.loc);
      });
      sockets.push(socket);
      return received;
    };
    const page = open();
    await eventually(() => {
      expect(page).toStrictEqual(['connected']);
    });
    const broken = expect.stringMatching(
      /^error {3}\[invalid-syntax\] app › it › title: .* \(locales\/it\/app\.json:2:3\)$/,
    ) as unknown;
    await writeUntil(
      path.join(app, 'locales/it/app.json'),
      { title: '{oops', a: 'A', b: 'B' },
      () => {
        expect(page).toContainEqual(broken);
      },
    );
    expect(links).toContainEqual({
      file: path.join(app, 'locales/it/app.json'),
      line: 2,
      column: 3,
    });
    // The watcher's last events: what comes after is sent because the page connects.
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
    const seen = page.length;
    const reloaded = open();
    await eventually(() => {
      expect(reloaded).toStrictEqual(['connected', broken]);
    });
    await writeUntil(
      path.join(app, 'locales/it/app.json'),
      { title: 'Uno', a: 'A', b: 'B' },
      () => {
        expect(page.slice(seen)).toContain('full-reload');
      },
    );
    const fixed = open();
    await writeUntil(path.join(app, 'parla.config.ts'), 'throw new Error("boom");\n', () => {
      expect(fixed).toContainEqual(expect.stringMatching(/^parla: Cannot load .*: boom$/));
    });
    for (const socket of sockets) {
      socket.close();
    }
  });

  it('fails a build on catalog errors, printed once', async () => {
    rmSync(tmp, { recursive: true, force: true });
    partly([]);
    put(path.join(app, 'locales/en/app.json'), { title: '{oops', a: 'A', b: 'B' });
    put(path.join(app, 'main.js'), 'export const x = 1;');
    const { logger, errors } = capture();
    await expect(
      viteBuild({
        root: app,
        logLevel: 'silent',
        customLogger: logger,
        plugins: [parla()],
        build: { lib: { entry: 'main.js', formats: ['es'], fileName: 'main' } },
      }),
    ).rejects.toThrow('parla: catalog errors, see above');
    expect(errors.filter((line) => line.startsWith('[parla]'))).toHaveLength(1);
  });
});
