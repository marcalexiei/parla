import type { SelectorValue } from './runtime.ts';

/**
 * Each key ranks exact match 0, plural category 1, catch-all 2, read as base-3 digits so the first
 * differing key decides; `Infinity` when a key does not match.
 */
function scoreOf(
  keys: ReadonlyArray<string | null>,
  selectors: ReadonlyArray<SelectorValue>,
): number {
  let score = 0;
  // Indexed loops: `entries()` measured 2–5× slower in this hot path.
  for (let j = 0; j < keys.length; j += 1) {
    const key = keys[j];
    const sel = selectors[j];
    let rank: number;
    if (key === null) {
      rank = 2;
    } else if (!sel) {
      return Infinity;
    } else if ('s' in sel) {
      if (key !== sel.s) {
        return Infinity;
      }
      rank = 0;
    } else if (key === sel.cat) {
      rank = 1;
      // A letter starts a category, never a number: parsing costs more than the rest of `pick`.
    } else if ((key?.codePointAt(0) ?? 65) < 65 && Number(key) === sel.n) {
      rank = 0;
    } else {
      return Infinity;
    }
    score = score * 3 + rank;
  }
  return score;
}

/** Index of the best matching variant; `null` keys are catch-alls. */
export function pick(
  selectors: Array<SelectorValue>,
  variants: ReadonlyArray<ReadonlyArray<string | null>>,
): number {
  let best = variants.length - 1;
  let bestScore = Infinity;
  for (let i = 0; i < variants.length; i += 1) {
    const score = scoreOf(variants[i] ?? [], selectors);
    if (score < bestScore) {
      best = i;
      bestScore = score;
    }
  }
  return best;
}
