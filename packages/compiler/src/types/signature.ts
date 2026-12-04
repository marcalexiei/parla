import type { MessageInfo, ParamKind } from '../compile/info.ts';

import { prop } from './names.ts';

/** Collapses every use of one parameter into a single TS type. */
export function paramType(kinds: ReadonlyArray<ParamKind>): string {
  if (kinds.some((k) => k.kind === 'list')) {
    return 'ReadonlyArray<string>';
  }
  if (kinds.some((k) => k.kind === 'number')) {
    return 'number';
  }
  if (kinds.some((k) => k.kind === 'date')) {
    return 'Date | number';
  }
  const selects = kinds.filter((k) => k.kind === 'select');
  if (selects.length > 0) {
    // sorted: a translation may list the variants in another order
    const keys = [...new Set(selects.flatMap((s) => s.keys))]
      .toSorted()
      .map((k) => JSON.stringify(k));
    if (selects.some((s) => s.open)) {
      keys.push('(string & {})');
    }
    return keys.join(' | ') || 'string';
  }
  if (kinds.some((k) => k.kind === 'string')) {
    return 'string';
  }
  return 'string | number';
}

/** A select param's listed keys as a type, `undefined` unless it also takes any other string. */
function listedKeys(kinds: ReadonlyArray<ParamKind>): string | undefined {
  const selects = kinds.filter((k) => k.kind === 'select');
  if (
    selects.every((s) => !s.open) ||
    kinds.some((k) => k.kind === 'number' || k.kind === 'date' || k.kind === 'list')
  ) {
    return undefined;
  }
  const keys = new Set(selects.flatMap((s) => s.keys));
  return keys.size > 0
    ? [...keys.add('other')]
        .toSorted()
        .map((k) => JSON.stringify(k))
        .join(' | ')
    : undefined;
}

/** One params object: `names` typed by their uses, `selected` overriding a selector's type. */
function fields(
  info: MessageInfo,
  {
    names,
    defaults,
    selected,
  }: {
    names: Iterable<string>;
    defaults: ReadonlySet<string>;
    selected?: [param: string, type: string];
  },
): { fields: Array<string>; required: number } {
  const out = [...names]
    .toSorted((a, b) => a.localeCompare(b))
    .map((name) => {
      const kinds = info.params.get(name) ?? [];
      const keys = listedKeys(kinds);
      const open = keys === undefined ? paramType(kinds) : `${keys} | Other<G>`;
      const type = name === selected?.[0] ? selected[1] : open;
      return `${prop(name)}: ${type}`;
    });
  let required = out.length;
  for (const tag of [...info.markup].toSorted()) {
    if (!info.params.has(tag)) {
      const optional = defaults.has(tag);
      out.push(`${prop(tag)}${optional ? '?' : ''}: Markup<Node>`);
      required += optional ? 0 : 1;
    }
  }
  return { fields: out, required };
}

/** Any `string` but a literal, which only a generic tells apart: a literal makes `Record` a required key. */
export const OTHER =
  'type Other<G extends string> = G extends string ? {} extends Record<G, 1> ? G : never : never;';

/** `defaults`: markup the runtime renders when a call leaves it out (the config's `markup`). */
export function signature(info: MessageInfo, defaults: ReadonlySet<string> = new Set()): string {
  const ret = info.rich ? 'Node' : 'string';
  const { branches } = info;
  if (branches) {
    // One member per key, so a key's own params are required only with it; `string` last.
    const every = new Set([...branches.needs.values()].flatMap((names) => [...names]));
    const members = [...branches.needs]
      .toSorted(
        ([a], [b]) => Number(a === null) - Number(b === null) || String(a).localeCompare(String(b)),
      )
      .map(([key, names]) => {
        // a plain `string` may hold any key, so it needs every branch's params; a literal must be listed
        const [type, needed] =
          key === null ? ['"other" | Other<G>', every] : [JSON.stringify(key), names];
        return `{ ${fields(info, { names: needed, defaults, selected: [branches.param, type] }).fields.join('; ')} }`;
      });
    return `<G extends string>(params: ${members.join(' | ')}): ${ret}`;
  }
  const own = fields(info, { names: info.params.keys(), defaults });
  if (own.fields.length === 0) {
    return info.rich ? '(): Node' : ': Text';
  }
  // One `G` for every select, as a union of methods with different type params is not callable.
  const generic = own.fields.some((f) => f.includes('Other<G>')) ? '<G extends string>' : '';
  return `${generic}(params${own.required === 0 ? '?' : ''}: { ${own.fields.join('; ')} }): ${ret}`;
}
