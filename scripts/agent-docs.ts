#!/usr/bin/env node
/**
 * @file Writes the docs as Markdown into `packages/core/docs/` (or the folder given), so a coding
 * agent reads those of the installed version, starting from `agents.md`.
 */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { pageList, pageSlugs, parsePage, toMarkdown } from '../site/src/markdown.ts';

const repo = path.join(import.meta.dirname, '..');
const out = path.resolve(process.argv[2] ?? path.join(repo, 'packages/core/docs'));
const pages = pageSlugs().map((slug) =>
  parsePage(slug, readFileSync(path.join(repo, 'site/src/content/docs', `${slug}.mdx`), 'utf8')),
);

rmSync(out, { recursive: true, force: true });
for (const page of pages) {
  const href = (slug: string, hash: string): string =>
    `${path.posix.relative(path.posix.dirname(page.slug), slug)}.md${hash}`;
  const others = pages.filter(({ slug }) => slug !== 'agents');
  const list = page.slug === 'agents' ? `\n## Pages\n\n${pageList(others, href)}\n` : '';
  const target = path.join(out, `${page.slug}.md`);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, `${toMarkdown(page, href)}${list}`);
}
