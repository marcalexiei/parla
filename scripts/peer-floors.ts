#!/usr/bin/env node
/**
 * @file Runs the adapters' tests and `lib-check` with each peer at the lowest version its range
 * allows, in a copy of the repo under `.tmp/`: the checkout's own install stays as it is.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const repo = path.join(import.meta.dirname, '..');
const copy = path.join(repo, '.tmp', 'peer-floors');

/** Each adapter's peer, and the packages its tests need at the same version. */
const PEERS: Readonly<Record<string, readonly [peer: string, ...companions: Array<string>]>> = {
  react: ['react', 'react-dom', '@types/react', '@types/react-dom'],
  solid: ['solid-js', '@solidjs/web'],
  svelte: ['svelte'],
  vue: ['vue'],
};

const pnpm = (args: ReadonlyArray<string>): void => {
  const { status } = spawnSync('pnpm', args, {
    cwd: copy,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (status !== 0) {
    process.exit(status ?? 1);
  }
};

rmSync(copy, { recursive: true, force: true });
const files = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  {
    cwd: repo,
    encoding: 'utf8',
  },
)
  .split('\0')
  // a tracked file deleted but not staged is still listed
  .filter((file) => file && existsSync(path.join(repo, file)));
for (const file of files) {
  mkdirSync(path.dirname(path.join(copy, file)), { recursive: true });
  cpSync(path.join(repo, file), path.join(copy, file));
}

for (const [adapter, [peer, ...companions]] of Object.entries(PEERS)) {
  const file = path.join(copy, 'packages', adapter, 'package.json');
  const pkg = JSON.parse(readFileSync(file, 'utf8')) as {
    peerDependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  const floor = /^\^(?<version>\d+\.\d+\.\d+)$/.exec(pkg.peerDependencies[peer] ?? '')?.groups?.[
    'version'
  ];
  if (!floor) {
    throw new Error(`peer-floors: ${adapter}'s ${peer} range is not ^x.y.z`);
  }
  for (const name of [peer, ...companions]) {
    pkg.devDependencies[name] = floor;
  }
  writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
  console.log(`peer-floors: ${adapter} on ${peer} ${floor}`);
}

pnpm(['install', '--no-frozen-lockfile', '--ignore-scripts']);
pnpm(['run', 'build:packages']);
pnpm(['exec', 'vitest', '--run', ...Object.keys(PEERS).map((a) => `packages/${a}`)]);
pnpm(['run', 'lint:lib-check']);
