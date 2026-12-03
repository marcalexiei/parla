import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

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
  const result = spawnSync(process.execPath, [path.join(repo, 'scripts/agent-docs.ts'), out], {
    encoding: 'utf8',
  });
  // Slashes on Windows too, as the slugs have
  const files = readdirSync(out, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.md'))
    .map((file) => file.replaceAll(path.sep, '/'));

  it('are every page of the sidebar', () => {
    expect(result.status).toBe(0);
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
title: 'A demo'
description: One page
---

import { Demo } from './Demo.tsx';

See [loading](/core/loading#without-suspense) and [home](/).

<PackageManagers add="@parlajs/react" dev="@parlajs/compiler" run="parla init" />

<Demo client:visible />

<Tabs syncKey="icu-mf2">
<TabItem label="ICU">

\`\`\`tsx
<Demo />
\`\`\`

</TabItem>
</Tabs>
`,
    );
    expect(toMarkdown(page, (slug, hash) => `<${slug}>${hash}`)).toBe(`# A demo

One page

See [loading](<core/loading>#without-suspense) and [home](https://parlajs.github.io/parla/).

\`\`\`sh
npm install @parlajs/react
npm install -D @parlajs/compiler
npx parla init
\`\`\`

(A live demo, on the site.)

ICU:

\`\`\`tsx
<Demo />
\`\`\`
`);
  });
});
