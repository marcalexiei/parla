import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { build } from '../src/build.ts';
import { AGENT_RULES } from '../src/init/agents.ts';

import { typecheck } from './typecheck.ts';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const dir = path.join(repo, '.tmp', 'agents-test');
const page = readFileSync(path.join(repo, 'site/src/content/docs/agents.mdx'), 'utf8');

// By path: a fixture under `.tmp/` resolves no workspace package by name.
const bySource = (text: string): string =>
  text.replaceAll(
    /'@parlajs\/(?<name>compiler|format-\w+)'/g,
    (...[, name = '']: Array<string>) =>
      `'${pathToFileURL(path.join(repo, `packages/${name}/src/index.ts`)).href}'`,
  );

describe('the AI agents page', () => {
  it('shows the rules `parla init` writes', () => {
    expect(page).toContain(`\`\`\`md\n${AGENT_RULES}\n\`\`\``);
  });

  it('builds its config and catalogs, and its app type-checks as it says', async () => {
    rmSync(dir, { recursive: true, force: true });
    const files = [...page.matchAll(/```\w+ title="(?<file>[^"]+)"\n(?<code>[\s\S]*?)\n```/g)];
    expect(files.map((match) => match.groups?.['file'])).toStrictEqual([
      'parla.config.ts',
      'locales/en/checkout.json',
      'locales/en/common.json',
      'src/app.ts',
    ]);
    for (const { groups: { file = '', code = '' } = {} } of files) {
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      writeFileSync(path.join(dir, file), file === 'parla.config.ts' ? bySource(code) : code);
    }

    const { diagnostics } = await build({ cwd: dir });
    // Only English is written: Italian falls back to it.
    expect(diagnostics.map(({ level, code }) => `${level} ${code}`)).toStrictEqual([
      'warning missing-file',
      'warning missing-file',
    ]);
    expect(typecheck(dir)).toBe('');
  });
});
