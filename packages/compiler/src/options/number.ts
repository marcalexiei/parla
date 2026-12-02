import { chosen, literal } from './literal.ts';
import type { Options } from './literal.ts';

const SELECTS: ReadonlySet<string> = new Set(['plural', 'cardinal', 'ordinal', 'exact']);

export function numberOptions(options: Options): Options {
  const { fractionDigits, ...out } = options;
  if (fractionDigits && !(fractionDigits.type === 'literal' && fractionDigits.value === 'auto')) {
    out['minimumFractionDigits'] = fractionDigits;
    out['maximumFractionDigits'] = fractionDigits;
  }
  const { select, useGrouping } = out;
  if (select?.type === 'literal') {
    chosen('select', { value: select, allowed: SELECTS });
  }
  if (useGrouping?.type === 'literal' && useGrouping.value === 'never') {
    out['useGrouping'] = literal('false');
  }
  return out;
}
