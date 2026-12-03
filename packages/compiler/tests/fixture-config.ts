import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = fileURLToPath(new URL('../../..', import.meta.url));

// By path: a fixture under `.tmp/` resolves no workspace package by name.
const source = (format: string): string =>
  pathToFileURL(path.join(repo, `packages/format-${format}/src/index.ts`)).href;

/** Imports `icu` and `mf2` into a fixture's `parla.config.ts`. */
export const FORMATS = `import { icu } from '${source('icu')}';
import { mf2 } from '${source('mf2')}';
`;

/** A `parla.config.ts` exporting `config`, with both formats. */
export const configModule = (config: object): string =>
  `${FORMATS}export default { formats: { icu, mf2 }, ...${JSON.stringify(config)} };\n`;
