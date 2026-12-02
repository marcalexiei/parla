import { sep } from 'node:path';

const posix = (path: string): string => path.replaceAll(sep, '/');

/** `file` relative to `root`, as x18n names resources: with `/` on Windows too. */
export function relative(root: string, file: string): string {
  const [dir, path] = [posix(root), posix(file)];
  return path.startsWith(`${dir}/`) ? path.slice(dir.length + 1) : path;
}
