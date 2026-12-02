import { compileMessage } from '../compile/compile.ts';
import { CompileError } from '../compile/error.ts';
import type { CompiledMessage, MessageInfo } from '../compile/info.ts';
import { ModuleScope } from '../compile/scope.ts';
import type { ResolvedConfig, ResolvedNamespace } from '../config/config.ts';
import { fallbackChain } from '../config/fallbacks.ts';
import type { Diagnostic } from '../diagnostics.ts';
import { missingPlurals, samePlurals } from '../plurals.ts';

import { inherits, mismatches, omissions } from './checks.ts';
import { emitFactory, treeOf } from './chunk.ts';
import { HEADER } from './modules.ts';
import type { Entry } from './read.ts';

type Messages = Map<string, { info: MessageInfo; source: string }>;

export interface LocaleInput {
  readonly config: ResolvedConfig;
  readonly ns: ResolvedNamespace;
  readonly catalogs: ReadonlyMap<string, ReadonlyMap<string, Entry>>;
  readonly reported: ReadonlySet<string>;
  /** The source locale's messages, filled by its own call, which comes first. */
  readonly sourceInfo: Messages;
  readonly diagnostics: Array<Diagnostic>;
}

interface Context extends LocaleInput {
  readonly locale: string;
  readonly own: ReadonlyMap<string, Entry>;
  readonly chain: ReadonlyArray<string>;
  /** A locale with a parent leaves gaps by design. */
  readonly gapsAllowed: boolean;
  readonly at: (d: Omit<Diagnostic, 'namespace' | 'locale'>) => void;
}

/** The entry a locale compiles for `key`: its own, else the first of its chain that has it. */
function entryFor(
  key: string,
  { config, locale, own, catalogs, chain, gapsAllowed, reported, at }: Context,
): { entry: Entry | undefined; from: string } {
  const entry = own.get(key);
  if (entry) {
    return { entry, from: locale };
  }
  // the chain ends at the source locale, which has every key
  const from = chain.find((l) => catalogs.get(l)?.has(key)) ?? config.sourceLocale;
  if (!gapsAllowed && !reported.has(locale) && !reported.has(`${locale}\0${key}`)) {
    at({
      level: 'warning',
      code: 'missing-translation',
      key,
      message: `untranslated, using "${from}"`,
    });
  }
  return { entry: catalogs.get(from)?.get(key), from };
}

/** A translation's params, markup and plurals against the source message's. */
function compare(
  key: string,
  { compiled, ctx }: { compiled: CompiledMessage; ctx: Context },
): void {
  const { config, locale, own, sourceInfo, at } = ctx;
  // A source message that fails to compile is reported for the source locale.
  const ref = sourceInfo.get(key)?.info;
  if (locale !== config.sourceLocale && own.has(key) && ref) {
    for (const message of mismatches(compiled.info, ref)) {
      at({ level: 'error', code: 'param-mismatch', key, message });
    }
    for (const message of omissions(compiled.info, ref)) {
      at({ level: 'warning', code: 'missing-param', key, message });
    }
  }
  const missing = own.has(key) ? missingPlurals(locale, compiled.info) : [];
  if (missing.length > 0) {
    const message = `has no plural form for ${missing.join(', ')}, which "${locale}" uses`;
    at({ level: 'warning', code: 'missing-plural', key, message });
  }
}

/** One locale's chunk of a namespace: every source key, translated or borrowed. */
export function compileLocale(locale: string, input: LocaleInput): string {
  const { config, ns, catalogs, reported, sourceInfo, diagnostics } = input;
  const source = catalogs.get(config.sourceLocale) ?? new Map<string, Entry>();
  const own = catalogs.get(locale) ?? new Map<string, Entry>();
  const at = (d: Omit<Diagnostic, 'namespace' | 'locale'>): void => {
    diagnostics.push({ ...d, namespace: ns.name, locale, file: ns.file(locale) });
  };
  const ctx: Context = {
    ...input,
    locale,
    own,
    chain: fallbackChain(config, locale),
    gapsAllowed: inherits(config, locale),
    at,
  };

  // A source that failed to parse may have the key.
  const unknown = reported.has(config.sourceLocale)
    ? []
    : [...own.keys()].filter(
        (k) => !source.has(k) && !reported.has(`${config.sourceLocale}\0${k}`),
      );
  for (const key of unknown) {
    at({
      level: 'warning',
      code: 'unknown-key',
      key,
      message: `not in "${config.sourceLocale}", so dropped: add it there or remove it`,
    });
  }

  const scope = new ModuleScope();
  const messages: Array<[key: string, fn: string]> = [];
  for (const [key, srcEntry] of source) {
    const { entry = srcEntry, from } = entryFor(key, ctx);
    let compiled;
    try {
      compiled = compileMessage(entry.model, {
        scope,
        custom: config.functions,
        pluralsOf: from === locale || samePlurals(from, locale) ? undefined : from,
      });
    } catch (error) {
      if (!(error instanceof CompileError)) {
        throw error;
      }
      // borrowed text is reported for the locale that wrote it
      if (from === locale) {
        at({ level: 'error', code: 'invalid-syntax', key, message: error.message });
      }
      continue;
    }
    if (locale === config.sourceLocale) {
      sourceInfo.set(key, { info: compiled.info, source: srcEntry.source });
    }
    compare(key, { compiled, ctx });
    // A message that never reads `p` takes no default, so a call without params allocates nothing.
    const param = /\bp\b/.test(compiled.body) ? 'p = {}' : 'p';
    messages.push([key, `(${param}) => ${compiled.body}`]);
  }

  const consts = scope.consts.length > 0 ? `${scope.consts.join('\n')}\n` : '';
  return `${HEADER}${consts}export default ${emitFactory(treeOf(messages))};\n`;
}
