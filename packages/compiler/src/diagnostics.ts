import path from 'node:path';

interface Located {
  message: string;
  namespace?: string;
  locale?: string;
  key?: string;
  file?: string;
  /** Where `key` is written in `file`, when its format can tell. */
  line?: number;
  column?: number;
}

/** Fails the build. A missing file is one only in the source locale. */
export interface ErrorDiagnostic extends Located {
  level: 'error';
  code:
    | 'invalid-config'
    | 'invalid-syntax'
    | 'invalid-resource'
    | 'missing-file'
    | 'param-mismatch'
    | 'key-conflict'
    | 'unknown-format';
}

/** Fails only `--strict`. */
export interface WarningDiagnostic extends Located {
  level: 'warning';
  code:
    | 'missing-file'
    | 'missing-translation'
    | 'missing-param'
    | 'missing-plural'
    | 'unknown-key'
    | 'namespace-name'
    | 'then-key'
    | 'unused-key';
}

export type Diagnostic = ErrorDiagnostic | WarningDiagnostic;

/** A diagnostic before its namespace and locale are known. */
export type Unplaced =
  | Omit<ErrorDiagnostic, 'namespace' | 'locale'>
  | Omit<WarningDiagnostic, 'namespace' | 'locale'>;

/** Catalogs are others' text: no new lines, which a CI may read as commands, nor terminal codes. */
const printable = (text: string): string =>
  text.replaceAll(/\p{Cc}/gu, (char) => {
    const code = char.codePointAt(0) ?? 0;
    return `\\u${code.toString(16).padStart(4, '0')}`;
  });

export function formatDiagnostic(d: Diagnostic, root?: string): string {
  const where = [d.namespace, d.locale, d.key].filter(Boolean).join(' › ');
  // `/` on Windows too, where its terminals open both.
  const at = d.line === undefined ? '' : `:${d.line}:${d.column}`;
  const file =
    d.file && root ? ` (${path.relative(root, d.file).replaceAll(path.sep, '/')}${at})` : '';
  return printable(
    `${d.level === 'error' ? 'error  ' : 'warning'} [${d.code}] ${where}: ${d.message}${file}`,
  );
}

export interface Report {
  level: Diagnostic['level'];
  line: string;
}

const SHOWN_KEYS = 5;

/** One line per problem: diagnostics that differ only in their key share it. */
export function formatDiagnostics(
  diagnostics: ReadonlyArray<Diagnostic>,
  root?: string,
): Array<Report> {
  const groups = new Map<string, { d: Diagnostic; keys: Array<string> }>();
  for (const d of diagnostics) {
    const id = JSON.stringify([d.level, d.code, d.namespace, d.locale, d.file, d.message]);
    const group = groups.get(id) ?? { d, keys: [] };
    groups.set(id, group);
    if (d.key) {
      group.keys.push(d.key);
    }
  }
  return [...groups.values()].map(({ d, keys }) => {
    const more = keys.length - SHOWN_KEYS;
    // "and 1 more" is no shorter than the key itself
    const key =
      more > 1 ? `${keys.slice(0, SHOWN_KEYS).join(', ')} and ${more} more` : keys.join(', ');
    return { level: d.level, line: formatDiagnostic({ ...d, key }, root) };
  });
}

/** Filters out what the previous call returned, so a rebuild repeats no warning. */
export function unreported(): (diagnostics: ReadonlyArray<Diagnostic>) => Array<Diagnostic> {
  let last = new Set<string>();
  return (diagnostics) => {
    // A key that only moved is the same problem.
    const ids = diagnostics.map((d) =>
      JSON.stringify(d, (k, v: unknown) => (k === 'line' || k === 'column' ? undefined : v)),
    );
    const fresh = diagnostics.filter((_, i) => !last.has(ids[i] ?? ''));
    last = new Set(ids);
    return fresh;
  };
}
