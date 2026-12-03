/**
 * @file The docs as plain Markdown, for coding agents: the site serves it, and `@parlajs/core`
 * ships it. Node imports this module too, so it imports no Astro.
 */

import { base, sidebar, site } from './site.ts';

/** A docs page, from its frontmatter and MDX body. */
export interface Page {
  readonly slug: string;
  readonly title: string;
  readonly description: string | undefined;
  readonly body: string;
}

/** Where a link to a shipped page goes, given its slug and `#hash`. */
type Href = (slug: string, hash: string) => string;

interface Item {
  readonly slug?: string;
  readonly items?: ReadonlyArray<Item>;
}

/** The sidebar's pages, in its order: the home page and the blog are not docs. */
export function pageSlugs(): Array<string> {
  const walk = (items: ReadonlyArray<unknown>): Array<string> =>
    items.flatMap((item) => {
      const { slug, items: children = [] } = item as Item;
      return [...(slug === undefined ? [] : [slug]), ...walk(children)];
    });
  return walk(sidebar);
}

/** A YAML scalar without its quotes. */
function unquote(value: string): string {
  if (/^'.*'$/.test(value)) {
    return value.slice(1, -1).replaceAll("''", "'");
  }
  return /^".*"$/.test(value) ? (JSON.parse(value) as string) : value;
}

/** A one-line frontmatter value, plain or quoted. */
function scalar(text: string, key: string): string | undefined {
  const { value } = new RegExp(`^${key}:\\s*(?<value>.*)$`, 'm').exec(text)?.groups ?? {};
  return value && unquote(value);
}

/** Reads a page from its `.mdx` file's text. */
export function parsePage(slug: string, text: string): Page {
  const { frontmatter = '', body = text } =
    /^---\n(?<frontmatter>[\s\S]*?)\n---\n(?<body>[\s\S]*)$/.exec(text)?.groups ?? {};
  return {
    slug,
    title: scalar(frontmatter, 'title') ?? slug,
    description: scalar(frontmatter, 'description'),
    body,
  };
}

function attributes(tag: string): Partial<Record<string, string>> {
  const found: Partial<Record<string, string>> = {};
  for (const { groups: { name = '', value = '' } = {} } of tag.matchAll(
    /(?<name>\w+)="(?<value>[^"]*)"/g,
  )) {
    found[name] = value;
  }
  return found;
}

/** `<PackageManagers>` as npm commands: an agent maps them to the app's package manager. */
function install(tag: string): Array<string> {
  const { add, dev, run } = attributes(tag);
  const commands = [
    add === undefined ? '' : `npm install ${add}`,
    dev === undefined ? '' : `npm install -D ${dev}`,
    run === undefined ? '' : `npx ${run}`,
  ];
  return ['```sh', ...commands.filter(Boolean), '```'];
}

/** A line of prose: components become Markdown, or nothing; links go through `href`. */
function prose(line: string, href: Href): Array<string> {
  if (/^import .+ from '.+';?$/.test(line) || /^<\/?Tabs\b.*>$|^<\/TabItem>$/.test(line)) {
    return [];
  }
  if (line.startsWith('<PackageManagers')) {
    return install(line);
  }
  if (line.startsWith('<TabItem')) {
    const { label = '' } = attributes(line);
    return [`${label}:`];
  }
  // By name: an unknown component stays, and the docs spec fails on it.
  if (/^<\w*Demo\b.*\/>$/.test(line)) {
    return ['(A live demo, on the site.)'];
  }
  const slugs = pageSlugs();
  return [
    line.replaceAll(
      /\]\(\/(?<slug>[^)#\s]*?)\/?(?<hash>#[^)\s]*)?\)/g,
      (...[, slug = '', hash = '']: Array<string>) =>
        // The home page and the blog stay on the site.
        `](${slugs.includes(slug) ? href(slug, hash) : `${site}${base}/${slug}${slug && '/'}${hash}`})`,
    ),
  ];
}

/** A page as Markdown: its title and description, then the body without MDX. */
export function toMarkdown({ title, description, body }: Page, href: Href): string {
  let fenced = false;
  const lines: Array<string> = [];
  for (const line of body.split('\n')) {
    const fence = line.trimStart().startsWith('```');
    fenced = fence ? !fenced : fenced;
    lines.push(...(fence || fenced ? [line] : prose(line, href)));
  }
  const text = lines
    .join('\n')
    .trim()
    .replaceAll(/\n{3,}/g, '\n\n');
  return `# ${title}\n\n${description === undefined ? '' : `${description}\n\n`}${text}\n`;
}

/** A list of pages, one link and description each: the shape of `llms.txt`. */
export const pageList = (pages: ReadonlyArray<Page>, href: Href): string =>
  pages
    .map(
      ({ slug, title, description }) =>
        `- [${title}](${href(slug, '')})${description ? `: ${description}` : ''}`,
    )
    .join('\n');
