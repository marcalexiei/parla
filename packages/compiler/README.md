# @parlajs/compiler

[Parla](https://github.com/parlajs/parla)'s CLI and Vite plugin: catalogs → one chunk per
locale × namespace, a typed `namespaces/{namespace}.js` that loads them, and a `catalog.js` with
the locales.

```ts
import { parla } from '@parlajs/compiler/vite';

export default defineConfig({ plugins: [parla(), react()] }); // fails a production build on errors
```

The plugin rebuilds on every catalog change in `vite` and `vite build --watch`, namespaces added to the
config later included, so a Vite app needs no `parla build --watch`.
`parla({ root })` builds the config in another folder, such as a shared i18n package.

```
parla build [--watch]   catalog.js, namespaces/, messages/
parla check [--json]    validate; exit 1 on errors
            [--strict]  warnings fail too
parla init              parla.config.ts, catalogs, .gitignore; prints what is left
           [--format mf2|icu] [--locales en,it] [--catalogs locales]
```

`parla.config.ts`, loaded with Node's own TypeScript support:

```ts
import { defineConfig } from '@parlajs/compiler';
import { mf2 } from '@parlajs/format-mf2';

export default defineConfig({
  locales: ['en', 'it', 'de'],
  sourceLocale: 'en',
  fallbacks: { de: ['en'] },
  outDir: 'src/parla',
  formats: { mf2 },
  namespaces: { checkout: { format: 'mf2', path: 'locales/{locale}/checkout.json' } },
  functions: { capitalize: 'string' },
  markup: ['strong', 'br'],
});
```

- `namespaces`: the ones this package owns. Others' come from importing their built objects.
- `fallbacks`: where a locale's missing keys come from, before its parents (`pt` of `pt-BR`) and the source
  locale. `Intl` follows the same chain where it lacks a locale's data, such as `fur` in browsers.
- `functions`: message functions beyond the built-in ones, by their value's type (`string`,
  `number`, `date`); `createParla({ functions })` must implement each.
- `markup`: tags a call may leave out; `createParla({ markup })` must render each.
- `formats`: the message syntaxes the catalogs use, such as `icu` from `@parlajs/format-icu` and `mf2`
  from `@parlajs/format-mf2`, each a `FormatAdapter` parsing one message into the MF2 data model; a
  namespace's `format` names one, which `defineConfig` checks. Its
  `parseFile` reads catalogs that are not JSON, such as `.po` or `.ftl`, into `{ key: message | group }`.
- `runtime`: the module the types import and augment; defaults to the adapter in `package.json`, else
  `@parlajs/core`.

## License

[MIT](./LICENSE)
