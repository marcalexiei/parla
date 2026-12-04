export type Node = { type: string; start: number; end: number } & Record<string, unknown>;

export const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';

export const stringValue = (node: unknown): string | undefined =>
  isNode(node) && node.type === 'Literal' && typeof node['value'] === 'string'
    ? node['value']
    : undefined;

export interface Segment {
  readonly name: string;
  readonly start: number;
  readonly end: number;
}

export interface Chain {
  readonly root: Node;
  /** Up to the first key chosen at run time. */
  readonly segments: ReadonlyArray<Segment>;
  /** Whether no key is chosen at run time: `t.cart[key]` is not static. */
  readonly isStatic: boolean;
  /** Every member expression of the chain. */
  readonly members: ReadonlyArray<Node>;
}

/** A member's name, as `.items` or `['items']`; undefined for `[key]`. */
export function segmentOf({ computed, property }: Node): Segment | undefined {
  if (!isNode(property)) {
    return undefined;
  }
  const { start, end } = property;
  if (!computed) {
    return { name: property['name'] as string, start, end };
  }
  const name = stringValue(property);
  return name === undefined ? undefined : { name, start: start + 1, end: end - 1 };
}

/** `t.cart.items` → root `t`, segments `cart` and `items`; undefined unless its root is a name or `name()`. */
export function memberChain(node: Node): Chain | undefined {
  const members: Array<Node> = [];
  let current: unknown = node;
  while (isNode(current) && current.type === 'MemberExpression') {
    members.unshift(current);
    current = current['object'];
  }
  // Solid's accessor: `t().checkout.title()`.
  if (
    isNode(current) &&
    current.type === 'CallExpression' &&
    (current['arguments'] as Array<unknown>).length === 0
  ) {
    current = current['callee'];
  }
  if (!isNode(current) || current.type !== 'Identifier' || members.length === 0) {
    return undefined;
  }
  const segments: Array<Segment> = [];
  for (const member of members) {
    const segment = segmentOf(member);
    if (!segment) {
      break;
    }
    segments.push(segment);
  }
  return { root: current, segments, isStatic: segments.length === members.length, members };
}

export const keyOf = (key: ReadonlyArray<Segment>): string => key.map(({ name }) => name).join('.');

/** Names of an object literal's keys, or undefined when a spread or computed key hides some. */
export function staticKeys(node: unknown): Array<string> | undefined {
  if (!isNode(node) || node.type !== 'ObjectExpression') {
    return undefined;
  }
  const keys: Array<string> = [];
  for (const property of node['properties'] as Array<Node>) {
    const { key } = property;
    if (property.type !== 'Property' || property['computed'] || !isNode(key)) {
      return undefined;
    }
    if (key.type === 'Identifier') {
      keys.push(key['name'] as string);
    } else if (key.type === 'Literal') {
      keys.push(String(key['value']));
    }
  }
  return keys;
}
