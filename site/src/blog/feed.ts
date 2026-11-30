import type { Plugin } from 'vite';

import { readPosts } from './readPosts.ts';
import type { PostMeta } from './readPosts.ts';

const SITE = 'https://marcalexiei.github.io/parla';

const escape = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function item({ title, description, date, slug }: PostMeta): string {
  const link = `${SITE}/blog/${slug}/`;
  return `<item>
<title>${escape(title)}</title>
<link>${link}</link>
<guid>${link}</guid>
<description>${escape(description)}</description>
<pubDate>${date.toUTCString()}</pubDate>
</item>`;
}

/** Writes the blog's `rss.xml`: Vocs has a feed builder, which it does not export. */
export function feed(): Plugin {
  return {
    name: 'parla-site:feed',
    applyToEnvironment: ({ name }) => name === 'client',
    generateBundle() {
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
${readPosts()
  .map((post) => item(post))
  .join('\n')}
</channel>
</rss>
`,
      });
    },
  };
}
