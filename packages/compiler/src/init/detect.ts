import { existsSync } from 'node:fs';
import path from 'node:path';

import { readPackageJson } from '../config/load.ts';

interface Framework {
  readonly name: string;
  readonly adapter: string;
  /** The framework's Vite plugin, as `vite.config.ts` calls it. */
  readonly plugin: string;
  /** How a component loads a namespace. */
  readonly load: string;
  readonly docs: string;
}

const DOCS = 'https://parlajs.github.io/parla';

const adapter = (name: string, plugin: string): Framework => ({
  name,
  adapter: `@parlajs/${name.toLowerCase()}`,
  plugin,
  load: 'useParla([common])',
  docs: `${DOCS}/adapters/${name.toLowerCase()}/`,
});

const FRAMEWORKS: ReadonlyArray<readonly [string, Framework]> = [
  ['react', adapter('React', 'react()')],
  ['vue', adapter('Vue', 'vue()')],
  ['svelte', adapter('Svelte', 'svelte()')],
  ['solid-js', adapter('Solid', 'solid()')],
];

const CORE: Framework = {
  name: 'no framework',
  adapter: '@parlajs/core',
  plugin: '',
  load: 'await parla.load([common])',
  docs: `${DOCS}/core/loading/`,
};

const ADD = {
  pnpm: { add: 'pnpm add', dev: 'pnpm add -D' },
  npm: { add: 'npm install', dev: 'npm install -D' },
  yarn: { add: 'yarn add', dev: 'yarn add -D' },
  bun: { add: 'bun add', dev: 'bun add -d' },
} as const;

type Manager = keyof typeof ADD;

const LOCKFILES: ReadonlyArray<readonly [string, Manager]> = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm'],
];

export interface Project {
  readonly dependencies: ReadonlySet<string>;
  readonly framework: Framework;
  readonly vite: boolean;
  readonly next: boolean;
  /** The `build` script, which may type-check before the Vite plugin writes the catalogs. */
  readonly build: string | undefined;
  /** Whether Node reads the package's `.ts` files as ES modules. */
  readonly esm: boolean;
  readonly manager: Manager;
  readonly add: (typeof ADD)[Manager];
}

const isManager = (name: string | undefined): name is Manager => name !== undefined && name in ADD;

/** The nearest lockfile's manager, as a workspace keeps one at its root; else the one running us. */
export function detectManager(cwd: string): Manager {
  for (let dir = cwd; ; dir = path.dirname(dir)) {
    const found = LOCKFILES.find(([file]) => existsSync(path.join(dir, file)));
    if (found) {
      return found[1];
    }
    if (path.dirname(dir) === dir) {
      break;
    }
  }
  const agent = process.env['npm_config_user_agent']?.split('/')[0];
  return isManager(agent) ? agent : 'npm';
}

/** What `parla init` reads from the folder instead of asking. */
export function detectProject(cwd: string): Project | undefined {
  const pkg = readPackageJson(cwd);
  if (!pkg) {
    return undefined;
  }
  const dependencies = new Set(
    Object.keys({ ...pkg.peerDependencies, ...pkg.devDependencies, ...pkg.dependencies }),
  );
  const manager = detectManager(cwd);
  const framework = FRAMEWORKS.find(([name]) => dependencies.has(name))?.[1] ?? CORE;
  const next = dependencies.has('next');
  return {
    dependencies,
    framework: next ? { ...framework, docs: `${DOCS}/adapters/nextjs/` } : framework,
    vite: dependencies.has('vite'),
    next,
    build: pkg.scripts?.['build'],
    esm: pkg.type === 'module',
    manager,
    add: ADD[manager],
  };
}
