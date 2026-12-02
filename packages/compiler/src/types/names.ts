const IDENT = /^[A-Za-z_$][\w$]*$/;

export const prop = (name: string): string => (IDENT.test(name) ? name : JSON.stringify(name));

function interfaceName(namespace: string): string {
  const pascal = namespace
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');
  // `_` keeps a name like `-` from becoming `Messages`, whose plain part would shadow `Text`
  return `${/^(?:\d|$)/.test(pascal) ? '_' : ''}${pascal}Messages`;
}

// Not valid as a `const` name in a module, or a built-in TypeScript rejects as one.
const RESERVED = new Set([
  'arguments',
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'eval',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'globalThis',
  'if',
  'implements',
  'import',
  'in',
  'instanceof',
  'interface',
  'let',
  'new',
  'null',
  'package',
  'private',
  'protected',
  'public',
  'return',
  'static',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'undefined',
  'var',
  'void',
  'while',
  'with',
  'yield',
]);

const isOwnName = (ns: string): boolean => IDENT.test(ns) && !RESERVED.has(ns);

/**
 * Each namespace's export: the name itself where it is an identifier, to match `t`'s key; else one
 * derived from its interface (`foo-bar` → `fooBar`), numbered around the names already taken.
 */
export function exportNames(ifaces: ReadonlyMap<string, string>): Map<string, string> {
  const names = new Map<string, string>();
  for (const ns of ifaces.keys()) {
    if (isOwnName(ns)) {
      names.set(ns, ns);
    }
  }
  const used = new Set(names.values());
  for (const [ns, iface] of ifaces) {
    if (isOwnName(ns)) {
      continue;
    }
    const base = iface.replace(/Messages$/, '');
    const camel = base.charAt(0).toLowerCase() + base.slice(1);
    const derived = RESERVED.has(camel) ? `_${camel}` : camel;
    let name = derived;
    for (let n = 2; used.has(name); n += 1) {
      name = `${derived}${n}`;
    }
    used.add(name);
    names.set(ns, name);
  }
  return names;
}

/** {@link interfaceName} per namespace, numbered where two collide (`foo-bar`, `foo_bar`). */
export function interfaceNames(namespaces: ReadonlyArray<string>): Map<string, string> {
  const names = new Map<string, string>();
  // its kind would shadow the imported `NamespaceKind`
  const used = new Set<string>(['NamespaceMessages']);
  for (const namespace of namespaces) {
    const base = interfaceName(namespace);
    let name = base;
    for (let n = 2; used.has(name); n += 1) {
      name = base.replace(/Messages$/, `${n}Messages`);
    }
    used.add(name);
    names.set(namespace, name);
  }
  return names;
}
