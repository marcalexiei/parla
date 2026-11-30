'use client';
import type { ReactNode } from 'react';
import { Link, MdxPageContext } from 'vocs';

import { PostDate } from './PostDate.tsx';

/** A post's date and author, from its frontmatter; nothing on the index, which has no date. */
export function Byline(): ReactNode {
  const { frontmatter } = MdxPageContext.use();
  const date = frontmatter?.['date'];
  if (typeof date !== 'string') {
    return null;
  }
  return (
    <p className="blog-byline">
      <Link to="/blog">Blog</Link>
      <PostDate date={date} />
      <span>{frontmatter?.author}</span>
    </p>
  );
}
