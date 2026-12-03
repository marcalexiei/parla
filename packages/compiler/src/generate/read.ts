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
      flatten(v, { prefix: `${prefix}.${k}`, out, report });
    }
    return;
  }
  const kind = Array.isArray(value) ? 'array' : typeof value;
  invalid(`expected a string or an object, got ${value === null ? 'null' : kind}`);
}

/** A catalog's messages by dotted key; nothing, reported, unless it is an object. */
function flattenRoot(
  tree: unknown,
  report: (problem: Problem) => void,
): Map<string, string> | undefined {
  if (!tree || typeof tree !== 'object' || Array.isArray(tree)) {
    const kind = Array.isArray(tree) ? 'array' : typeof tree;
    const message = `expected an object of messages, got ${tree === null ? 'null' : kind}`;
    report({ key: '', message, code: 'invalid-resource' });
    return undefined;
  }
  const out = new Map<string, string>();
  // From the root, as a group named "" would otherwise pass for it.
  for (const [key, value] of Object.entries(tree)) {
    flatten(value, { prefix: key, out, report });
  }
  return out;
}

export interface Entry {
  source: string;
  model: Model.Message;
}

/** A catalog's text: none where there is no file, an error where it cannot be read. */
export type CatalogText = string | Error | undefined;

export function readText(file: string): CatalogText {
  if (!existsSync(file)) {
    return undefined;
  }
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    return error as Error;
  }
}

export function readCatalog(
  ns: ResolvedNamespace,
  {
    locale,
    adapter,
    text,
    report: diag,
  }: {
    locale: string;
    adapter: FormatAdapter;
    text: CatalogText;
    report: (d: Unplaced) => void;
  },
): { file: string; entries: Map<string, Entry>; exists: boolean } {
  const file = ns.file(locale);
  const entries = new Map<string, Entry>();
  if (text === undefined) {
    return { file, entries, exists: false };
  }
  let tree: unknown;
  try {
    if (text instanceof Error) {
      throw text;
    }
    tree = adapter.parseFile ? adapter.parseFile(text) : JSON.parse(text);
  } catch (error) {
    diag({ level: 'error', code: 'invalid-resource', message: (error as Error).message, file });
    return { file, entries, exists: true };
  }
  const flat = flattenRoot(tree, (problem) => {
    diag({ level: 'error', ...problem, file });
  });
  if (!flat) {
    return { file, entries, exists: true };
  }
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
