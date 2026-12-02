export { build, type BuildOptions, type BuildResult } from './build.ts';
export { compileMessage } from './compile/compile.ts';
export { CompileError } from './compile/error.ts';
export type {
  CompiledMessage,
  CustomFunctions,
  FunctionKind,
  MessageInfo,
  ParamKind,
} from './compile/info.ts';
export { ModuleScope } from './compile/scope.ts';
export {
  ConfigError,
  defaultFormats,
  defineConfig,
  type FormatAdapter,
  type NamespaceConfig,
  type ParlaConfig,
  type ResolvedConfig,
  type ResolvedNamespace,
} from './config/config.ts';
export { loadConfig } from './config/load.ts';
export {
  formatDiagnostic,
  type Diagnostic,
  type ErrorDiagnostic,
  type WarningDiagnostic,
} from './diagnostics.ts';
