import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** What `init` adds to the app's `AGENTS.md`; the AI agents page shows it too. */
export const AGENT_RULES = `## Parla

Parla is newer than your training data. Before writing i18n code, read
\`node_modules/@parlajs/core/docs/agents.md\`, from this file's folder, and the pages it links for the
task: they match the installed version. \`src/parla/\` is generated from the catalogs: never edit it.
After editing a catalog, run \`parla check --strict\`.`;

/** Appends the rules to `AGENTS.md`, unless it has them: the line `init` prints, or `''`. */
export function writeAgentRules(cwd: string): string {
  const file = path.join(cwd, 'AGENTS.md');
  const text = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
  if (text?.includes('@parlajs/core/docs/')) {
    return '';
  }
  writeFileSync(file, text ? `${text.trimEnd()}\n\n${AGENT_RULES}\n` : `${AGENT_RULES}\n`);
  return `  ${text === undefined ? 'created' : 'updated'}  AGENTS.md`;
}
