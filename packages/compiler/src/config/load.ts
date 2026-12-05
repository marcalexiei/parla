import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { checkFallbacks, checkFunctions, checkLocales, resolveNamespaces } from './checks.ts';
import { ConfigError } from './config.ts';
import type { ResolvedConfig } from './config.ts';
import { importConfig, nextLoad, watching } from './import.ts';
import { checkShape } from './shape.ts';

interface PackageJson {
  type?: string;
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
    namespaces,
    ...watching(file, { load, catalogs, imports }),
  };
}
