import type { FormatAdapter, Position } from '../config/config.ts';
import type { Diagnostic } from '../diagnostics.ts';

import type { CatalogText } from './read.ts';

interface Frame {
  /** An object's dotted path, or `undefined` for an array or what is in one. */
  readonly path: string | undefined;
  readonly object: boolean;
  expectsKey: boolean;
  key: string;
}

/** The end of the string whose opening quote is at `start`. */
function stringEnd(text: string, start: number): number {
  let i = start + 1;
  while (i < text.length && text[i] !== '"') {
    i += text[i] === '\\' ? 2 : 1;
  }
  return i;
}

/** Each dotted key's position in JSON that `JSON.parse` took, its last if written twice. */
export function jsonPositions(text: string): Map<string, Position> {
  const positions = new Map<string, Position>();
  const stack: Array<Frame> = [];
  let line = 1;
  let lineStart = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const frame = stack.at(-1);
    if (char === '\n') {
      line += 1;
      lineStart = i + 1;
    } else if (char === '"') {
      const end = stringEnd(text, i);
      if (frame?.object && frame.expectsKey) {
        frame.key = JSON.parse(text.slice(i, end + 1)) as string;
        frame.expectsKey = false;
        if (frame.path !== undefined) {
          const key = frame.path ? `${frame.path}.${frame.key}` : frame.key;
          positions.set(key, { line, column: i - lineStart + 1 });
        }
      }
      i = end;
    } else if (char === '{' || char === '[') {
      let path: string | undefined;
      if (char === '{' && frame === undefined) {
        path = '';
      } else if (char === '{' && frame?.object && frame.path !== undefined) {
        path = frame.path ? `${frame.path}.${frame.key}` : frame.key;
      }
      stack.push({ path, object: char === '{', expectsKey: char === '{', key: '' });
    } else if (char === '}' || char === ']') {
      stack.pop();
    } else if (char === ',' && frame?.object) {
      frame.expectsKey = true;
    }
  }
  return positions;
}

/** Adds where each diagnostic's key is written in its file, when the format can tell. */
export function placeDiagnostics(
  diagnostics: ReadonlyArray<Diagnostic>,
  {
    files,
    texts,
    adapter,
  }: {
    files: ReadonlyArray<string>;
    texts: ReadonlyArray<CatalogText>;
    adapter: FormatAdapter | undefined;
  },
): void {
  const located = new Map<string, ReadonlyMap<string, Position> | undefined>();
  const positionsIn = (file: string): ReadonlyMap<string, Position> | undefined => {
    if (!located.has(file)) {
      const text = texts[files.indexOf(file)];
      let positions: ReadonlyMap<string, Position> | undefined;
      try {
        if (typeof text === 'string') {
          positions = adapter?.parseFile ? adapter.locate?.(text) : jsonPositions(text);
        }
      } catch {
        // A file that does not parse already has its diagnostic.
      }
      located.set(file, positions);
    }
    return located.get(file);
  };
  for (const d of diagnostics) {
    const position = d.file && d.key ? positionsIn(d.file)?.get(d.key) : undefined;
    if (position) {
      Object.assign(d, position);
    }
  }
}
