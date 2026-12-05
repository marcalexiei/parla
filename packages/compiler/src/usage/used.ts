import { glob, open, readFile } from 'node:fs/promises';
import path from 'node:path';

import type { ResolvedConfig } from '../config/config.ts';

import { mentionedNamespaces } from './namespaces.ts';
import type { Scan } from './scan.ts';

/** What a namespace's sources read: keys, groups whose every key may be read, or anything. */
export interface Used {
  readonly keys: Set<string>;
  readonly prefixes: Set<string>;
  /** Read in a way the scan cannot follow: pruning keeps every key. */
  escaped: boolean;
}

const SCANNED = /\.(?:[cm]?[jt]sx?|vue|svelte|astro)$/;

/** Whether a file's first bytes hold a NUL, as an image's or a font's do, and no text's. */
async function isBinary(file: string): Promise<boolean> {
  const handle = await open(file);
  try {
    const { buffer, bytesRead } = await handle.read(new Uint8Array(8192), 0, 8192, 0);
    return buffer.subarray(0, bytesRead).includes(0);
  } finally {
    await handle.close();
  }
}

// A file's scan by its text and hooks: builds in one process, as `vite build --watch`, parse what changed.
const scanned = new Map<string, { readonly text: string; readonly scan: Scan }>();

/** A file's usages, or for one the parser cannot read, the namespaces it mentions as escaped. */
async function scanFile(
  file: string,
  callees: ReadonlyArray<string>,
): Promise<Pick<Scan, 'usages'> & { readonly escaped: ReadonlySet<string> }> {
  if (!SCANNED.test(file)) {
    // A file the parser cannot read, `.mdx` say, may name a namespace's module.
    const mentioned = (await isBinary(file))
      ? []
      : mentionedNamespaces(await readFile(file, 'utf8'));
    return { usages: [], escaped: new Set(mentioned) };
  }
  const text = await readFile(file, 'utf8');
  // Loaded here: a config without `usage` never pays for the parser.
  const { scanUsages } = await import('./scan.ts');
  const key = `${callees.join(',')}\0${text}`;
  let hit = scanned.get(file);
  if (hit?.text !== key) {
    hit = { text: key, scan: scanUsages({ path: file, text }, new Set(callees)) };
    scanned.set(file, hit);
  }
  return hit.scan;
}

/** Each namespace's usages in the files `usage` lists. */
export async function usedKeys(
  usage: NonNullable<ResolvedConfig['usage']>,
  root: string,
): Promise<Map<string, Used>> {
  const used = new Map<string, Used>();
  const of = (namespace: string): Used => {
    let ns = used.get(namespace);
    if (!ns) {
      ns = { keys: new Set(), prefixes: new Set(), escaped: false };
      used.set(namespace, ns);
    }
    return ns;
  };
  const entries = glob(usage.include, {
    cwd: root,
    exclude: ['**/node_modules/**', ...usage.exclude],
    withFileTypes: true,
  });
  for await (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    const file = path.resolve(root, entry.parentPath, entry.name);
    const { usages, escaped } = await scanFile(file, usage.callees);
    for (const { namespace, key, prefix } of usages) {
      of(namespace)[prefix ? 'prefixes' : 'keys'].add(key);
    }
    for (const namespace of escaped) {
      of(namespace).escaped = true;
    }
  }
  return used;
}

const parents = new WeakMap<Used, { readonly size: number; readonly keys: Set<string> }>();

/** The keys a read such as `t.ns.title.bind(…)` reaches below: `title`. */
function parentsOf(used: Used): Set<string> {
  const cached = parents.get(used);
  if (cached?.size === used.keys.size) {
    return cached.keys;
  }
  const keys = new Set<string>();
  for (const key of used.keys) {
    for (let dot = key.indexOf('.'); dot !== -1; dot = key.indexOf('.', dot + 1)) {
      keys.add(key.slice(0, dot));
    }
  }
  parents.set(used, { size: used.keys.size, keys });
  return keys;
}

/** Whether a key is read: itself, a member of it, or a group read by a key chosen at run time. */
export function isUsed(used: Used | undefined, key: string): boolean {
  if (!used) {
    return false;
  }
  if (used.keys.has(key) || used.prefixes.has('') || parentsOf(used).has(key)) {
    return true;
  }
  return [...used.prefixes].some((prefix) => key === prefix || key.startsWith(`${prefix}.`));
}

/** Whether a build may leave out a key: never for a namespace no scan followed whole. */
export const prunable = (used: Used | undefined, key: string): boolean =>
  used !== undefined && !used.escaped && !isUsed(used, key);
