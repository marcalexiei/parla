import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { checkFallbacks, checkFunctions, checkLocales, resolveNamespaces } from './checks.ts';
import { ConfigError, defaultFormats } from './config.ts';
import type { ResolvedConfig } from './config.ts';
import { importConfig, nextLoad, watching } from './import.ts';

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const CONFIG_FILE = 'parla.config.ts';

function readPackageJson(dir: string): PackageJson | undefined {
  const file = join(dir, 'package.json');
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
  const file = resolve(cwd, configFile ?? CONFIG_FILE);
  if (!configFile && !existsSync(file)) {
    throw new ConfigError(`No ${CONFIG_FILE} in ${cwd}`);
  }
  const load = nextLoad(file);
  const config = await importConfig(file, load?.version ?? 0);
  const root = dirname(file);
  const sourceLocale = config.sourceLocale ?? 'en';
  const locales = config.locales ?? [sourceLocale];
  const fallbacks = config.fallbacks ?? {};
  checkLocales({ locales, sourceLocale, fallbacks });

  const outDir = resolve(root, config.outDir ?? 'src/parla');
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
    formats: { ...defaultFormats, ...config.formats },
    namespaces,
    ...watching(file, { load, catalogs }),
  };
}
