#!/usr/bin/env node
/**
 * @file Fails unless every untagged public version is on npm, published from `HEAD`: `release:tag`
 * tags `HEAD`, and the version may be staged, rejected, or built from an earlier commit.
 */

import { execFileSync } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const packagesDir = path.join(root, 'packages');

interface Manifest {
  readonly name: string;
  readonly version: string;
  readonly private?: boolean;
}

/** What npm answers for a version's attestations, as far as it is read here. */
interface Attestations {
  readonly attestations: ReadonlyArray<{
    readonly predicateType: string;
    readonly bundle: { readonly dsseEnvelope: { readonly payload: string } };
  }>;
}

interface Provenance {
  readonly predicate: {
    readonly buildDefinition: {
      readonly resolvedDependencies: ReadonlyArray<{
        readonly digest: { readonly gitCommit?: string };
      }>;
    };
  };
}

const git = (...args: Array<string>): string =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

/**
 * @returns The answer, or `undefined` when npm has none.
 */
const npm = async (route: string): Promise<unknown> => {
  const response = await fetch(`https://registry.npmjs.org/${route}`);
  if (response.status === 404) {
    return undefined;
  }
  if (!response.ok) {
    throw new Error(`${route}: npm answered ${response.status}`);
  }
  return response.json();
};

/**
 * @returns The commit in the provenance: pnpm sends no `gitHead`.
 */
const publishedCommit = async (spec: string): Promise<string | undefined> => {
  const answer = (await npm(`-/npm/v1/attestations/${spec}`)) as Attestations | undefined;
  const slsa = answer?.attestations.find(
    ({ predicateType }) => predicateType === 'https://slsa.dev/provenance/v1',
  );
  if (slsa === undefined) {
    return undefined;
  }
  const payload = Buffer.from(slsa.bundle.dsseEnvelope.payload, 'base64').toString('utf8');
  const { predicate } = JSON.parse(payload) as Provenance;
  return predicate.buildDefinition.resolvedDependencies.find(({ digest }) => digest.gitCommit)
    ?.digest.gitCommit;
};

const dirs = await readdir(packagesDir);
const manifests = await Promise.all(
  dirs.map(async (dir) => {
    const json = await readFile(path.join(packagesDir, dir, 'package.json'), 'utf8');
    return JSON.parse(json) as Manifest;
  }),
);

const head = git('rev-parse', 'HEAD');
// A tagged version keeps its tag, whatever `HEAD` is by now.
const tags = new Set(git('tag', '--list').split('\n'));

const problems = await Promise.all(
  manifests
    .filter((manifest) => manifest.private !== true)
    .filter(({ name, version }) => !tags.has(`${name}@${version}`))
    .map(async ({ name, version }): Promise<Array<string>> => {
      const spec = `${name}@${version}`;
      if ((await npm(`${name}/${version}`)) === undefined) {
        return [`${spec} is not on npm yet: approve it, then run Release again`];
      }
      const commit = await publishedCommit(spec);
      if (commit === undefined) {
        return [`${spec} has no provenance, so its commit is unknown: tag it by hand`];
      }
      if (commit !== head) {
        return [`${spec} was published from ${commit}: tag that commit by hand, not ${head}`];
      }
      return [];
    }),
);

const messages = problems.flat();
if (messages.length > 0) {
  console.error(`Nothing was tagged:\n${messages.join('\n')}`);
  process.exit(1);
}
