import { readdirSync, readFileSync } from 'node:fs';

import type { Plugin } from 'vite';

const SITE = 'https://marcalexiei.github.io/parla';
const POSTS = new URL('../pages/blog/', import.meta.url);

const escape = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function item(file: string): { readonly date: Date; readonly xml: string } {
  const source = readFileSync(new URL(file, POSTS), 'utf8');
  const read = (line: RegExp): string => {
    const text = line.exec(source)?.groups?.['text'];
    if (text === undefined) {
      throw new Error(`[feed] ${file} has no match for ${String(line)}`);
    }
    return text;
  };
  const date = new Date(read(/^date: ["']?(?<text>[\d-]+)/mu));
  const link = `${SITE}/blog/${file.replace('.mdx', '')}/`;
  return {
    date,
    xml: `<item>
<title>${escape(read(/^# (?<text>.+)$/mu))}</title>
<link>${link}</link>
<guid>${link}</guid>
<description>${escape(read(/^description: (?<text>.+)$/mu))}</description>
<pubDate>${date.toUTCString()}</pubDate>
</item>`,
  };
}

/** Writes the blog's `rss.xml`: Vocs has a feed builder, which it does not export. */
export function feed(): Plugin {
  return {
    name: 'parla-site:feed',
    applyToEnvironment: ({ name }) => name === 'client',
    generateBundle() {
      const items = readdirSync(POSTS)
        .filter((file) => file.endsWith('.mdx') && file !== 'index.mdx')
        .map((file) => item(file))
        .toSorted((a, b) => b.date.getTime() - a.date.getTime());
      this.emitFile({
        type: 'asset',
        fileName: 'rss.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>Parla blog</title>
<link>${SITE}/blog/</link>
<description>News about Parla.</description>
<atom:link href="${SITE}/rss.xml" rel="self" type="application/rss+xml"/>
${items.map(({ xml }) => xml).join('\n')}
</channel>
</rss>
`,
      });
    },
  };
}
