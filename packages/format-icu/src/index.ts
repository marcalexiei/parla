import { mf1ToMessageData } from '@messageformat/icu-messageformat-1';
import { parse } from '@messageformat/parser';
import type { Model } from 'messageformat';

import { normalize } from './normalize.ts';
import { quoteTags } from './tags.ts';
import { check, keepNumbers, limitVariants } from './tokens.ts';

/** The compiler's `icu` format: parses one message into the MF2 data model, or throws. */
export const icu = {
  name: 'icu',
  parse: (source: string): Model.Message => {
    let ast;
    try {
      ast = parse(quoteTags(source), { strict: false });
    } catch (error) {
      // Past its first line, which ends in `at line 1 col 5:`, the parser quotes the message.
      const [what = ''] = (error as Error).message.split('\n');
      throw new Error(`ICU ${what.replace(/:$/, ' of the message')}`, { cause: error });
    }
    check(ast);
    limitVariants(ast);
    return normalize(mf1ToMessageData(keepNumbers(ast)));
  },
};
