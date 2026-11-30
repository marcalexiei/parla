import type { ReactNode } from 'react';
import { Link } from 'vocs';

import { PostDate } from './PostDate.tsx';

interface Post {
  readonly title: string;
  readonly description: string;
  readonly date: string;
}

const posts = Object.entries(
  import.meta.glob<Post>(['../pages/blog/*.mdx', '!../pages/blog/index.mdx'], {
    eager: true,
    import: 'frontmatter',
  }),
)
  .map(([path, post]) => ({ ...post, link: path.replace('../pages', '').replace('.mdx', '') }))
  .toSorted((a, b) => b.date.localeCompare(a.date));

/** Every post, newest first. */
export function Posts(): ReactNode {
  return (
    <ul className="blog-posts">
      {posts.map(({ title, description, date, link }) => (
        <li key={link}>
          <PostDate date={date} />
          <Link className="blog-post-title" to={link}>
            {title}
          </Link>
          <p>{description}</p>
        </li>
      ))}
    </ul>
  );
}
