import type { Model } from 'messageformat';

export type Value = Model.Literal | Model.VariableRef;

export type Options = Record<string, Value>;

export const literal = (value: string): Model.Literal => ({ type: 'literal', value });

/** A literal's value, which must be one of `allowed`; a variable cannot name fields at build time. */
export function chosen(
  name: string,
  { value, allowed }: { value: Value; allowed: ReadonlySet<string> },
): string {
  if (value.type !== 'literal') {
    throw new Error(`${name} must be a literal`);
  }
  if (!allowed.has(value.value)) {
    throw new Error(`${name} must be one of ${[...allowed].join(', ')}, not "${value.value}"`);
  }
  return value.value;
}
