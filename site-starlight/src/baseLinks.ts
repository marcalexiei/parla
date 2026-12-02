interface Attribute {
  readonly type: string;
  readonly name?: string;
  value?: unknown;
}

interface Node {
  readonly type: string;
  readonly tagName?: string;
  readonly properties?: { href?: unknown };
  readonly attributes?: ReadonlyArray<Attribute>;
  readonly children?: ReadonlyArray<Node>;
}

const local = (href: unknown): href is string => typeof href === 'string' && /^\/(?!\/)/.test(href);

/**
 * Astro leaves `/core/loading` in Markdown as is: this adds the base, to links and to a
 * component's `href`, before the links validator reads them.
 */
export function baseLinks({ base }: { base: string }) {
  return (tree: Node): void => {
    const walk = (node: Node): void => {
      if (node.tagName === 'a' && node.properties && local(node.properties.href)) {
        node.properties.href = `${base}${node.properties.href}`;
      }
      for (const attribute of node.attributes ?? []) {
        if (attribute.name === 'href' && local(attribute.value)) {
          attribute.value = `${base}${attribute.value}`;
        }
      }
      for (const child of node.children ?? []) {
        walk(child);
      }
    };
    walk(tree);
  };
}
