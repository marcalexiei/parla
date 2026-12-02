import type { Model } from 'messageformat';

/** The keys the variants give selector `at`, and whether one is the catch-all `*`. */
export function keysAt(msg: Model.SelectMessage, at: number): { keys: Set<string>; open: boolean } {
  const keys = new Set<string>();
  let open = false;
  for (const v of msg.variants) {
    const key = v.keys[at];
    if (key?.type === '*') {
      open = true;
    } else if (key) {
      keys.add(key.value);
    }
  }
  return { keys, open };
}

/**
 * The params each key of the `:string` selector `at` needs, `null` for any other string; `undefined`
 * when every key needs the same. `shared` are read outside any variant, `reads` by each variant.
 */
export function branchNeeds(
  msg: Model.SelectMessage,
  {
    at,
    shared,
    reads,
  }: { at: number; shared: ReadonlySet<string>; reads: ReadonlyArray<Set<string>> },
): Map<string | null, Set<string>> | undefined {
  const keyOf = (v: Model.Variant): string | null => {
    const key = v.keys[at];
    return !key || key.type === '*' ? null : key.value;
  };
  const readBy = (match: (v: Model.Variant) => boolean): Set<string> => {
    const out = new Set(shared);
    for (const [n, v] of msg.variants.entries()) {
      for (const param of match(v) ? (reads[n] ?? []) : []) {
        out.add(param);
      }
    }
    return out;
  };
  const needs = new Map<string | null, Set<string>>();
  for (const key of new Set(msg.variants.map(keyOf))) {
    if (key === null) {
      needs.set(
        null,
        readBy((v) => keyOf(v) === null),
      );
      continue;
    }
    // First, the selector decides alone where a variant has `*` for every other selector.
    const covered =
      at === 0 &&
      msg.variants.some(
        (v) => keyOf(v) === key && v.keys.every((k, j) => j === 0 || k.type === '*'),
      );
    needs.set(
      key,
      readBy((v) => keyOf(v) === key || (!covered && keyOf(v) === null)),
    );
  }
  const sets = [...needs.values()];
  const differ = sets.some(
    (set) => set.size !== sets[0]?.size || [...set].some((p) => !sets[0]?.has(p)),
  );
  return differ ? needs : undefined;
}
