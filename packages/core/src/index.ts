import { parlaMessage } from './message.ts';

export { parseAcceptLanguage } from './acceptLanguage.ts';
export type {
  Catalog,
  FunctionName,
  FunctionRegistry,
  Locale,
  LocaleRegistry,
  MarkupName,
  MarkupRegistry,
} from './catalog.ts';
export { direction } from './direction.ts';
export { escapeHtml } from './escape.ts';
export type { Parla, ParlaOptions } from './instance.ts';
export { matchLocale } from './match.ts';
export { parlaMessage } from './message.ts';
export type {
  Loaded,
  Loader,
  MessageFactory,
  MessageModule,
  Namespace,
  NamespaceKind,
  Text,
  Translations,
} from './namespace.ts';
export { createParla } from './parla.ts';
export {
  createRuntime,
  type MessageFunction,
  type MessageFunctionInput,
  type MessageRuntime,
  type RuntimeOptions,
  type SelectorValue,
  type WrapRich,
} from './runtime.ts';

const INSTANCE = Symbol.for('parlajs.core');
const marker = {};
const g = globalThis as { [INSTANCE]?: object };
if (g[INSTANCE] && g[INSTANCE] !== marker) {
  // oxlint-disable-next-line no-console -- two instances split locale state with no error
  console.warn(
    parlaMessage(
      'Several copies of @parlajs/core are loaded. Make it a peerDependency so adapters share one instance.',
    ),
  );
}
g[INSTANCE] = marker;
