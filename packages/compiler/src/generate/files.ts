import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

import type { ResolvedConfig } from '../config/config.ts';

import { catalogDeclaration, catalogModule, HEADER, MARK, PRUNED } from './modules.ts';

/**
 * Writes through a dotted temp file and a rename: builds run at once (one per app of a monorepo, the
 * dev server beside `tsc --watch`) must never read a half-written chunk.
 */
function writeIfChanged(file: string, content: string): boolean {
  if (existsSync(file) && readFileSync(file, 'utf8') === content) {
    return false;
  }
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`);
  writeFileSync(tmp, content);
  renameSync(tmp, file);
  return true;
}

/** Not a symlink: it leads out of `outDir`. */
const isFolder = (dir: string): boolean =>
  lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() ?? false;

function isGenerated(file: string): boolean {
  try {
    return readFileSync(file, 'utf8').startsWith(MARK);
  } catch {
    // a parallel build removed it first
    return false;
  }
}

/** A chunk in `outDir` that a pruned build wrote, which a build without pruning must replace. */
export function isPruned(file: string, outDir: string): boolean {
  if (!file.startsWith(path.join(outDir, 'messages') + path.sep)) {
    return false;
  }
  try {
    return readFileSync(file, 'utf8').startsWith(`${HEADER}${PRUNED}`);
  } catch {
    return false;
  }
}

/** Removes the files in `out/rel` that an earlier build generated and this one did not. */
function removeStale(
  out: string,
  { rel, kept }: { rel: string; kept: ReadonlyMap<string, string> },
): Array<string> {
  const removed: Array<string> = [];
  const dir = path.join(out, rel);
  for (const entry of isFolder(dir) ? readdirSync(dir, { withFileTypes: true }) : []) {
    const file = path.join(dir, entry.name);
    // a dotted file is another build's write in progress
    const isStale =
      entry.isFile() && !entry.name.startsWith('.') && !kept.has(path.join(rel, entry.name));
    if (isStale && isGenerated(file)) {
      rmSync(file, { force: true });
      removed.push(file);
    }
  }
  return removed;
}

/** Writes what changed of `files` and the catalog, then removes what an earlier build left. */
export function writeOutput(
  config: ResolvedConfig,
  files: ReadonlyMap<string, string>,
): { written: Array<string>; removed: Array<string> } {
  const out = config.outDir;
  const all = new Map([
    ...files,
    ['catalog.js', catalogModule(config)],
    ['catalog.d.ts', catalogDeclaration(config)],
  ]);
  const written = [...all].filter(([rel, code]) => writeIfChanged(path.join(out, rel), code));
  const removed = removeStale(out, { rel: 'namespaces', kept: all });
  const messagesDir = path.join(out, 'messages');
  for (const locale of isFolder(messagesDir) ? readdirSync(messagesDir) : []) {
    removed.push(...removeStale(out, { rel: path.join('messages', locale), kept: all }));
  }
  return { written: written.map(([rel]) => path.join(out, rel)), removed };
}
