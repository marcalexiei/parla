import { describe, expect, it } from 'vitest';

import type { Diagnostic } from '../src/diagnostics.ts';
import { formatDiagnostic } from '../src/diagnostics.ts';
import { jsonPositions, placeDiagnostics } from '../src/generate/positions.ts';

const warning = (key: string): Diagnostic => ({
  level: 'warning',
  code: 'unknown-key',
  key,
  file: '/app/l.json',
  message: 'm',
});

describe(jsonPositions, () => {
  it('finds each dotted key, past strings, escapes and arrays', () => {
    const text = [
      '{',
      String.raw`  "a": "x, \"{\" y",`,
      '  "list": [{ "skip": "1" }, "z"],',
      '  "g": {',
      '    "b": { "c": "C" },',
      String.raw`    "d\u0021": "D"`,
      '  },',
      '  "e.f": "dotted", "a": "again"',
      '}',
    ].join('\n');
    expect(Object.fromEntries(jsonPositions(text))).toStrictEqual({
      a: { line: 8, column: 20 },
      list: { line: 3, column: 3 },
      g: { line: 4, column: 3 },
      'g.b': { line: 5, column: 5 },
      'g.b.c': { line: 5, column: 12 },
      'g.d!': { line: 6, column: 5 },
      'e.f': { line: 8, column: 3 },
    });
  });
});

describe(placeDiagnostics, () => {
  it('asks a format with parseFile to locate keys, and leaves them out when it cannot', () => {
    const located = [warning('a'), warning('gone')];
    placeDiagnostics(located, {
      files: ['/app/l.json'],
      texts: ['a: x'],
      adapter: {
        name: 'yaml',
        parse: () => ({ type: 'message', declarations: [], pattern: [] }),
        parseFile: () => ({ a: 'x' }),
        locate: () => new Map([['a', { line: 1, column: 1 }]]),
      },
    });
    expect(located.map((d) => formatDiagnostic(d, '/app'))).toStrictEqual([
      'warning [unknown-key] a: m (l.json:1:1)',
      'warning [unknown-key] gone: m (l.json)',
    ]);

    const unlocated = [warning('a')];
    placeDiagnostics(unlocated, {
      files: ['/app/l.json'],
      texts: ['a: x'],
      adapter: {
        name: 'yaml',
        parse: () => ({ type: 'message', declarations: [], pattern: [] }),
        parseFile: () => ({}),
      },
    });
    expect(unlocated[0]).not.toHaveProperty('line');

    const broken = [warning('a')];
    placeDiagnostics(broken, { files: ['/app/l.json'], texts: ['{ "a'], adapter: undefined });
    expect(broken[0]).not.toHaveProperty('line');
  });
});
