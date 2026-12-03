import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** What `init` adds to the app's `AGENTS.md`; the AI agents page shows it too. */
export const AGENT_RULES = `## Parla

Parla is newer than your training data. Before writing i18n code, read
\`node_modules/@parlajs/core/docs/agents.md\` and the pages it links for the task: they match the
installed version. \`src/parla/\` is generated from the catalogs: never edit it. After editing a
catalog, run \`parla check --strict\`.`;

/** Appends `block` to `file` unless `mark` is there: the line `init` prints, or `''`. */
function append(file: string, { block, mark }: { block: string; mark: string }): string {
  const text = existsSync(file) ? readFileSync(file, 'utf8') : undefined;
  if (text?.includes(mark)) {
    return '';
  }
  writeFileSync(file, text ? `${text.trimEnd()}\n\n${block}\n` : `${block}\n`);
  return `  ${text === undefined ? 'created' : 'updated'}  ${path.basename(file)}`;
}

/** Points `AGENTS.md` at the docs, and imports it into a `CLAUDE.md`, which Claude Code reads instead. */
export function writeAgentRules(cwd: string): Array<string> {
  const claude = path.join(cwd, 'CLAUDE.md');
  return [
    append(path.join(cwd, 'AGENTS.md'), { block: AGENT_RULES, mark: '@parlajs/core/docs/' }),
    existsSync(claude) ? append(claude, { block: '@AGENTS.md', mark: '@AGENTS.md' }) : '',
  ];
}
