import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { isPruned } from '../generate/files.ts';

import { checkFallbacks, checkFunctions, checkLocales, resolveNamespaces } from './checks.ts';
import { ConfigError } from './config.ts';
import type { ResolvedConfig, UsageConfig } from './config.ts';
import { importConfig, nextLoad, watching } from './import.ts';
import { checkShape } from './shape.ts';

interface PackageJson {
  type?: string;
  private?: boolean;
  exports?: unknown;
  main?: string;
  module?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

/** `.mts` for a package that is not `"type": "module"`, where Node reads a `.ts` as CommonJS. */
export const CONFIG_FILES = ['parla.config.ts', 'parla.config.mts'] as const;

export function readPackageJson(dir: string): PackageJson | undefined {
  const file = path.join(dir, 'package.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as PackageJson) : undefined;
}

// The adapters first: an app on one may list core too.
const RUNTIMES = [
  '@parlajs/react',
  '@parlajs/solid',
  '@parlajs/svelte',
  '@parlajs/vue',
  '@parlajs/core',
];

function detectRuntime(dir: string): string {
  const pkg = readPackageJson(dir);
  const deps = { ...pkg?.peerDependencies, ...pkg?.devDependencies, ...pkg?.dependencies };
  return RUNTIMES.find((name) => name in deps) ?? '@parlajs/core';
}

/** The nearest `package.json` at or above `dir`. */
function owningPackage(dir: string): PackageJson | undefined {
  for (let current = dir; ; current = path.dirname(current)) {
    const pkg = readPackageJson(current);
    if (pkg || path.dirname(current) === current) {
      return pkg;
    }
  }
}

/** A package others import may have its keys read where `usage` cannot see. */
function checkUsage(usage: UsageConfig, root: string): Required<UsageConfig> {
  const pkg = owningPackage(root);
  const entry = pkg?.exports ?? pkg?.main ?? pkg?.module;
  if (usage.prune && entry !== undefined && pkg?.private !== true) {
    throw new ConfigError(
      'usage.prune: this package has an entry point others may import, and call any key: set "private": true if none does',
    );
  }
  // Each field on its own: a spread would let an `undefined` one replace its default.
  return {
    include: usage.include,
    exclude: usage.exclude ?? [],
    callees: [...new Set(['useParla', 'useParlaLoaded', ...(usage.callees ?? [])])],
    prune: usage.prune ?? false,
  };
}

export async function loadConfig(cwd: string, configFile?: string): Promise<ResolvedConfig> {
  const found = CONFIG_FILES.find((name) => existsSync(path.join(cwd, name)));
  if (!configFile && !found) {
    throw new ConfigError(`No ${CONFIG_FILES[0]} in ${cwd}`);
  }
  const file = path.resolve(cwd, configFile ?? found ?? CONFIG_FILES[0]);
  if (!existsSync(file)) {
    throw new ConfigError(`No ${path.relative(cwd, file)} in ${cwd}`);
  }
  const load = nextLoad(file);
  const imported = await importConfig(file, load);
  const { imports } = imported;
  const config = checkShape(imported.config as Record<string, unknown>);
  const root = path.dirname(file);
  const sourceLocale = config.sourceLocale ?? 'en';
  const locales = config.locales ?? [sourceLocale];
  const fallbacks = config.fallbacks ?? {};
  checkLocales({ locales, sourceLocale, fallbacks });

  const outDir = path.resolve(root, config.outDir ?? 'src/parla');
  const namespaces = resolveNamespaces(config.namespaces ?? {}, { root, outDir, locales });
  checkFallbacks(fallbacks, {
    locales,
    hasCatalog: (locale) => namespaces.some((ns) => existsSync(ns.file(locale))),
  });

  const catalogs = namespaces.flatMap((ns) => locales.map((l) => ns.file(l)));
  const watched = watching(file, { load, catalogs, imports });
  return {
    root,
    configFile: file,
    locales,
    sourceLocale,
    fallbacks,
    outDir,
    runtime: config.runtime ?? detectRuntime(root),
    functions: checkFunctions(config.functions ?? {}),
    markup: config.markup ?? [],
    formats: config.formats ?? {},
    usage: config.usage && checkUsage(config.usage, root),
    namespaces,
    ...watched,
    // A pruned build beside a dev server must not leave it serving cut chunks.
    watches: (f) => watched.watches(f) || isPruned(f, outDir),
  };
}
