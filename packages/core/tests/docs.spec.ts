import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, it } from 'vitest';

import { pageSlugs, parsePage, toMarkdown } from '../../../site/src/markdown.ts';

const repo = fileURLToPath(new URL('../../..', import.meta.url));
const out = path.join(repo, '.tmp', 'docs-test');

/** The lines outside code blocks. */
const prose = (text: string): Array<string> => {
  let fenced = false;
  return text.split('\n').filter((line) => {
    const fence = line.trimStart().startsWith('```');
    fenced = fence ? !fenced : fenced;
    return !fence && !fenced;
  });
};

describe('the docs @parlajs/core ships', () => {
  let failure: string;
  let files: Array<string>;

  beforeAll(() => {
    const { status, stderr } = spawnSync(
      process.execPath,
      [path.join(repo, 'scripts/agent-docs.ts'), out],
      { encoding: 'utf8' },
    );
    // The script's error, not a missing folder's
    failure = status === 0 ? '' : stderr;
    // Slashes on Windows too, as the slugs have
    files = failure
      ? []
      : readdirSync(out, { recursive: true, encoding: 'utf8' })
          .filter((file) => file.endsWith('.md'))
          .map((file) => file.replaceAll(path.sep, '/'));
  });

  it('are every page of the sidebar', () => {
    expect(failure).toBe('');
    expect(files.toSorted()).toStrictEqual(
      pageSlugs()
        .map((slug) => `${slug}.md`)
        .toSorted(),
    );
  });

  it('are Markdown, whose links reach a shipped page', () => {
    const left = files.flatMap((file) => {
      const lines = prose(readFileSync(path.join(out, file), 'utf8'));
      const targets = [...lines.join('\n').matchAll(/\]\((?!https?:|#)(?<target>[^)#\s]+)/g)];
      return [
        ...lines.filter((line) => /^\s*<\/?[A-Z]|^import /.test(line)),
        ...targets
          .map(({ groups }) => path.join(path.dirname(file), groups?.['target'] ?? ''))
          .filter((target) => !existsSync(path.join(out, target))),
      ];
    });
    expect(left).toStrictEqual([]);
  });
});

describe(toMarkdown, () => {
  it('turns components into Markdown and links into what `href` gives', () => {
    const page = parsePage(
      'core/demo',
      `---
title: 'A demo''s page'
description: "One \\"quoted\\" page"
---

import { Demo } from './Demo.tsx';

See [loading](/core/loading#without-suspense) and [home](/).

<PackageManagers add="@parlajs/react" dev="@parlajs/compiler" run="parla init" />

<Demo client:visible />

<Badge text="Unknown" />

<Tabs syncKey="icu-mf2">
<TabItem label="ICU">

\`\`\`tsx
<Demo />
\`\`\`

</TabItem>
</Tabs>
`,
    );
    expect(toMarkdown(page, (slug, hash) => `<${slug}>${hash}`)).toBe(`# A demo's page

One "quoted" page

See [loading](<core/loading>#without-suspense) and [home](https://parlajs.github.io/parla/).

\`\`\`sh
npm install @parlajs/react
npm install -D @parlajs/compiler
npx parla init
\`\`\`

(A live demo, on the site.)

<Badge text="Unknown" />

ICU:

\`\`\`tsx
<Demo />
\`\`\`
`);
  });
});
