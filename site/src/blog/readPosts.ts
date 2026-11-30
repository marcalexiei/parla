import { readdirSync, readFileSync } from 'node:fs';

const POSTS = new URL('../pages/blog/', import.meta.url);

export interface PostMeta {
  readonly title: string;
  readonly description: string;
  readonly date: Date;
  /** Under `/blog/`. */
  readonly slug: string;
}

function postOf(file: string): PostMeta {
  const source = readFileSync(new URL(file, POSTS), 'utf8');
  const read = (line: RegExp): string => {
    const text = line.exec(source)?.groups?.['text'];
    if (text === undefined) {
      throw new Error(`[blog] ${file} has no match for ${String(line)}`);
    }
    return text;
  };
  return {
    title: read(/^# (?<text>.+)$/mu),
    description: read(/^description: (?<text>.+)$/mu),
    date: new Date(read(/^date: ["']?(?<text>[\d-]+)/mu)),
    slug: file.replace('.mdx', ''),
  };
}

/** Every post, newest first, for what runs outside Vite's graph. */
export const readPosts = (): Array<PostMeta> =>
  readdirSync(POSTS)
    .filter((file) => file.endsWith('.mdx') && file !== 'index.mdx')
    .map((file) => postOf(file))
    .toSorted((a, b) => b.date.getTime() - a.date.getTime());
