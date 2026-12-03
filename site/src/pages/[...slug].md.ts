import type { APIRoute, GetStaticPaths, GetStaticPathsResult } from 'astro';

import { markdownPages, markdownResponse } from '../llms.ts';

export const getStaticPaths = ((): GetStaticPathsResult =>
  markdownPages().map(({ slug, markdown }) => ({
    params: { slug },
    props: { markdown },
  }))) satisfies GetStaticPaths;

/** Each docs page as Markdown, at its URL with `.md`. */
export const GET: APIRoute<{ markdown: string }> = ({ props }) => markdownResponse(props.markdown);
