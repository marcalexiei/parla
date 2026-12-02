import type { MessageInfo, ParamKind } from '../compile/info.ts';
import type { ResolvedConfig } from '../config/config.ts';
import { parents } from '../config/fallbacks.ts';
import { paramType } from '../types/signature.ts';

/** A locale with a parent (a fallback or its base) leaves gaps by design; the parent reports its own. */
export function inherits(config: ResolvedConfig, locale: string): boolean {
  return parents(config, locale).some((l) => l !== locale && config.locales.includes(l));
}

const selectKeys = (kinds: ReadonlyArray<ParamKind>): Array<string> =>
  kinds.flatMap((k) => (k.kind === 'select' ? k.keys : []));

/** Whether a param typed by the source's kinds suits the translation's. */
function accepts(own: ReadonlyArray<ParamKind>, source: ReadonlyArray<ParamKind>): boolean {
  const [ownType, sourceType] = [paramType(own), paramType(source)];
  if (ownType === sourceType || ownType === 'string | number') {
    return true;
  }
  const isText = [...own, ...source].every((k) => k.kind === 'select' || k.kind === 'string');
  // A language may need fewer branches, down to none.
  return (
    isText &&
    source.some((k) => k.kind === 'select') &&
    selectKeys(own).every((key) => selectKeys(source).includes(key))
  );
}

/** `$p when $k is "a"`, per param the source needs in a branch and the translation leaves out. */
function branchOmissions(own: MessageInfo, source: MessageInfo): Array<string> {
  const { branches } = source;
  const out = new Map<string, string>();
  if (branches && own.branches?.param === branches.param) {
    for (const [key, needs] of branches.needs) {
      const ownNeeds = own.branches.needs.get(key) ?? own.branches.needs.get(null);
      for (const name of needs) {
        if (own.params.has(name) && ownNeeds?.has(name) === false && !out.has(name)) {
          const when = key === null ? 'another value' : JSON.stringify(key);
          out.set(name, `$${name} when $${branches.param} is ${when}`);
        }
      }
    }
  }
  return [...out.values()];
}

/** What the source message has and a translation leaves out. */
export function omissions(own: MessageInfo, source: MessageInfo): Array<string> {
  const left: Array<string> = [];
  for (const [name, kinds] of source.params) {
    // A language may not need a select, as of gender.
    if (!own.params.has(name) && !kinds.some((k) => k.kind === 'select')) {
      left.push(`$${name}`);
    }
  }
  left.push(...branchOmissions(own, source));
  for (const tag of source.markup) {
    if (!own.markup.has(tag)) {
      left.push(`markup "${tag}"`);
    }
  }
  return left.map((what) => `leaves out ${what}, which the source message has`);
}

/** A translation's params and markup against the source message's. */
export function mismatches(own: MessageInfo, source: MessageInfo): Array<string> {
  const out: Array<string> = [];
  for (const [param, kinds] of own.params) {
    const expected = source.params.get(param);
    if (!expected) {
      out.push(`uses $${param}, which the source message does not have`);
    } else if (!accepts(kinds, expected)) {
      out.push(`$${param} is ${paramType(kinds)} here but ${paramType(expected)} in the source`);
    }
  }
  for (const tag of own.markup) {
    if (!source.markup.has(tag)) {
      out.push(`uses markup "${tag}", which the source message does not have`);
    }
  }
  const { branches } = source;
  if (branches) {
    // The source's type lets a call leave out what its value's branch does not read.
    const ownBranches = own.branches?.param === branches.param ? own.branches : undefined;
    const needs = (info: MessageInfo, key: string | null): Set<string> => {
      const map = info === source ? branches : ownBranches;
      return map?.needs.get(key) ?? map?.needs.get(null) ?? new Set(info.params.keys());
    };
    const keys = new Set([...branches.needs.keys(), ...(ownBranches?.needs.keys() ?? [])]);
    const reported = new Set<string>();
    for (const key of keys) {
      const allowed = needs(source, key);
      for (const param of needs(own, key)) {
        if (source.params.has(param) && !allowed.has(param) && !reported.has(param)) {
          reported.add(param);
          const when = key === null ? 'another value' : JSON.stringify(key);
          out.push(`needs $${param} when $${branches.param} is ${when}, but the source does not`);
        }
      }
    }
  }
  return out;
}
