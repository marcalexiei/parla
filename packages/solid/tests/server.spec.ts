import { spawnSync } from 'node:child_process';
import path from 'node:path';

import { hydrate } from '@solidjs/web';
import { describe, expect, it } from 'vitest';

import { createParla } from '../src/index.ts';

import { App, catalog, notes } from './notes.ts';

// Solid picks its server build through Node's own condition, which this project's tests replace.
function render(ahead: boolean): string {
  const script = `
import { generateHydrationScript, renderToStream } from '@solidjs/web';
import { createParla } from './src/index.ts';
import { App, catalog, notes } from './tests/notes.ts';

const parla = createParla({ catalog });
${ahead ? 'await parla.load([notes]);' : ''}
const html = await renderToStream(() => App(parla));
console.log(generateHydrationScript() + html);
`;
  const run = spawnSync(
    process.execPath,
    ['--conditions=@parlajs/source', '--input-type=module', '-e', script],
    { cwd: path.join(import.meta.dirname, '..'), encoding: 'utf8' },
  );
  expect(run.stderr).toBe('');
  return run.stdout;
}

const SCRIPT = /<script[^>]*>(?<code>[\s\S]*?)<\/script>/g;

const textOf = (html: string): string =>
  html
    .replaceAll(SCRIPT, '')
    .replaceAll(/<!--.*?-->/g, '')
    .trim();

describe('on a server', () => {
  it('renders namespaces loaded ahead', () => {
    expect(textOf(render(true))).toBe('A *bold* note');
  });

  it('renders namespaces it loads while streaming, whose functions are not serialized', () => {
    expect(textOf(render(false))).toBe('A *bold* note');
  });
});

describe('hydrating what a server loaded', () => {
  it('leaves loads that settle, though Solid fakes Promise in the memos it adopts', async () => {
    const html = render(false);
    for (const { groups } of html.matchAll(SCRIPT)) {
      // oxlint-disable-next-line no-eval -- runs the server's scripts, as a browser does
      (0, eval)(groups?.['code'] ?? '');
    }
    document.body.innerHTML = textOf(html);
    const parla = createParla({ catalog });
    const dispose = hydrate(() => App(parla), document.body);
    const timeout = new Promise((resolve) => {
      setTimeout(resolve, 500, 'never settled');
    });
    await expect(Promise.race([parla.load([notes]), timeout])).resolves.toHaveProperty('notes');
    dispose();
  });
});
