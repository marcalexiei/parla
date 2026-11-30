import type { ReactNode } from 'react';

const format = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

export function PostDate({ date }: { date: string }): ReactNode {
  return (
    <time className="blog-date" dateTime={date}>
      {format.format(new Date(date))}
    </time>
  );
}
