import { existsSync, readFileSync } from 'node:fs';

import type { Model } from 'messageformat';

import type { FormatAdapter, ResolvedNamespace } from '../config/config.ts';
import type { ErrorDiagnostic, Unplaced } from '../diagnostics.ts';

/** Groups in groups past this would overflow the stack, here or in what reads the output. */
const MAX_DEPTH = 100;

interface Problem {
  key: string;
  message: string;
  code: ErrorDiagnostic['code'];
}

/** `value`'s messages into `out` by dotted key. */
function flatten(
  value: unknown,
  {
    prefix,
    out,
    report,
  }: { prefix: string; out: Map<string, string>; report: (problem: Problem) => void },
): void {
  const invalid = (message: string): void => {
    report({ key: prefix, message, code: 'invalid-resource' });
  };
  if (prefix.split('.').length > MAX_DEPTH) {
    invalid(`more than ${MAX_DEPTH} levels of keys`);
    return;
  }
  if (typeof value === 'string') {
    if (out.has(prefix)) {
      report({
        key: prefix,
        message: `"${prefix}" is written twice, with dots and in a group`,
        code: 'key-conflict',
      });
    }
    out.set(prefix, value);
    return;
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [k, v] of Object.entries(value)) {
      flatten(v, { prefix: prefix ? `${prefix}.${k}` : k, out, report });
    }
    return;
  }
  const kind = Array.isArray(value) ? 'array' : typeof value;
  invalid(`expected a string or an object, got ${value === null ? 'null' : kind}`);
}

export interface Entry {
  source: string;
  model: Model.Message;
}

export function readCatalog(
  ns: ResolvedNamespace,
  {
    locale,
    adapter,
    report: diag,
  }: {
    locale: string;
    adapter: FormatAdapter;
    report: (d: Unplaced) => void;
  },
): { file: string; entries: Map<string, Entry>; exists: boolean } {
  const file = ns.file(locale);
  const entries = new Map<string, Entry>();
  if (!existsSync(file)) {
    return { file, entries, exists: false };
  }
  let tree: unknown;
  try {
    const text = readFileSync(file, 'utf8');
    tree = adapter.parseFile ? adapter.parseFile(text) : JSON.parse(text);
  } catch (error) {
    diag({ level: 'error', code: 'invalid-resource', message: (error as Error).message, file });
    return { file, entries, exists: true };
  }
  const flat = new Map<string, string>();
  flatten(tree, {
    prefix: '',
    out: flat,
    report: (problem) => {
      diag({ level: 'error', ...problem, file });
    },
  });
  // Every prefix, not a sorted neighbour: `-` and others sort between `a` and `a.b`.
  const groups = new Set<string>();
  for (const key of flat.keys()) {
    for (let dot = key.indexOf('.'); dot !== -1; dot = key.indexOf('.', dot + 1)) {
      groups.add(key.slice(0, dot));
    }
  }
  for (const key of flat.keys()) {
    if (groups.has(key)) {
      diag({
        level: 'error',
        code: 'key-conflict',
        key,
        message: `"${key}" is both a message and a group`,
        file,
      });
    }
  }
  for (const [key, source] of flat) {
    try {
      entries.set(key, { source, model: adapter.parse(source) });
    } catch (error) {
      diag({
        level: 'error',
        code: 'invalid-syntax',
        key,
        message: (error as Error).message,
        file,
      });
    }
  }
  return { file, entries, exists: true };
}
