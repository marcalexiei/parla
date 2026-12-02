import path from 'node:path';

const posix = (file: string): string => file.replaceAll(path.sep, '/');

/** `file` relative to `root`, as x18n names resources: with `/` on Windows too. */
export function relative(root: string, file: string): string {
  const [dir, target] = [posix(root), posix(file)];
  return target.startsWith(`${dir}/`) ? target.slice(dir.length + 1) : target;
}
