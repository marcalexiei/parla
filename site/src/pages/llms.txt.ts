import type { APIRoute } from 'astro';

import { markdownPages, markdownResponse, markdownUrl } from '../llms.ts';
import { pageList } from '../markdown.ts';
import { description } from '../site.ts';

/** The index of the docs, as llmstxt.org lays it out. */
export const GET: APIRoute = () =>
  markdownResponse(
    `# Parla

> ${description}

Those of the installed version also ship in \`node_modules/@parlajs/core/docs/\`.

## Docs

${pageList(markdownPages(), markdownUrl)}
`,
    'text/plain',
  );
